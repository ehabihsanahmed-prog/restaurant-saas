import { supabase } from './supabase';
import { addDemoMenuItem, addDemoTable, deleteDemoMenuItem, getDemoMenu, getDemoMetrics, getDemoOrderHistory, getDemoRestaurantProfile, updateDemoMenuItem, updateDemoPaymentOptions } from './demo';
import type { MenuItem } from '../types/restaurant';
import type { RestaurantTable } from './tables';

export type RestaurantProfile = { id: string; name: string; accepts_razorpay: boolean; accepts_pay_at_counter: boolean; subscription_tier: 'normal' | 'pro' | 'premium'; subscription_status: 'active' | 'past_due' | 'paused' | 'cancelled' };
export type RestaurantMetrics = { totalOrders: number; activeOrders: number; revenue: number };
export type RazorpaySetupStatus = { isConfigured: boolean; mode: 'test' | 'live'; keySuffix: string };
export type RestaurantOrderHistoryItem = {
  id: string;
  status: string;
  total: number;
  created_at: string;
  dining_tables: { table_number: string } | null;
};
export type MenuImportItem = Pick<MenuItem, 'name' | 'description' | 'price' | 'category'>;

export async function getCurrentRestaurant(): Promise<RestaurantProfile | null> {
  if (!supabase) return getDemoRestaurantProfile();
  const { data, error } = await supabase.rpc('get_staff_restaurant_profile');
  if (error || !data?.[0]) return null;
  return data[0] as RestaurantProfile;
}

export async function updatePaymentOptions(restaurantId: string, options: Pick<RestaurantProfile, 'accepts_razorpay' | 'accepts_pay_at_counter'>): Promise<string | null> {
  if (!supabase) return updateDemoPaymentOptions(options);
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
  if (!supabase) return getDemoMenu();
  const { data, error } = await supabase
    .from('menu_items')
    .select('id, name, description, price, category, is_available, preparation_minutes, media_url, media_type')
    .order('category')
    .order('name');
  if (error) return [];
  return (data ?? []).map((item) => ({ ...item, description: item.description ?? '', price: Number(item.price), isAvailable: item.is_available, preparationMinutes: item.preparation_minutes, mediaUrl: item.media_url ?? undefined, mediaType: item.media_type ?? undefined }));
}

export async function uploadMenuMedia(restaurantId: string, itemId: string, file: File): Promise<string | null> {
  if (!supabase) return 'Connect the restaurant backend before uploading dish media.';
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime']);
  if (!allowed.has(file.type)) return 'Choose a JPG, PNG, WebP, AVIF, MP4, WebM, or MOV file.';
  if (file.size > 50 * 1024 * 1024) return 'Media must be 50 MB or smaller.';
  const path = `${restaurantId}/${itemId}/media`;
  const { error: uploadError } = await supabase.storage.from('restaurant-menu-media').upload(path, file, { upsert: true, contentType: file.type, cacheControl: '3600' });
  if (uploadError) return 'Could not upload media. Check the menu media migration and your staff access.';
  const { data } = supabase.storage.from('restaurant-menu-media').getPublicUrl(path);
  const mediaType = file.type.startsWith('video/') ? 'video' : 'image';
  const { error: saveError } = await supabase.from('menu_items').update({ media_url: data.publicUrl, media_type: mediaType }).eq('id', itemId).eq('restaurant_id', restaurantId);
  if (saveError) return 'Media uploaded, but it could not be attached to this menu item.';
  return null;
}

export async function parseMenuImage(restaurantId: string, imageDataUrl: string): Promise<{ items: MenuImportItem[]; error: string | null }> {
  if (!supabase) return { items: [], error: 'Connect the restaurant backend and free AI key to convert a menu photo.' };
  const { data, error } = await supabase.functions.invoke('parse-menu-image', { body: { restaurantId, imageDataUrl } });
  if (error || !Array.isArray(data?.items)) return { items: [], error: data?.error ?? 'Could not read this menu photo. Try a clearer image.' };
  return { items: data.items as MenuImportItem[], error: null };
}

export async function getRestaurantMetrics(): Promise<RestaurantMetrics> {
  if (!supabase) return getDemoMetrics();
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
  if (!supabase) return getDemoOrderHistory();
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
  if (!supabase) return addDemoTable(tableNumber);
  const { error } = await supabase.from('dining_tables').insert({ restaurant_id: restaurantId, table_number: tableNumber.trim() });
  return error ? 'Could not add that table. Table numbers must be unique.' : null;
}

export async function addMenuItem(
  restaurantId: string,
  item: Pick<MenuItem, 'name' | 'description' | 'price' | 'category' | 'preparationMinutes'> & { isAvailable?: boolean },
): Promise<string | null> {
  if (!supabase) return addDemoMenuItem(item);
  const { error } = await supabase.from('menu_items').insert({
    restaurant_id: restaurantId,
    name: item.name.trim(),
    description: item.description.trim() || null,
    price: item.price,
    category: item.category.trim(),
    is_available: item.isAvailable ?? true,
    preparation_minutes: item.preparationMinutes ?? 15,
  });
  return error ? 'Could not add this menu item. Check the details and try again.' : null;
}

export async function updateMenuItem(
  restaurantId: string,
  itemId: string,
  item: Pick<MenuItem, 'name' | 'description' | 'price' | 'category' | 'preparationMinutes'> & { isAvailable: boolean },
): Promise<string | null> {
  if (!supabase) return updateDemoMenuItem(itemId, item);
  const { error } = await supabase.from('menu_items').update({
    name: item.name.trim(),
    description: item.description.trim() || null,
    price: item.price,
    category: item.category.trim(),
    is_available: item.isAvailable,
    preparation_minutes: item.preparationMinutes ?? 15,
  }).eq('id', itemId).eq('restaurant_id', restaurantId);
  return error ? 'Could not update this menu item. Check the details and try again.' : null;
}

export async function deleteMenuItem(restaurantId: string, itemId: string): Promise<string | null> {
  if (!supabase) return deleteDemoMenuItem(itemId);
  const { error } = await supabase.from('menu_items').delete().eq('id', itemId).eq('restaurant_id', restaurantId);
  return error ? 'This item is in order history and cannot be deleted. Mark it unavailable instead.' : null;
}

export type { RestaurantTable };
