-- Combine all unpaid counter orders from one table visit into one bill.
create or replace function public.get_customer_unpaid_bill(p_table_code text, p_session_id uuid)
returns table (item_name text, unit_price numeric, quantity bigint)
language sql
security definer
set search_path = public
as $$
  select order_items.item_name, order_items.unit_price, sum(order_items.quantity)::bigint
  from public.dining_tables
  join public.orders on orders.table_id = dining_tables.id
  join public.order_items on order_items.order_id = orders.id
  where dining_tables.public_code = p_table_code
    and dining_tables.is_active
    and orders.session_id = p_session_id
    and orders.payment_status in ('unpaid', 'pending', 'failed')
  group by order_items.item_name, order_items.unit_price
  order by order_items.item_name;
$$;
revoke all on function public.get_customer_unpaid_bill(text, uuid) from public;
grant execute on function public.get_customer_unpaid_bill(text, uuid) to anon, authenticated;
