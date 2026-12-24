import { supabase } from './supabase';
import { createDemoOrder, getDemoOrderStatus, getDemoPublicMenu, getDemoPublicTableContext } from './demo';
import type { CartItem, MenuItem } from '../types/restaurant';

type PublicMenuRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  category: string;
  preparation_minutes?: number;
};

export type PublicTableContext = {
  restaurantName: string;
  tableNumber: string;
  acceptsRazorpay: boolean;
  acceptsPayAtCounter: boolean;
  subscriptionTier: 'normal' | 'pro' | 'premium';
  subscriptionStatus: 'active' | 'past_due' | 'paused' | 'cancelled';
};

export type CustomerOrderStatus = 'pending' | 'confirmed' | 'preparing' | 'ready' | 'served' | 'cancelled';

type CustomerOrderStatusRow = {
  status: CustomerOrderStatus;
  estimated_minutes: number | null;
};

export async function getPublicMenu(tableCode: string): Promise<MenuItem[] | null> {
  if (!supabase) return getDemoPublicMenu(tableCode);

  const { data, error } = await supabase.rpc('get_public_menu_for_table', {
    p_table_code: tableCode,
  });

  if (error) {
    console.warn('Could not load the restaurant menu:', error.message);
    return null;
  }

  return (data as PublicMenuRow[]).map((item) => ({
    ...item,
    description: item.description ?? '',
    price: Number(item.price),
    preparationMinutes: Number(item.preparation_minutes ?? 15),
  }));
}

export async function getPublicTableContext(tableCode: string): Promise<PublicTableContext | null> {
  if (!supabase) return getDemoPublicTableContext(tableCode);

  const { data, error } = await supabase.rpc('get_public_table_context', {
    p_table_code: tableCode,
  });

  if (error || !data?.[0]) return null;
  return {
    restaurantName: data[0].restaurant_name,
    tableNumber: data[0].table_number,
    acceptsRazorpay: data[0].accepts_razorpay,
    acceptsPayAtCounter: data[0].accepts_pay_at_counter,
    subscriptionTier: data[0].subscription_tier,
    subscriptionStatus: data[0].subscription_status,
  };
}

export async function createOrder(
  tableCode: string,
  sessionId: string,
  cart: CartItem[],
  note: string,
  paymentMethod: 'counter' | 'razorpay',
): Promise<{ orderId: string | null; error: string | null }> {
  if (!supabase) {
    return createDemoOrder(tableCode, sessionId, cart, note, paymentMethod);
  }

  const { data, error } = await supabase.rpc('create_order_from_table', {
    p_table_code: tableCode,
    p_session_id: sessionId,
    p_items: cart.map((item) => ({ menu_item_id: item.id, quantity: item.quantity })),
    p_note: note.trim() || null,
    p_payment_method: paymentMethod,
  });

  if (error) {
    console.warn('Could not create order:', error.message);
    return { orderId: null, error: 'We could not place the order. Please try again.' };
  }

  return { orderId: data as string, error: null };
}

export async function getCustomerOrderStatus(
  orderId: string,
  sessionId: string,
): Promise<CustomerOrderStatusRow | null> {
  if (!supabase) return getDemoOrderStatus(orderId, sessionId);

  const { data, error } = await supabase.rpc('get_order_status_for_session', {
    p_order_id: orderId,
    p_session_id: sessionId,
  });

  if (error || !data?.[0]) return null;
  return data[0] as CustomerOrderStatusRow;
}
