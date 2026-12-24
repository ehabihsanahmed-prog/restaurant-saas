-- Restaurant SaaS - initial Supabase schema
-- Run this in Supabase SQL Editor after creating your project.

create extension if not exists pgcrypto;

create type public.order_status as enum ('pending', 'confirmed', 'preparing', 'ready', 'served', 'cancelled');
create type public.member_role as enum ('owner', 'manager', 'kitchen');

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  logo_url text,
  accepts_razorpay boolean not null default false,
  accepts_pay_at_counter boolean not null default true,
  subscription_tier text not null default 'normal' check (subscription_tier in ('normal', 'pro', 'premium')),
  subscription_status text not null default 'active' check (subscription_status in ('active', 'past_due', 'paused', 'cancelled')),
  subscription_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.restaurant_members (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'manager',
  primary key (restaurant_id, user_id)
);

-- Platform administrators are provisioned by the project operator in the
-- Supabase SQL editor. Restaurant members cannot grant themselves this role.
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_number text not null,
  public_code text not null unique default encode(gen_random_bytes(16), 'hex'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, table_number)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  description text,
  price numeric(10, 2) not null check (price >= 0),
  category text not null,
  image_url text,
  is_available boolean not null default true,
  preparation_minutes integer not null default 15 check (preparation_minutes > 0),
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete restrict,
  table_id uuid not null references public.dining_tables(id) on delete restrict,
  session_id uuid not null,
  status public.order_status not null default 'pending',
  total numeric(10, 2) not null check (total >= 0),
  customer_note text check (char_length(customer_note) <= 300),
  payment_method text not null default 'counter' check (payment_method in ('counter', 'razorpay')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  estimated_minutes integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete restrict,
  item_name text not null,
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now()
);

create index dining_tables_restaurant_id_idx on public.dining_tables(restaurant_id);
create index menu_items_restaurant_id_idx on public.menu_items(restaurant_id);
create index orders_restaurant_created_at_idx on public.orders(restaurant_id, created_at desc);
create index order_items_order_id_idx on public.order_items(order_id);

alter table public.restaurants enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.platform_admins enable row level security;
alter table public.dining_tables enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create function public.has_restaurant_access(p_restaurant_id uuid)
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

create function public.get_staff_restaurant_profile()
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

create policy "Staff can read their restaurants" on public.restaurants for select
  using (public.has_restaurant_access(id));
create policy "Owners and managers can update their restaurants" on public.restaurants for update
  using (restaurants.subscription_status = 'active' and (restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now()) and exists (select 1 from public.restaurant_members where restaurant_id = restaurants.id and user_id = auth.uid() and role in ('owner', 'manager')))
  with check (restaurants.subscription_status = 'active' and (restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now()) and exists (select 1 from public.restaurant_members where restaurant_id = restaurants.id and user_id = auth.uid() and role in ('owner', 'manager')));
-- Client-side restaurant staff may change payment preferences but not platform-owned plan fields.
revoke update on public.restaurants from anon, authenticated;
grant update (accepts_razorpay, accepts_pay_at_counter) on public.restaurants to authenticated;
create policy "Staff can read their memberships" on public.restaurant_members for select
  using (user_id = auth.uid());
create policy "Platform admins can read their own admin record" on public.platform_admins for select
  using (user_id = auth.uid());
create policy "Staff can manage tables" on public.dining_tables for all
  using (public.has_restaurant_access(restaurant_id))
  with check (public.has_restaurant_access(restaurant_id));
create policy "Staff can manage menu items" on public.menu_items for all
  using (public.has_restaurant_access(restaurant_id))
  with check (public.has_restaurant_access(restaurant_id));
create policy "Staff can read orders" on public.orders for select
  using (public.has_restaurant_access(restaurant_id));
create policy "Staff can update orders" on public.orders for update
  using (public.has_restaurant_access(restaurant_id))
  with check (public.has_restaurant_access(restaurant_id));

-- Normal includes table ordering and the menu assistant. Online payment
-- credentials and checkouts require Pro or Premium, even for direct client
-- updates that bypass the restaurant manager screen.
create function public.enforce_restaurant_plan_entitlements()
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

create trigger restaurants_enforce_plan_entitlements
before insert or update of subscription_tier, accepts_razorpay on public.restaurants
for each row execute function public.enforce_restaurant_plan_entitlements();

create function public.platform_admin_list_restaurants()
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

create function public.platform_admin_update_subscription(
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
create policy "Staff can read order items" on public.order_items for select
  using (exists (
    select 1 from public.orders
    where orders.id = order_items.order_id
      and public.has_restaurant_access(orders.restaurant_id)
  ));

-- Customer-facing functions validate a QR table code first. Direct table reads remain blocked by RLS.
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

create function public.create_order_from_table(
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

  if not found then
    raise exception 'Unknown or inactive table';
  end if;

  select * into v_restaurant from public.restaurants where id = v_table.restaurant_id;
  if v_restaurant.subscription_status <> 'active' or (v_restaurant.subscription_expires_at is not null and v_restaurant.subscription_expires_at <= now()) then raise exception 'Restaurant access is temporarily unavailable'; end if;
  if p_payment_method not in ('counter', 'razorpay') then raise exception 'Unsupported payment method'; end if;
  if p_payment_method = 'counter' and not v_restaurant.accepts_pay_at_counter then raise exception 'Pay at counter is not available'; end if;
  if p_payment_method = 'razorpay' and not v_restaurant.accepts_razorpay then raise exception 'Online payment is not available'; end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'An order must contain at least one item';
  end if;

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

  if v_total = 0 then
    raise exception 'No valid menu items were supplied';
  end if;

  select count(*) into v_active_orders
  from public.orders
  where restaurant_id = v_table.restaurant_id
    and status in ('pending', 'confirmed', 'preparing');
  v_estimated_minutes := least(180, greatest(5, v_max_prep + v_active_orders * 3));

  insert into public.orders (restaurant_id, table_id, session_id, total, customer_note, payment_method, payment_status, estimated_minutes)
  values (v_table.restaurant_id, v_table.id, p_session_id, v_total, nullif(trim(p_note), ''), p_payment_method, case when p_payment_method = 'razorpay' then 'pending' else 'unpaid' end, v_estimated_minutes)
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

grant execute on function public.get_public_menu_for_table(text) to anon, authenticated;
grant execute on function public.create_order_from_table(text, uuid, jsonb, text, text) to anon, authenticated;

create function public.get_public_table_context(p_table_code text)
returns table (restaurant_name text, table_number text, accepts_razorpay boolean, accepts_pay_at_counter boolean, subscription_tier text, subscription_status text)
language sql
stable
security definer
set search_path = public
as $$
  select restaurants.name, dining_tables.table_number, restaurants.accepts_razorpay, restaurants.accepts_pay_at_counter, restaurants.subscription_tier,
         case when restaurants.subscription_status <> 'active' then restaurants.subscription_status
              when restaurants.subscription_expires_at is null or restaurants.subscription_expires_at > now() then 'active'
              else 'paused' end
  from public.dining_tables
  join public.restaurants on restaurants.id = dining_tables.restaurant_id
  where dining_tables.public_code = p_table_code and dining_tables.is_active;
$$;

grant execute on function public.get_public_table_context(text) to anon, authenticated;
