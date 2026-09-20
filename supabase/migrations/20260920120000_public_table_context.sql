-- Lets a QR menu show its own restaurant name and table number without exposing
-- any private restaurant records to customers.
create or replace function public.get_public_table_context(p_table_code text)
returns table (restaurant_name text, table_number text)
language sql
stable
security definer
set search_path = public
as $$
  select restaurants.name, dining_tables.table_number
  from public.dining_tables
  join public.restaurants on restaurants.id = dining_tables.restaurant_id
  where dining_tables.public_code = p_table_code
    and dining_tables.is_active;
$$;

grant execute on function public.get_public_table_context(text) to anon, authenticated;
