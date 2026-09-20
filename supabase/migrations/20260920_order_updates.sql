-- Apply this migration in Supabase SQL Editor after the initial schema.
-- It keeps the order's updated_at value accurate whenever kitchen staff changes status.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at
before update on public.orders
for each row execute function public.set_updated_at();

-- Customers may check only an order that belongs to the anonymous session
-- created in their own browser. They cannot list a restaurant's orders.
create or replace function public.get_order_status_for_session(
  p_order_id uuid,
  p_session_id uuid
)
returns table (status public.order_status, estimated_minutes integer)
language sql
stable
security definer
set search_path = public
as $$
  select orders.status, orders.estimated_minutes
  from public.orders
  where orders.id = p_order_id
    and orders.session_id = p_session_id;
$$;

grant execute on function public.get_order_status_for_session(uuid, uuid) to anon, authenticated;
