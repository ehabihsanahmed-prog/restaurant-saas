import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CartItem, MenuItem } from '../types/restaurant';

const DEMO_KEY = 'restaurant-saas/offline-demo-v1';
const DEMO_AUTH_KEY = 'restaurant-saas/offline-demo-auth-v1';
const PRIMARY_ID = 'demo-saffron';

export type DemoRole = 'staff' | 'platform-admin';
export type DemoStatus = 'pending' | 'confirmed' | 'preparing' | 'ready' | 'served' | 'cancelled';

export type DemoTable = { id: string; table_number: string; public_code: string; is_active: boolean };
export type DemoRestaurant = {
  id: string;
  name: string;
  subscription_tier: 'normal' | 'pro' | 'premium';
  subscription_status: 'active' | 'past_due' | 'paused' | 'cancelled';
  subscription_expires_at: string | null;
  created_at: string;
};
export type DemoOrder = {
  id: string;
  restaurant_id: string;
  table_id: string;
  table_number: string;
  table_code: string;
  session_id: string;
  status: DemoStatus;
  total: number;
  estimated_minutes: number;
  customer_note: string | null;
  payment_method: 'counter' | 'razorpay';
  created_at: string;
  items: { menu_item_id: string; item_name: string; unit_price: number; quantity: number }[];
};
type DemoState = {
  restaurants: DemoRestaurant[];
  menu: MenuItem[];
  tables: DemoTable[];
  orders: DemoOrder[];
  accepts_pay_at_counter: boolean;
  accepts_razorpay: boolean;
};

const initialMenu: MenuItem[] = [
  { id: 'paneer-tikka', name: 'Tandoori Paneer Tikka', description: 'Char-grilled paneer, peppers, mint chutney', price: 289, category: 'Starters', isAvailable: true, preparationMinutes: 18 },
  { id: 'butter-chicken', name: 'Butter Chicken', description: 'Creamy tomato curry with tender chicken', price: 349, category: 'Mains', isAvailable: true, preparationMinutes: 24 },
  { id: 'veg-biryani', name: 'Royal Veg Biryani', description: 'Fragrant basmati rice, vegetables, raita', price: 269, category: 'Mains', isAvailable: true, preparationMinutes: 22 },
  { id: 'chilli-noodles', name: 'Chilli Garlic Noodles', description: 'Wok-tossed noodles with a spicy garlic kick', price: 319, category: 'Mains', isAvailable: true, preparationMinutes: 16 },
  { id: 'mango-lassi', name: 'Mango Lassi', description: 'Chilled yogurt blended with ripe mango', price: 129, category: 'Drinks', isAvailable: true, preparationMinutes: 4 },
  { id: 'gulab-jamun', name: 'Gulab Jamun', description: 'Warm milk dumplings with cardamom syrup', price: 119, category: 'Desserts', isAvailable: true, preparationMinutes: 5 },
];

function createInitialState(): DemoState {
  const now = new Date().toISOString();
  return {
    restaurants: [
      { id: PRIMARY_ID, name: 'Saffron House', subscription_tier: 'premium', subscription_status: 'active', subscription_expires_at: null, created_at: now },
      { id: 'demo-garden', name: 'Garden Table', subscription_tier: 'pro', subscription_status: 'active', subscription_expires_at: null, created_at: now },
      { id: 'demo-bistro', name: 'Copper Bistro', subscription_tier: 'normal', subscription_status: 'paused', subscription_expires_at: null, created_at: now },
    ],
    menu: initialMenu,
    tables: [{ id: 'table-07', table_number: '07', public_code: 'saffron-table-07', is_active: true }],
    orders: [],
    accepts_pay_at_counter: true,
    accepts_razorpay: false,
  };
}

export async function getDemoState(): Promise<DemoState> {
  try {
    const stored = await AsyncStorage.getItem(DEMO_KEY);
    if (!stored) {
      const initial = createInitialState();
      await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(initial));
      return initial;
    }
    const saved = JSON.parse(stored) as Partial<DemoState>;
    const defaults = createInitialState();
    return {
      ...defaults,
      ...saved,
      restaurants: Array.isArray(saved.restaurants) ? saved.restaurants : defaults.restaurants,
      menu: Array.isArray(saved.menu) ? saved.menu : defaults.menu,
      tables: Array.isArray(saved.tables) ? saved.tables : defaults.tables,
      orders: Array.isArray(saved.orders) ? saved.orders : defaults.orders,
    };
  } catch {
    const initial = createInitialState();
    await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(initial));
    return initial;
  }
}

async function saveDemoState(next: DemoState): Promise<void> {
  await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(next));
}

export async function getDemoPublicMenu(tableCode: string): Promise<MenuItem[] | null> {
  const state = await getDemoState();
  const table = state.tables.find((candidate) => candidate.public_code === tableCode && candidate.is_active);
  const restaurant = state.restaurants.find((candidate) => candidate.id === PRIMARY_ID);
  if (!table || !restaurant || restaurant.subscription_status !== 'active') return [];
  if (restaurant.subscription_expires_at && Date.parse(restaurant.subscription_expires_at) <= Date.now()) return [];
  return state.menu.filter((item) => item.isAvailable !== false);
}

export async function getDemoPublicTableContext(tableCode: string) {
  const state = await getDemoState();
  const table = state.tables.find((candidate) => candidate.public_code === tableCode && candidate.is_active);
  const restaurant = state.restaurants.find((candidate) => candidate.id === PRIMARY_ID);
  if (!table || !restaurant) return null;
  const isExpired = Boolean(restaurant.subscription_expires_at && Date.parse(restaurant.subscription_expires_at) <= Date.now());
  return {
    restaurantName: restaurant.name,
    tableNumber: table.table_number,
    acceptsRazorpay: state.accepts_razorpay && restaurant.subscription_tier !== 'normal',
    acceptsPayAtCounter: state.accepts_pay_at_counter,
    subscriptionTier: restaurant.subscription_tier,
    subscriptionStatus: isExpired ? 'paused' as const : restaurant.subscription_status,
  };
}

export async function createDemoOrder(
  tableCode: string,
  sessionId: string,
  cart: CartItem[],
  note: string,
  paymentMethod: 'counter' | 'razorpay',
): Promise<{ orderId: string | null; error: string | null }> {
  const state = await getDemoState();
  const restaurant = state.restaurants.find((candidate) => candidate.id === PRIMARY_ID);
  const table = state.tables.find((candidate) => candidate.public_code === tableCode && candidate.is_active);
  if (!restaurant || !table) return { orderId: null, error: 'This table link is not available.' };
  if (restaurant.subscription_status !== 'active' || (restaurant.subscription_expires_at && Date.parse(restaurant.subscription_expires_at) <= Date.now())) {
    return { orderId: null, error: 'This restaurant’s ordering access is paused.' };
  }
  if (paymentMethod === 'razorpay') return { orderId: null, error: 'Online checkout is not connected in this local demo. Choose Pay at counter.' };
  if (!state.accepts_pay_at_counter) return { orderId: null, error: 'Pay at counter is not available for this restaurant.' };

  const items = cart.flatMap((cartItem) => {
    const menuItem = state.menu.find((candidate) => candidate.id === cartItem.id && candidate.isAvailable !== false);
    return menuItem ? [{ menu_item_id: menuItem.id, item_name: menuItem.name, unit_price: menuItem.price, quantity: cartItem.quantity }] : [];
  });
  if (items.length === 0) return { orderId: null, error: 'Add an available menu item before placing the order.' };

  const activeOrders = state.orders.filter((order) => order.restaurant_id === PRIMARY_ID && ['pending', 'confirmed', 'preparing'].includes(order.status)).length;
    const maxPrep = Math.max(5, ...items.map((item) => state.menu.find((menuItem) => menuItem.id === item.menu_item_id)?.preparationMinutes ?? 15));
  const id = `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const order: DemoOrder = {
    id,
    restaurant_id: PRIMARY_ID,
    table_id: table.id,
    table_number: table.table_number,
    table_code: table.public_code,
    session_id: sessionId,
    status: 'pending',
    total: items.reduce((total, item) => total + item.unit_price * item.quantity, 0),
    estimated_minutes: Math.min(180, maxPrep + activeOrders * 3),
    customer_note: note.trim() || null,
    payment_method: paymentMethod,
    created_at: new Date().toISOString(),
    items,
  };
  await saveDemoState({ ...state, orders: [order, ...state.orders] });
  return { orderId: id, error: null };
}

export async function getDemoOrderStatus(orderId: string, sessionId: string) {
  const state = await getDemoState();
  const order = state.orders.find((candidate) => candidate.id === orderId && candidate.session_id === sessionId);
  return order ? { status: order.status, estimated_minutes: order.estimated_minutes } : null;
}

export async function getDemoSessionBill(tableCode: string, sessionId: string) {
  const state = await getDemoState();
  const orders = state.orders.filter((order) => order.table_code === tableCode && order.session_id === sessionId && order.payment_method === 'counter');
  const grouped = new Map<string, { item_name: string; unit_price: number; quantity: number }>();
  for (const order of orders) for (const item of order.items) {
    const key = `${item.item_name}/${item.unit_price}`;
    const previous = grouped.get(key);
    grouped.set(key, { item_name: item.item_name, unit_price: item.unit_price, quantity: (previous?.quantity ?? 0) + item.quantity });
  }
  return [...grouped.values()];
}

export async function getDemoKitchenOrders() {
  const state = await getDemoState();
  return state.orders.filter((order) => order.restaurant_id === PRIMARY_ID && ['pending', 'confirmed', 'preparing', 'ready'].includes(order.status))
    .map((order) => ({
      id: order.id,
      status: order.status,
      total: order.total,
      estimated_minutes: order.estimated_minutes,
      customer_note: order.customer_note,
      created_at: order.created_at,
      dining_tables: { table_number: order.table_number },
      order_items: order.items.map((item) => ({ item_name: item.item_name, quantity: item.quantity })),
    }));
}

export async function setDemoOrderStatus(orderId: string, status: DemoStatus): Promise<boolean> {
  const state = await getDemoState();
  if (!state.orders.some((order) => order.id === orderId && order.restaurant_id === PRIMARY_ID)) return false;
  await saveDemoState({ ...state, orders: state.orders.map((order) => order.id === orderId ? { ...order, status } : order) });
  return true;
}

export async function getDemoTables() {
  const state = await getDemoState();
  return state.tables.filter((table) => table.is_active);
}

export async function addDemoTable(tableNumber: string): Promise<string | null> {
  const state = await getDemoState();
  const normalized = tableNumber.trim();
  if (!normalized) return 'Enter a table number.';
  if (state.tables.some((table) => table.table_number.toLowerCase() === normalized.toLowerCase())) return 'That table number already exists.';
  const publicCode = `saffron-table-${normalized.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.random().toString(36).slice(2, 6)}`;
  await saveDemoState({ ...state, tables: [...state.tables, { id: `table-${Date.now()}`, table_number: normalized, public_code: publicCode, is_active: true }] });
  return null;
}

export async function getDemoRestaurantProfile() {
  const state = await getDemoState();
  const restaurant = state.restaurants.find((candidate) => candidate.id === PRIMARY_ID);
  return restaurant ? { id: restaurant.id, name: restaurant.name, accepts_razorpay: state.accepts_razorpay, accepts_pay_at_counter: state.accepts_pay_at_counter, subscription_tier: restaurant.subscription_tier, subscription_status: restaurant.subscription_status } : null;
}

export async function getDemoMenu(): Promise<MenuItem[]> {
  return (await getDemoState()).menu;
}

export async function getDemoMetrics() {
  const orders = (await getDemoState()).orders.filter((order) => order.restaurant_id === PRIMARY_ID);
  return {
    totalOrders: orders.length,
    activeOrders: orders.filter((order) => ['pending', 'confirmed', 'preparing', 'ready'].includes(order.status)).length,
    revenue: orders.filter((order) => order.status !== 'cancelled').reduce((sum, order) => sum + order.total, 0),
  };
}

export async function getDemoOrderHistory() {
  return (await getDemoState()).orders.filter((order) => order.restaurant_id === PRIMARY_ID).slice(0, 12).map((order) => ({
    id: order.id,
    status: order.status,
    total: order.total,
    created_at: order.created_at,
    dining_tables: { table_number: order.table_number },
  }));
}

export async function addDemoMenuItem(item: Pick<MenuItem, 'name' | 'description' | 'price' | 'category' | 'preparationMinutes'> & { isAvailable?: boolean }): Promise<string | null> {
  const state = await getDemoState();
  if (!item.name.trim() || !item.category.trim() || !Number.isFinite(item.price) || item.price < 0) return 'Check the dish details and price.';
  await saveDemoState({ ...state, menu: [...state.menu, { ...item, id: `dish-${Date.now()}`, name: item.name.trim(), category: item.category.trim(), description: item.description.trim(), isAvailable: item.isAvailable ?? true, preparationMinutes: item.preparationMinutes ?? 15 }] });
  return null;
}

export async function updateDemoMenuItem(itemId: string, item: Pick<MenuItem, 'name' | 'description' | 'price' | 'category' | 'preparationMinutes'> & { isAvailable: boolean }): Promise<string | null> {
  const state = await getDemoState();
  if (!state.menu.some((candidate) => candidate.id === itemId)) return 'Menu item not found.';
  await saveDemoState({ ...state, menu: state.menu.map((candidate) => candidate.id === itemId ? { ...candidate, ...item, name: item.name.trim(), description: item.description.trim(), category: item.category.trim(), preparationMinutes: item.preparationMinutes ?? candidate.preparationMinutes ?? 15 } : candidate) });
  return null;
}

export async function deleteDemoMenuItem(itemId: string): Promise<string | null> {
  const state = await getDemoState();
  if (!state.menu.some((candidate) => candidate.id === itemId)) return 'Menu item not found.';
  await saveDemoState({ ...state, menu: state.menu.filter((candidate) => candidate.id !== itemId) });
  return null;
}

export async function updateDemoPaymentOptions(options: { accepts_razorpay: boolean; accepts_pay_at_counter: boolean }): Promise<string | null> {
  const state = await getDemoState();
  const restaurant = state.restaurants.find((candidate) => candidate.id === PRIMARY_ID);
  if (!restaurant) return 'Restaurant not found.';
  if (restaurant.subscription_tier === 'normal' && options.accepts_razorpay) return 'Razorpay is included with Pro and Premium.';
  if (!options.accepts_razorpay && !options.accepts_pay_at_counter) return 'Keep at least one payment method enabled.';
  await saveDemoState({ ...state, ...options });
  return null;
}

export async function getDemoRestaurants(): Promise<DemoRestaurant[]> {
  return (await getDemoState()).restaurants;
}

export async function updateDemoSubscription(id: string, tier: DemoRestaurant['subscription_tier'], status: DemoRestaurant['subscription_status'], expiresAt: string | null): Promise<string | null> {
  const state = await getDemoState();
  if (!state.restaurants.some((restaurant) => restaurant.id === id)) return 'Restaurant not found.';
  await saveDemoState({
    ...state,
    restaurants: state.restaurants.map((restaurant) => restaurant.id === id ? { ...restaurant, subscription_tier: tier, subscription_status: status, subscription_expires_at: expiresAt } : restaurant),
    accepts_razorpay: id === PRIMARY_ID && tier === 'normal' ? false : state.accepts_razorpay,
  });
  return null;
}

export async function signInDemo(email: string, password: string, role: DemoRole): Promise<string | null> {
  const expectedEmail = role === 'platform-admin' ? 'admin@tablemate.local' : 'demo@tablemate.local';
  const expectedPassword = role === 'platform-admin' ? 'admin1234' : 'demo1234';
  if (email.trim().toLowerCase() !== expectedEmail || password !== expectedPassword) return 'Use the demo credentials listed below.';
  await AsyncStorage.setItem(DEMO_AUTH_KEY, role);
  return null;
}

export async function getDemoSignedInRole(): Promise<DemoRole | null> {
  const role = await AsyncStorage.getItem(DEMO_AUTH_KEY);
  return role === 'staff' || role === 'platform-admin' ? role : null;
}

export async function signOutDemo(): Promise<void> {
  await AsyncStorage.removeItem(DEMO_AUTH_KEY);
}

export async function resetDemoData(): Promise<void> {
  await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(createInitialState()));
}
