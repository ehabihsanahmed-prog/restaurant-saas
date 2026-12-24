alter table public.menu_items
  add column if not exists media_url text,
  add column if not exists media_type text check (media_type in ('image', 'video'));

update public.menu_items
set media_url = image_url, media_type = 'image'
where media_url is null and image_url is not null;

drop function if exists public.get_public_menu_for_table(text);
create function public.get_public_menu_for_table(p_table_code text)
returns table (id uuid, name text, description text, price numeric, category text, preparation_minutes integer, media_url text, media_type text)
language sql stable security definer set search_path = public
as $$
  select menu_items.id, menu_items.name, menu_items.description, menu_items.price,
         menu_items.category, menu_items.preparation_minutes, menu_items.media_url, menu_items.media_type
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

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('restaurant-menu-media', 'restaurant-menu-media', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Restaurant managers view menu media" on storage.objects;
create policy "Restaurant managers view menu media" on storage.objects
for select to authenticated
using (
  bucket_id = 'restaurant-menu-media'
  and exists (
    select 1 from public.restaurant_members
    where restaurant_id = (storage.foldername(name))[1]::uuid
      and user_id = auth.uid() and role in ('owner', 'manager')
  )
);

drop policy if exists "Restaurant managers upload menu media" on storage.objects;
create policy "Restaurant managers upload menu media" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'restaurant-menu-media'
  and exists (
    select 1 from public.restaurant_members
    where restaurant_id = (storage.foldername(name))[1]::uuid
      and user_id = auth.uid() and role in ('owner', 'manager')
  )
);

drop policy if exists "Restaurant managers replace menu media" on storage.objects;
create policy "Restaurant managers replace menu media" on storage.objects
for update to authenticated
using (
  bucket_id = 'restaurant-menu-media'
  and exists (
    select 1 from public.restaurant_members
    where restaurant_id = (storage.foldername(name))[1]::uuid
      and user_id = auth.uid() and role in ('owner', 'manager')
  )
)
with check (
  bucket_id = 'restaurant-menu-media'
  and exists (
    select 1 from public.restaurant_members
    where restaurant_id = (storage.foldername(name))[1]::uuid
      and user_id = auth.uid() and role in ('owner', 'manager')
  )
);

drop policy if exists "Restaurant managers delete menu media" on storage.objects;
create policy "Restaurant managers delete menu media" on storage.objects
for delete to authenticated
using (
  bucket_id = 'restaurant-menu-media'
  and exists (
    select 1 from public.restaurant_members
    where restaurant_id = (storage.foldername(name))[1]::uuid
      and user_id = auth.uid() and role in ('owner', 'manager')
  )
);
