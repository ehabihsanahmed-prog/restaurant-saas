-- Development-only sample data for the first QR menu.
-- The table code matches the initial mobile-app fallback: saffron-table-07.
with new_restaurant as (
  insert into public.restaurants (name, address)
  values ('Saffron House', 'Demo location')
  returning id
), new_table as (
  insert into public.dining_tables (restaurant_id, table_number, public_code)
  select id, '07', 'saffron-table-07' from new_restaurant
)
insert into public.menu_items (restaurant_id, name, description, price, category, preparation_minutes)
select id, 'Tandoori Paneer Tikka', 'Char-grilled paneer, peppers, mint chutney', 289, 'Starters', 15 from new_restaurant
union all
select id, 'Butter Chicken', 'Creamy tomato curry with tender chicken', 349, 'Mains', 20 from new_restaurant
union all
select id, 'Royal Veg Biryani', 'Fragrant basmati rice, vegetables, raita', 269, 'Mains', 20 from new_restaurant;
