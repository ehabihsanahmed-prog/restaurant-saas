import { supabase } from './supabase';

export type KitchenOrder = {
  id: string;
  status: 'pending' | 'confirmed' | 'preparing' | 'ready' | 'served' | 'cancelled';
  total: number;
  estimated_minutes: number | null;
  customer_note: string | null;
  created_at: string;
  dining_tables: { table_number: string } | null;
  order_items: { item_name: string; quantity: number }[];
};

export async function getKitchenOrders(): Promise<KitchenOrder[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('orders')
    .select('id, status, total, estimated_minutes, customer_note, created_at, dining_tables(table_number), order_items(item_name, quantity)')
    .in('status', ['pending', 'confirmed', 'preparing', 'ready'])
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Could not load kitchen orders:', error.message);
    return [];
  }

  return (data ?? []).map((order) => ({
    ...order,
    total: Number(order.total),
    dining_tables: Array.isArray(order.dining_tables)
      ? order.dining_tables[0] ?? null
      : order.dining_tables,
  })) as KitchenOrder[];
}

export async function updateOrderStatus(
  orderId: string,
  status: KitchenOrder['status'],
): Promise<string | null> {
  if (!supabase) return 'The kitchen service is not configured yet.';

  const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
  return error ? 'Could not update that order. Please try again.' : null;
}

export async function sendKitchenSignInLink(email: string): Promise<string | null> {
  if (!supabase) return 'The kitchen service is not configured yet.';

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: 'restaurant-saas://menu?mode=kitchen' },
  });

  if (!error) return null;
  if (error.message.toLowerCase().includes('rate limit')) {
    return 'Supabase has temporarily limited sign-in emails for this project. Please wait a while before trying again.';
  }

  return 'Could not send the sign-in link. Check the email address and try again.';
}
