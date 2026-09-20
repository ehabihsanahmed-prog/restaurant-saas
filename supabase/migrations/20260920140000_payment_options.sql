alter table public.restaurants
  add column if not exists accepts_razorpay boolean not null default false,
  add column if not exists accepts_pay_at_counter boolean not null default true;

alter table public.orders
  add column if not exists payment_method text not null default 'counter' check (payment_method in ('counter', 'razorpay')),
  add column if not exists payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'pending', 'paid', 'failed', 'refunded'));

create policy "Owners and managers can update their restaurants" on public.restaurants for update
  using (exists (select 1 from public.restaurant_members where restaurant_id = restaurants.id and user_id = auth.uid() and role in ('owner', 'manager')))
  with check (exists (select 1 from public.restaurant_members where restaurant_id = restaurants.id and user_id = auth.uid() and role in ('owner', 'manager')));

drop function if exists public.get_public_table_context(text);
create function public.get_public_table_context(p_table_code text)
returns table (restaurant_name text, table_number text, accepts_razorpay boolean, accepts_pay_at_counter boolean)
language sql stable security definer set search_path = public
as $$
  select restaurants.name, dining_tables.table_number, restaurants.accepts_razorpay, restaurants.accepts_pay_at_counter
  from public.dining_tables join public.restaurants on restaurants.id = dining_tables.restaurant_id
  where dining_tables.public_code = p_table_code and dining_tables.is_active;
$$;
grant execute on function public.get_public_table_context(text) to anon, authenticated;

drop function if exists public.create_order_from_table(text, uuid, jsonb, text);
create function public.create_order_from_table(p_table_code text, p_session_id uuid, p_items jsonb, p_note text default null, p_payment_method text default 'counter')
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_table public.dining_tables; v_restaurant public.restaurants; v_order_id uuid; v_total numeric(10,2);
begin
  select * into v_table from public.dining_tables where public_code = p_table_code and is_active;
  if not found then raise exception 'Unknown or inactive table'; end if;
  select * into v_restaurant from public.restaurants where id = v_table.restaurant_id;
  if p_payment_method not in ('counter', 'razorpay') then raise exception 'Unsupported payment method'; end if;
  if p_payment_method = 'counter' and not v_restaurant.accepts_pay_at_counter then raise exception 'Pay at counter is not available'; end if;
  if p_payment_method = 'razorpay' and not v_restaurant.accepts_razorpay then raise exception 'Online payment is not available'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'An order must contain at least one item'; end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception 'Kitchen note is too long'; end if;
  with requested_items as (select (value ->> 'menu_item_id')::uuid as menu_item_id, (value ->> 'quantity')::integer as quantity from jsonb_array_elements(p_items)), valid_items as (select menu_items.id, menu_items.price, requested_items.quantity from requested_items join public.menu_items on menu_items.id = requested_items.menu_item_id where menu_items.restaurant_id = v_table.restaurant_id and menu_items.is_available and requested_items.quantity between 1 and 20) select coalesce(sum(price * quantity), 0) into v_total from valid_items;
  if v_total = 0 then raise exception 'No valid menu items were supplied'; end if;
  insert into public.orders (restaurant_id, table_id, session_id, total, customer_note, payment_method, payment_status, estimated_minutes) values (v_table.restaurant_id, v_table.id, p_session_id, v_total, nullif(trim(p_note), ''), p_payment_method, case when p_payment_method = 'razorpay' then 'pending' else 'unpaid' end, 20) returning id into v_order_id;
  insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity) select v_order_id, menu_items.id, menu_items.name, menu_items.price, requested_items.quantity from jsonb_array_elements(p_items) as raw(value) join lateral (select (raw.value ->> 'menu_item_id')::uuid as menu_item_id, (raw.value ->> 'quantity')::integer as quantity) requested_items on true join public.menu_items on menu_items.id = requested_items.menu_item_id where menu_items.restaurant_id = v_table.restaurant_id and menu_items.is_available and requested_items.quantity between 1 and 20;
  return v_order_id;
end;
$$;
grant execute on function public.create_order_from_table(text, uuid, jsonb, text, text) to anon, authenticated;
