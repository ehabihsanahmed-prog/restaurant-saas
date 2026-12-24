import { supabase } from './supabase';
import { getDemoKitchenOrders, setDemoOrderStatus, signInDemo, type DemoStatus } from './demo';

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
  if (!supabase) return getDemoKitchenOrders() as Promise<KitchenOrder[]>;

  const { data, error } = await supabase
    .from('orders')
    .select('id, status, total, estimated_minutes, customer_note, created_at, dining_tables(table_number), order_items(item_name, quantity)')
    .in('status', ['pending', 'confirmed', 'preparing', 'ready'])
    .or('payment_method.eq.counter,payment_status.eq.paid')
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
  if (!supabase) return await setDemoOrderStatus(orderId, status as DemoStatus) ? null : 'Could not update this demo order.';

  const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
  return error ? 'Could not update that order. Please try again.' : null;
}

export async function signInStaffWithPassword(email: string, password: string, role: 'staff' | 'platform-admin' = 'staff'): Promise<string | null> {
  if (!supabase) return signInDemo(email, password, role);

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  return error ? 'Could not sign in. Check your email and password.' : null;
}
