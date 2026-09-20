import { supabase } from './supabase';
import type { MenuItem } from '../types/restaurant';
import type { RestaurantTable } from './tables';

export type RestaurantProfile = { id: string; name: string; accepts_razorpay: boolean; accepts_pay_at_counter: boolean };
export type RestaurantMetrics = { totalOrders: number; activeOrders: number; revenue: number };
export type RazorpaySetupStatus = { isConfigured: boolean; mode: 'test' | 'live'; keySuffix: string };
export type RestaurantOrderHistoryItem = {
  id: string;
  status: string;
  total: number;
  created_at: string;
  dining_tables: { table_number: string } | null;
};

export async function getCurrentRestaurant(): Promise<RestaurantProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('restaurant_members')
    .select('restaurant_id, restaurants(id, name, accepts_razorpay, accepts_pay_at_counter)')
    .limit(1)
    .maybeSingle();

  if (error || !data?.restaurants) return null;
  const restaurant = Array.isArray(data.restaurants) ? data.restaurants[0] : data.restaurants;
  return restaurant ? { id: restaurant.id, name: restaurant.name, accepts_razorpay: restaurant.accepts_razorpay, accepts_pay_at_counter: restaurant.accepts_pay_at_counter } : null;
}

export async function updatePaymentOptions(restaurantId: string, options: Pick<RestaurantProfile, 'accepts_razorpay' | 'accepts_pay_at_counter'>): Promise<string | null> {
  if (!supabase) return 'The restaurant service is not configured yet.';
  const { error } = await supabase.from('restaurants').update(options).eq('id', restaurantId);
  return error ? 'Could not save payment settings. Please try again.' : null;
}

export async function getRazorpaySetupStatus(restaurantId: string): Promise<RazorpaySetupStatus | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_razorpay_setup_status', { p_restaurant_id: restaurantId });
  if (error || !data?.[0]) return null;
  return { isConfigured: data[0].is_configured, mode: data[0].mode, keySuffix: data[0].key_id_suffix };
}

export async function configureRazorpay(restaurantId: string, keyId: string, keySecret: string): Promise<string | null> {
  if (!supabase) return 'The restaurant service is not configured yet.';
  const { data, error } = await supabase.functions.invoke('configure-razorpay', { body: { restaurantId, keyId: keyId.trim(), keySecret } });
  return error || data?.error ? (data?.error ?? 'Could not connect Razorpay. Please try again.') : null;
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

export async function getRestaurantOrderHistory(): Promise<RestaurantOrderHistoryItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('orders')
    .select('id, status, total, created_at, dining_tables(table_number)')
    .order('created_at', { ascending: false })
    .limit(12);
  if (error) return [];

  return (data ?? []).map((order) => ({
    ...order,
    total: Number(order.total),
    dining_tables: Array.isArray(order.dining_tables) ? order.dining_tables[0] ?? null : order.dining_tables,
  })) as RestaurantOrderHistoryItem[];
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
