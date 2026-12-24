-- Store the gateway order identifier so the server can verify callbacks against
-- the exact pending restaurant order.
alter table public.orders
  add column if not exists razorpay_order_id text unique;

create index if not exists orders_razorpay_pending_idx
  on public.orders (razorpay_order_id)
  where payment_method = 'razorpay' and payment_status = 'pending';
