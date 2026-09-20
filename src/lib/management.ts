import { supabase } from './supabase';
import type { MenuItem } from '../types/restaurant';
import type { RestaurantTable } from './tables';

export type RestaurantProfile = { id: string; name: string };
export type RestaurantMetrics = { totalOrders: number; activeOrders: number; revenue: number };

export async function getCurrentRestaurant(): Promise<RestaurantProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('restaurant_members')
    .select('restaurant_id, restaurants(id, name)')
    .limit(1)
    .maybeSingle();

  if (error || !data?.restaurants) return null;
  const restaurant = Array.isArray(data.restaurants) ? data.restaurants[0] : data.restaurants;
  return restaurant ? { id: restaurant.id, name: restaurant.name } : null;
}

export async function getManagedMenu(): Promise<MenuItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('menu_items')
    .select('id, name, description, price, category')
    .order('category')
    .order('name');
  if (error) return [];
  return (data ?? []).map((item) => ({ ...item, description: item.description ?? '', price: Number(item.price) }));
}

export async function getRestaurantMetrics(): Promise<RestaurantMetrics> {
  if (!supabase) return { totalOrders: 0, activeOrders: 0, revenue: 0 };
  const { data, error } = await supabase.from('orders').select('status, total');
  if (error) return { totalOrders: 0, activeOrders: 0, revenue: 0 };

  const orders = data ?? [];
  return {
    totalOrders: orders.length,
    activeOrders: orders.filter((order) => ['pending', 'confirmed', 'preparing', 'ready'].includes(order.status)).length,
    revenue: orders.filter((order) => order.status !== 'cancelled').reduce((sum, order) => sum + Number(order.total), 0),
  };
}

export async function addRestaurantTable(restaurantId: string, tableNumber: string): Promise<string | null> {
  if (!supabase) return 'The restaurant service is not configured yet.';
  const { error } = await supabase.from('dining_tables').insert({ restaurant_id: restaurantId, table_number: tableNumber.trim() });
  return error ? 'Could not add that table. Table numbers must be unique.' : null;
}

export async function addMenuItem(
  restaurantId: string,
  item: Pick<MenuItem, 'name' | 'description' | 'price' | 'category'>,
): Promise<string | null> {
  if (!supabase) return 'The restaurant service is not configured yet.';
  const { error } = await supabase.from('menu_items').insert({
    restaurant_id: restaurantId,
    name: item.name.trim(),
    description: item.description.trim() || null,
    price: item.price,
    category: item.category.trim(),
  });
  return error ? 'Could not add this menu item. Check the details and try again.' : null;
}

export type { RestaurantTable };
