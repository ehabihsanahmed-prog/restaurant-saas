import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { signInStaffWithPassword } from '../lib/kitchen';
import { addMenuItem, addRestaurantTable, configureRazorpay, getCurrentRestaurant, getManagedMenu, getRazorpaySetupStatus, getRestaurantMetrics, getRestaurantOrderHistory, updateMenuItem, updatePaymentOptions, type RazorpaySetupStatus, type RestaurantMetrics, type RestaurantOrderHistoryItem, type RestaurantProfile } from '../lib/management';
import { supabase } from '../lib/supabase';
import { getRestaurantTables, type RestaurantTable } from '../lib/tables';
import { getDemoSignedInRole } from '../lib/demo';
import type { MenuItem } from '../types/restaurant';

export function RestaurantManager() {
  const [isStaff, setIsStaff] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [restaurant, setRestaurant] = useState<RestaurantProfile | null>(null);
  const [metrics, setMetrics] = useState<RestaurantMetrics>({ totalOrders: 0, activeOrders: 0, revenue: 0 });
  const [recentOrders, setRecentOrders] = useState<RestaurantOrderHistoryItem[]>([]);
  const [razorpayStatus, setRazorpayStatus] = useState<RazorpaySetupStatus | null>(null);
  const [razorpayKeyId, setRazorpayKeyId] = useState('');
  const [razorpayKeySecret, setRazorpayKeySecret] = useState('');
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [tableNumber, setTableNumber] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCategory, setItemCategory] = useState('Mains');
  const [editingMenuItemId, setEditingMenuItemId] = useState<string | null>(null);
  const [itemAvailable, setItemAvailable] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

  const refresh = async () => {
    setIsLoading(true);
    const [profile, tableRows, menuRows, restaurantMetrics, orderRows] = await Promise.all([getCurrentRestaurant(), getRestaurantTables(), getManagedMenu(), getRestaurantMetrics(), getRestaurantOrderHistory()]);
    setRestaurant(profile);
    setTables(tableRows);
    setMenu(menuRows);
    setMetrics(restaurantMetrics);
    setRecentOrders(orderRows);
    setRazorpayStatus(profile ? await getRazorpaySetupStatus(profile.id) : null);
    setIsLoading(false);
  };

  useEffect(() => {
    if (!supabase) {
      void getDemoSignedInRole().then((role) => setIsStaff(role === 'staff'));
      return;
    }
    supabase.auth.getSession().then(({ data }) => setIsStaff(Boolean(data.session)));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setIsStaff(Boolean(session)));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (isStaff) refresh(); }, [isStaff]);

  const signIn = async () => {
    if (!email.trim() || !password) return;
    setMessage('Signing in…');
    const error = await signInStaffWithPassword(email.trim(), password);
    setMessage(error);
    if (!error && !supabase) setIsStaff(true);
  };

  const createTable = async () => {
    if (!restaurant || !tableNumber.trim()) return;
    const error = await addRestaurantTable(restaurant.id, tableNumber);
    setMessage(error ?? `Table ${tableNumber.trim()} added. It is ready in the QR manager.`);
    if (!error) { setTableNumber(''); await refresh(); }
  };

  const createMenuItem = async () => {
    const price = Number(itemPrice);
    if (!restaurant || !itemName.trim() || !itemCategory.trim() || !Number.isFinite(price) || price < 0) return;
    const item = { name: itemName, description: itemDescription, price, category: itemCategory, isAvailable: itemAvailable };
    const error = editingMenuItemId
      ? await updateMenuItem(restaurant.id, editingMenuItemId, item)
      : await addMenuItem(restaurant.id, item);
    setMessage(error ?? `${itemName.trim()} ${editingMenuItemId ? 'updated' : 'added to'} the menu.`);
    if (!error) { setItemName(''); setItemDescription(''); setItemPrice(''); setItemCategory('Mains'); setEditingMenuItemId(null); setItemAvailable(true); await refresh(); }
  };

  const editMenuItem = (item: MenuItem) => {
    setEditingMenuItemId(item.id);
    setItemName(item.name);
    setItemDescription(item.description);
    setItemPrice(String(item.price));
    setItemCategory(item.category);
    setItemAvailable(item.isAvailable !== false);
  };

  const togglePaymentOption = async (option: 'accepts_razorpay' | 'accepts_pay_at_counter') => {
    if (!restaurant) return;
    const next = { accepts_razorpay: restaurant.accepts_razorpay, accepts_pay_at_counter: restaurant.accepts_pay_at_counter, [option]: !restaurant[option] };
    if (!next.accepts_razorpay && !next.accepts_pay_at_counter) { setMessage('Keep at least one payment method enabled.'); return; }
    const error = await updatePaymentOptions(restaurant.id, next);
    setMessage(error ?? 'Payment options saved.');
    if (!error) await refresh();
  };

  const connectRazorpay = async () => {
    if (!restaurant || !razorpayKeyId.trim() || !razorpayKeySecret) return;
    if (restaurant.subscription_tier === 'normal') { setMessage('Razorpay is available on the Pro and Premium plans.'); return; }
    setMessage('Verifying Razorpay account securely…');
    const error = await configureRazorpay(restaurant.id, razorpayKeyId, razorpayKeySecret);
    setMessage(error ?? 'Razorpay credentials were stored securely. Test checkout is ready after the checkout migration and Edge Functions are deployed.');
    if (!error) { setRazorpayKeySecret(''); await refresh(); }
  };

  if (!isStaff) return (
    <View style={styles.loginScreen}>
      <Text style={styles.kicker}>RESTAURANT TOOLS</Text><Text style={styles.title}>Manage restaurant</Text>
      <Text style={styles.subtitle}>Sign in with your staff email and password to manage tables and menu items.</Text>
      <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="staff@restaurant.com" placeholderTextColor="#8A918D" style={styles.input} value={email} />
      <TextInput autoComplete="current-password" onChangeText={setPassword} placeholder="Password" placeholderTextColor="#8A918D" secureTextEntry style={styles.input} value={password} />
      <Pressable style={styles.primaryButton} onPress={signIn}><Text style={styles.primaryButtonText}>Sign in</Text></Pressable>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.kicker}>RESTAURANT TOOLS</Text><Text style={styles.title}>{restaurant?.name ?? 'Your restaurant'}</Text>
      <Text style={styles.subtitle}>Add tables for unique QR codes, then add menu items customers can order.</Text>
      {isLoading ? <ActivityIndicator color="#C86532" size="large" style={styles.loader} /> : null}
      {!isLoading && !restaurant ? <Text style={styles.empty}>This account is not linked to a restaurant yet. Complete owner onboarding first.</Text> : null}
      {restaurant ? <>
        <View style={styles.section}><Text style={styles.sectionTitle}>Subscription</Text><Text style={styles.sectionText}>Current plan: <Text style={styles.settingName}>{restaurant.subscription_tier}</Text> · access {restaurant.subscription_status.replace('_', ' ')}</Text><Text style={styles.settingSmall}>Contact your TableMate administrator to change this restaurant’s plan.</Text></View>
        {restaurant.subscription_status === 'active' ? <>
        <View style={styles.metrics}>
          <View style={styles.metricCard}><Text style={styles.metricNumber}>{metrics.totalOrders}</Text><Text style={styles.metricLabel}>TOTAL ORDERS</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricNumber}>{metrics.activeOrders}</Text><Text style={styles.metricLabel}>ACTIVE NOW</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricNumber}>Rs. {metrics.revenue}</Text><Text style={styles.metricLabel}>ORDER VALUE</Text></View>
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Payment options</Text><Text style={styles.sectionText}>Choose what customers can see at checkout.</Text>
          <Pressable onPress={() => togglePaymentOption('accepts_pay_at_counter')} style={styles.settingRow}><Text style={styles.settingName}>Pay at counter</Text><Text style={[styles.settingValue, restaurant.accepts_pay_at_counter && styles.settingOn]}>{restaurant.accepts_pay_at_counter ? 'Enabled' : 'Disabled'}</Text></Pressable>
          {restaurant.subscription_tier === 'normal' ? <Text style={styles.planGate}>UPI / Razorpay is included with Pro and Premium. Pay at counter stays available for restaurant orders.</Text> : <>
            <Pressable onPress={() => togglePaymentOption('accepts_razorpay')} style={styles.settingRow}><View><Text style={styles.settingName}>UPI / Razorpay</Text><Text style={styles.settingSmall}>Requires Razorpay keys before taking payments.</Text></View><Text style={[styles.settingValue, restaurant.accepts_razorpay && styles.settingOn]}>{restaurant.accepts_razorpay ? 'Enabled' : 'Disabled'}</Text></Pressable>
            {razorpayStatus?.isConfigured ? <Text style={styles.connectedText}>Connected to Razorpay {razorpayStatus.mode} mode · key ending {razorpayStatus.keySuffix}</Text> : <View style={styles.razorpayForm}><Text style={styles.formHelp}>Connect this restaurant’s own Razorpay account. Use Test keys first, then replace them with Live keys when ready.</Text><TextInput autoCapitalize="none" onChangeText={setRazorpayKeyId} placeholder="Razorpay Key ID" placeholderTextColor="#8A918D" style={styles.input} value={razorpayKeyId} /><TextInput autoCapitalize="none" onChangeText={setRazorpayKeySecret} placeholder="Razorpay Key Secret" placeholderTextColor="#8A918D" secureTextEntry style={styles.input} value={razorpayKeySecret} /><Pressable style={styles.primaryButton} onPress={connectRazorpay}><Text style={styles.primaryButtonText}>Connect Razorpay securely</Text></Pressable></View>}
          </>}
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Recent orders</Text><Text style={styles.sectionText}>Latest 12 orders for your restaurant</Text>
          {recentOrders.length === 0 ? <Text style={styles.noOrders}>No customer orders yet.</Text> : recentOrders.map((order) => <View key={order.id} style={styles.orderRow}><View><Text style={styles.orderTable}>Table {order.dining_tables?.table_number ?? '—'}</Text><Text style={styles.orderId}>#{order.id.slice(0, 8).toUpperCase()}</Text></View><View style={styles.orderRight}><Text style={styles.orderStatus}>{order.status}</Text><Text style={styles.orderTotal}>Rs. {order.total}</Text></View></View>)}
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Tables</Text><Text style={styles.sectionText}>{tables.length} active table{tables.length === 1 ? '' : 's'}</Text>
          <View style={styles.row}><TextInput keyboardType="numbers-and-punctuation" onChangeText={setTableNumber} placeholder="Table number" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={tableNumber} /><Pressable style={styles.addButton} onPress={createTable}><Text style={styles.addButtonText}>Add</Text></Pressable></View>
          <View style={styles.chips}>{tables.map((table) => <View key={table.id} style={styles.chip}><Text style={styles.chipText}>Table {table.table_number}</Text></View>)}</View>
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Menu</Text><Text style={styles.sectionText}>{menu.length} menu item{menu.length === 1 ? '' : 's'}</Text>
          <TextInput onChangeText={setItemName} placeholder="Dish name" placeholderTextColor="#8A918D" style={styles.input} value={itemName} />
          <TextInput multiline onChangeText={setItemDescription} placeholder="Short description (optional)" placeholderTextColor="#8A918D" style={styles.input} value={itemDescription} />
          <View style={styles.row}><TextInput keyboardType="decimal-pad" onChangeText={setItemPrice} placeholder="Price (Rs.)" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={itemPrice} /><TextInput onChangeText={setItemCategory} placeholder="Category" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={itemCategory} /></View>
          <Pressable onPress={() => setItemAvailable((available) => !available)} style={styles.settingRow}><Text style={styles.settingName}>Available to order</Text><Text style={[styles.settingValue, itemAvailable && styles.settingOn]}>{itemAvailable ? 'Yes' : 'No'}</Text></Pressable>
          <Pressable style={styles.primaryButton} onPress={createMenuItem}><Text style={styles.primaryButtonText}>{editingMenuItemId ? 'Save menu item' : 'Add menu item'}</Text></Pressable>
          {editingMenuItemId ? <Pressable onPress={() => { setEditingMenuItemId(null); setItemName(''); setItemDescription(''); setItemPrice(''); setItemCategory('Mains'); setItemAvailable(true); }}><Text style={styles.cancelEdit}>Cancel editing</Text></Pressable> : null}
          {menu.map((item) => <Pressable key={item.id} onPress={() => editMenuItem(item)} style={styles.menuRow}><View><Text style={styles.menuName}>{item.name}</Text><Text style={styles.menuCategory}>{item.category} · {item.isAvailable === false ? 'Unavailable' : 'Tap to edit'}</Text></View><Text style={styles.menuPrice}>Rs. {item.price}</Text></Pressable>)}
        </View>
        </> : <View style={styles.section}><Text style={styles.sectionTitle}>Access paused</Text><Text style={styles.sectionText}>This restaurant’s subscription is {restaurant.subscription_status.replace('_', ' ')}. Menu, kitchen, and ordering access are paused. Contact your TableMate administrator to restore access.</Text></View>}
      </> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#FFF9F3', flexGrow: 1, padding: 22, paddingTop: 62 }, loginScreen: { backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 26 }, kicker: { color: '#A16B3A', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }, title: { color: '#183C35', fontSize: 29, fontWeight: '800', marginTop: 7 }, subtitle: { color: '#706861', fontSize: 15, lineHeight: 22, marginTop: 8 }, input: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 12, borderWidth: 1, color: '#1D2723', fontSize: 15, marginTop: 11, paddingHorizontal: 13, paddingVertical: 13 }, primaryButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 12, marginTop: 12, paddingVertical: 14 }, primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' }, message: { color: '#706861', fontSize: 14, lineHeight: 20, marginTop: 16, textAlign: 'center' }, loader: { marginTop: 26 }, empty: { color: '#706861', fontSize: 15, marginTop: 26, textAlign: 'center' }, metrics: { flexDirection: 'row', gap: 8, marginTop: 20 }, metricCard: { backgroundColor: '#183C35', borderRadius: 13, flex: 1, padding: 11 }, metricNumber: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' }, metricLabel: { color: '#D6E3DE', fontSize: 9, fontWeight: '800', letterSpacing: 0.5, marginTop: 5 }, section: { backgroundColor: '#FFFFFF', borderRadius: 17, marginTop: 22, padding: 16 }, sectionTitle: { color: '#183C35', fontSize: 19, fontWeight: '800' }, sectionText: { color: '#706861', fontSize: 13, marginTop: 3 }, settingRow: { alignItems: 'center', borderTopColor: '#F0E6DC', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 13, paddingTop: 13 }, settingName: { color: '#1D2723', fontSize: 15, fontWeight: '800' }, settingSmall: { color: '#8A7566', fontSize: 11, marginTop: 3 }, settingValue: { color: '#8A7566', fontSize: 13, fontWeight: '800' }, settingOn: { color: '#276051' }, razorpayForm: { marginTop: 6 }, formHelp: { color: '#706861', fontSize: 12, lineHeight: 18, marginTop: 12 }, connectedText: { color: '#276051', fontSize: 13, fontWeight: '800', marginTop: 13 }, cancelEdit: { color: '#8A7566', fontSize: 12, fontWeight: '700', marginTop: 12, textAlign: 'center' }, planGate: { color: '#8A7566', fontSize: 12, lineHeight: 18, marginTop: 14 }, noOrders: { color: '#8A7566', fontSize: 14, marginTop: 18, textAlign: 'center' }, orderRow: { alignItems: 'center', borderTopColor: '#F0E6DC', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, paddingTop: 13 }, orderTable: { color: '#1D2723', fontSize: 15, fontWeight: '800' }, orderId: { color: '#8A7566', fontSize: 11, fontWeight: '700', marginTop: 3 }, orderRight: { alignItems: 'flex-end' }, orderStatus: { color: '#276051', fontSize: 12, fontWeight: '800', textTransform: 'capitalize' }, orderTotal: { color: '#183C35', fontSize: 14, fontWeight: '800', marginTop: 4 }, row: { flexDirection: 'row', gap: 9 }, rowInput: { flex: 1 }, addButton: { alignItems: 'center', backgroundColor: '#C86532', borderRadius: 12, justifyContent: 'center', marginTop: 11, paddingHorizontal: 17 }, addButtonText: { color: '#FFFFFF', fontWeight: '800' }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }, chip: { backgroundColor: '#E7F0E9', borderRadius: 11, paddingHorizontal: 10, paddingVertical: 7 }, chipText: { color: '#276051', fontSize: 12, fontWeight: '800' }, menuRow: { alignItems: 'center', borderTopColor: '#F0E6DC', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, paddingTop: 14 }, menuName: { color: '#1D2723', fontSize: 15, fontWeight: '800' }, menuCategory: { color: '#8A7566', fontSize: 12, marginTop: 2 }, menuPrice: { color: '#183C35', fontSize: 14, fontWeight: '800' },
});
