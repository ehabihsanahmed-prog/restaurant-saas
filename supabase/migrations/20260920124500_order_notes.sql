alter table public.orders
  add column if not exists customer_note text check (char_length(customer_note) <= 300);

drop function if exists public.create_order_from_table(text, uuid, jsonb);

create or replace function public.create_order_from_table(
  p_table_code text,
  p_session_id uuid,
  p_items jsonb,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_table public.dining_tables;
  v_order_id uuid;
  v_total numeric(10, 2);
begin
  select * into v_table
  from public.dining_tables
  where public_code = p_table_code and is_active;

  if not found then raise exception 'Unknown or inactive table'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'An order must contain at least one item';
  end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception 'Kitchen note is too long'; end if;

  with requested_items as (
    select (value ->> 'menu_item_id')::uuid as menu_item_id, (value ->> 'quantity')::integer as quantity
    from jsonb_array_elements(p_items)
  ), valid_items as (
    select menu_items.id, menu_items.price, requested_items.quantity
    from requested_items join public.menu_items on menu_items.id = requested_items.menu_item_id
    where menu_items.restaurant_id = v_table.restaurant_id and menu_items.is_available and requested_items.quantity between 1 and 20
  ) select coalesce(sum(price * quantity), 0) into v_total from valid_items;

  if v_total = 0 then raise exception 'No valid menu items were supplied'; end if;

  insert into public.orders (restaurant_id, table_id, session_id, total, customer_note, estimated_minutes)
  values (v_table.restaurant_id, v_table.id, p_session_id, v_total, nullif(trim(p_note), ''), 20)
  returning id into v_order_id;

  insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
  select v_order_id, menu_items.id, menu_items.name, menu_items.price, requested_items.quantity
  from jsonb_array_elements(p_items) as raw(value)
  join lateral (select (raw.value ->> 'menu_item_id')::uuid as menu_item_id, (raw.value ->> 'quantity')::integer as quantity) requested_items on true
  join public.menu_items on menu_items.id = requested_items.menu_item_id
  where menu_items.restaurant_id = v_table.restaurant_id and menu_items.is_available and requested_items.quantity between 1 and 20;

  return v_order_id;
end;
$$;

grant execute on function public.create_order_from_table(text, uuid, jsonb, text) to anon, authenticated;
