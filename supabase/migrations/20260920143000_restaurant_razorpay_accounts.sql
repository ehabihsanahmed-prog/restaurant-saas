-- The secret is encrypted by the Edge Function before it reaches this table.
create table public.restaurant_razorpay_accounts (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  razorpay_key_id text not null,
  razorpay_secret_encrypted text not null,
  mode text not null check (mode in ('test', 'live')),
  is_configured boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.restaurant_razorpay_accounts enable row level security;

create function public.get_razorpay_setup_status(p_restaurant_id uuid)
returns table (is_configured boolean, mode text, key_id_suffix text)
language sql stable security definer set search_path = public
as $$
  select accounts.is_configured, accounts.mode, right(accounts.razorpay_key_id, 6)
  from public.restaurant_razorpay_accounts as accounts
  where accounts.restaurant_id = p_restaurant_id
    and exists (select 1 from public.restaurant_members where restaurant_id = p_restaurant_id and user_id = auth.uid() and role in ('owner', 'manager'));
$$;

grant execute on function public.get_razorpay_setup_status(uuid) to authenticated;
