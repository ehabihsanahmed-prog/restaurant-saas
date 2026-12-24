-- Add plan and access controls for the platform administrator dashboard.
alter table public.restaurants
  add column if not exists subscription_tier text not null default 'normal',
  add column if not exists subscription_status text not null default 'active',
  add column if not exists subscription_expires_at timestamptz;

alter table public.restaurants
  drop constraint if exists restaurants_subscription_tier_check,
  add constraint restaurants_subscription_tier_check
    check (subscription_tier in ('normal', 'pro', 'premium')),
  drop constraint if exists restaurants_subscription_status_check,
  add constraint restaurants_subscription_status_check
    check (subscription_status in ('active', 'past_due', 'paused', 'cancelled'));

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
drop policy if exists "Platform admins can read their own admin record" on public.platform_admins;
create policy "Platform admins can read their own admin record" on public.platform_admins for select
  using (user_id = auth.uid());

create or replace function public.has_restaurant_access(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_members as members
    join public.restaurants as restaurants on restaurants.id = members.restaurant_id
    where members.restaurant_id = p_restaurant_id
      and members.user_id = auth.uid()
      and restaurants.subscription_status = 'active'
      and (restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now())
  );
$$;

drop policy if exists "Owners and managers can update their restaurants" on public.restaurants;
create policy "Owners and managers can update their restaurants" on public.restaurants for update
  using (restaurants.subscription_status = 'active' and (restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now()) and exists (
    select 1 from public.restaurant_members
    where restaurant_id = restaurants.id and user_id = auth.uid() and role in ('owner', 'manager')
  ))
  with check (restaurants.subscription_status = 'active' and (restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now()) and exists (
    select 1 from public.restaurant_members
    where restaurant_id = restaurants.id and user_id = auth.uid() and role in ('owner', 'manager')
  ));
revoke update on public.restaurants from anon, authenticated;
grant update (accepts_razorpay, accepts_pay_at_counter) on public.restaurants to authenticated;

create or replace function public.get_staff_restaurant_profile()
returns table (
  id uuid,
  name text,
  accepts_razorpay boolean,
  accepts_pay_at_counter boolean,
  subscription_tier text,
  subscription_status text
)
language sql
stable
security definer
set search_path = public
as $$
  select restaurants.id, restaurants.name, restaurants.accepts_razorpay,
         restaurants.accepts_pay_at_counter, restaurants.subscription_tier,
         case when restaurants.subscription_status <> 'active' then restaurants.subscription_status
              when restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now() then 'active'
              else 'paused' end
  from public.restaurant_members as members
  join public.restaurants as restaurants on restaurants.id = members.restaurant_id
  where members.user_id = auth.uid()
  order by members.restaurant_id
  limit 1;
$$;
revoke all on function public.get_staff_restaurant_profile() from public, anon;
grant execute on function public.get_staff_restaurant_profile() to authenticated;

drop function if exists public.get_public_menu_for_table(text);
create function public.get_public_menu_for_table(p_table_code text)
returns table (id uuid, name text, description text, price numeric, category text, preparation_minutes integer)
language sql
stable
security definer
set search_path = public
as $$
  select menu_items.id, menu_items.name, menu_items.description, menu_items.price, menu_items.category, menu_items.preparation_minutes
  from public.dining_tables
  join public.menu_items on menu_items.restaurant_id = dining_tables.restaurant_id
  join public.restaurants on restaurants.id = dining_tables.restaurant_id
  where dining_tables.public_code = p_table_code
    and dining_tables.is_active
    and restaurants.subscription_status = 'active'
    and (restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now())
    and menu_items.is_available
  order by menu_items.category, menu_items.name;
$$;
grant execute on function public.get_public_menu_for_table(text) to anon, authenticated;

create or replace function public.create_order_from_table(
  p_table_code text,
  p_session_id uuid,
  p_items jsonb,
  p_note text default null,
  p_payment_method text default 'counter'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_table public.dining_tables;
  v_restaurant public.restaurants;
  v_order_id uuid;
  v_total numeric(10, 2);
  v_max_prep integer;
  v_active_orders integer;
  v_estimated_minutes integer;
begin
  select * into v_table
  from public.dining_tables
  where public_code = p_table_code and is_active;
  if not found then raise exception 'Unknown or inactive table'; end if;

  select * into v_restaurant from public.restaurants where id = v_table.restaurant_id;
  if v_restaurant.subscription_status <> 'active'
    or (v_restaurant.subscription_expires_at is not null and v_restaurant.subscription_expires_at <= now()) then
    raise exception 'Restaurant access is temporarily unavailable';
  end if;
  if p_payment_method not in ('counter', 'razorpay') then raise exception 'Unsupported payment method'; end if;
  if p_payment_method = 'counter' and not v_restaurant.accepts_pay_at_counter then raise exception 'Pay at counter is not available'; end if;
  if p_payment_method = 'razorpay' and (v_restaurant.subscription_tier = 'normal' or not v_restaurant.accepts_razorpay) then raise exception 'Online payment is not available for this plan'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'An order must contain at least one item'; end if;

  with requested_items as (
    select (value ->> 'menu_item_id')::uuid as menu_item_id,
           (value ->> 'quantity')::integer as quantity
    from jsonb_array_elements(p_items)
  ), valid_items as (
    select menu_items.id, menu_items.name, menu_items.price, menu_items.preparation_minutes, requested_items.quantity
    from requested_items
    join public.menu_items on menu_items.id = requested_items.menu_item_id
    where menu_items.restaurant_id = v_table.restaurant_id
      and menu_items.is_available
      and requested_items.quantity between 1 and 20
  )
  select coalesce(sum(price * quantity), 0), coalesce(max(preparation_minutes), 15)
  into v_total, v_max_prep from valid_items;
  if v_total = 0 then raise exception 'No valid menu items were supplied'; end if;

  select count(*) into v_active_orders
  from public.orders
  where restaurant_id = v_table.restaurant_id and status in ('pending', 'confirmed', 'preparing');
  v_estimated_minutes := least(180, greatest(5, v_max_prep + v_active_orders * 3));

  insert into public.orders (restaurant_id, table_id, session_id, total, customer_note, payment_method, payment_status, estimated_minutes)
  values (v_table.restaurant_id, v_table.id, p_session_id, v_total, nullif(trim(p_note), ''), p_payment_method,
          case when p_payment_method = 'razorpay' then 'pending' else 'unpaid' end, v_estimated_minutes)
  returning id into v_order_id;

  insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
  select v_order_id, menu_items.id, menu_items.name, menu_items.price, requested_items.quantity
  from jsonb_array_elements(p_items) as raw(value)
  join lateral (
    select (raw.value ->> 'menu_item_id')::uuid as menu_item_id,
           (raw.value ->> 'quantity')::integer as quantity
  ) requested_items on true
  join public.menu_items on menu_items.id = requested_items.menu_item_id
  where menu_items.restaurant_id = v_table.restaurant_id
    and menu_items.is_available
    and requested_items.quantity between 1 and 20;
  return v_order_id;
end;
$$;

create or replace function public.reject_order_for_inactive_restaurant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.restaurants
    where id = new.restaurant_id and subscription_status = 'active'
      and (subscription_expires_at is null or subscription_expires_at > now())
  ) then
    raise exception 'Restaurant access is temporarily unavailable';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_require_active_subscription on public.orders;
create trigger orders_require_active_subscription
before insert on public.orders
for each row execute function public.reject_order_for_inactive_restaurant();

create or replace function public.enforce_restaurant_plan_entitlements()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.subscription_tier = 'normal' then
    new.accepts_razorpay := false;
  end if;
  return new;
end;
$$;
drop trigger if exists restaurants_enforce_plan_entitlements on public.restaurants;
create trigger restaurants_enforce_plan_entitlements
before insert or update of subscription_tier, accepts_razorpay on public.restaurants
for each row execute function public.enforce_restaurant_plan_entitlements();

create or replace function public.platform_admin_list_restaurants()
returns table (
  id uuid,
  name text,
  subscription_tier text,
  subscription_status text,
  subscription_expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then
    raise exception 'Platform administrator access required' using errcode = '42501';
  end if;
  return query
  select restaurants.id, restaurants.name, restaurants.subscription_tier,
         restaurants.subscription_status, restaurants.subscription_expires_at,
         restaurants.created_at
  from public.restaurants as restaurants
  order by restaurants.created_at desc;
end;
$$;

create or replace function public.platform_admin_update_subscription(
  p_restaurant_id uuid,
  p_tier text,
  p_status text,
  p_expires_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then
    raise exception 'Platform administrator access required' using errcode = '42501';
  end if;
  if p_tier not in ('normal', 'pro', 'premium') then raise exception 'Unknown subscription tier'; end if;
  if p_status not in ('active', 'past_due', 'paused', 'cancelled') then raise exception 'Unknown subscription status'; end if;

  update public.restaurants
  set subscription_tier = p_tier,
      subscription_status = p_status,
      subscription_expires_at = p_expires_at
  where id = p_restaurant_id;
  if not found then raise exception 'Restaurant not found'; end if;
end;
$$;

revoke all on function public.platform_admin_list_restaurants() from public, anon;
revoke all on function public.platform_admin_update_subscription(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.platform_admin_list_restaurants() to authenticated;
grant execute on function public.platform_admin_update_subscription(uuid, text, text, timestamptz) to authenticated;

-- Replace the existing public context RPC with the plan-aware return shape.
drop function if exists public.get_public_table_context(text);
create function public.get_public_table_context(p_table_code text)
returns table (
  restaurant_name text,
  table_number text,
  accepts_razorpay boolean,
  accepts_pay_at_counter boolean,
  subscription_tier text,
  subscription_status text
)
language sql
stable
security definer
set search_path = public
as $$
  select restaurants.name, dining_tables.table_number, restaurants.accepts_razorpay,
         restaurants.accepts_pay_at_counter, restaurants.subscription_tier,
         case when restaurants.subscription_status <> 'active' then restaurants.subscription_status
              when restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now() then 'active'
              else 'paused' end
  from public.dining_tables
  join public.restaurants on restaurants.id = dining_tables.restaurant_id
  where dining_tables.public_code = p_table_code and dining_tables.is_active;
$$;
grant execute on function public.get_public_table_context(text) to anon, authenticated;
