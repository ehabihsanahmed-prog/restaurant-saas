import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { signInStaffWithPassword } from '../lib/kitchen';
import { addMenuItem, addRestaurantTable, configureRazorpay, deleteMenuItem, getCurrentRestaurant, getManagedMenu, getRazorpaySetupStatus, getRestaurantMetrics, getRestaurantOrderHistory, parseMenuImage, updateMenuItem, updatePaymentOptions, uploadMenuMedia, type MenuImportItem, type RazorpaySetupStatus, type RestaurantMetrics, type RestaurantOrderHistoryItem, type RestaurantProfile } from '../lib/management';
import { supabase } from '../lib/supabase';
import { getRestaurantTables, type RestaurantTable } from '../lib/tables';
import { getDemoSignedInRole } from '../lib/demo';
import type { MenuItem } from '../types/restaurant';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read this file.'));
    reader.onerror = () => reject(new Error('Could not read this file.'));
    reader.readAsDataURL(file);
  });
}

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
  const [selectedMediaFile, setSelectedMediaFile] = useState<File | null>(null);
  const [importDrafts, setImportDrafts] = useState<MenuImportItem[]>([]);
  const [isReadingMenu, setIsReadingMenu] = useState(false);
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
    setSelectedMediaFile(null);
    setItemName(item.name);
    setItemDescription(item.description);
    setItemPrice(String(item.price));
    setItemCategory(item.category);
    setItemAvailable(item.isAvailable !== false);
  };

  const removeMenuItem = (item: MenuItem) => {
    if (!restaurant) return;
    const remove = async () => {
      const error = await deleteMenuItem(restaurant.id, item.id);
      setMessage(error ?? `${item.name} removed from the menu.`);
      if (!error) {
        if (editingMenuItemId === item.id) setEditingMenuItemId(null);
        await refresh();
      }
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Remove ${item.name} from the menu? Existing order history is kept.`)) void remove();
    } else {
      Alert.alert('Remove menu item?', `Remove ${item.name} from the menu? Existing order history is kept.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => void remove() },
      ]);
    }
  };

  const chooseMenuPhotos = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') { setMessage('Menu photo import is available in the web manager.'); return; }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) return;
      if (files.length > 6) { setMessage('Choose up to 6 menu page photos at a time.'); return; }
      if (files.some((file) => file.size > 4 * 1024 * 1024)) { setMessage('Each menu photo must be 4 MB or smaller.'); return; }
      setIsReadingMenu(true);
      setMessage(`Reading ${files.length} menu photo${files.length === 1 ? '' : 's'}…`);
      const drafts: MenuImportItem[] = [];
      const errors: string[] = [];
      try {
        for (const file of files) {
          const result = await parseMenuImage(restaurant!.id, await readFileAsDataUrl(file));
          if (result.error) errors.push(result.error);
          else drafts.push(...result.items);
        }
        setImportDrafts((current) => [...current, ...drafts]);
        setMessage(drafts.length ? `${drafts.length} dish draft${drafts.length === 1 ? '' : 's'} ready to review. Check each price before saving.` : errors[0] ?? 'No clearly priced dishes found. Try a sharper photo.');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Could not read those menu photos.');
      } finally {
        setIsReadingMenu(false);
      }
    };
    input.click();
  };

  const updateImportDraft = (index: number, key: keyof MenuImportItem, value: string) => {
    setImportDrafts((current) => current.map((item, itemIndex) => itemIndex === index
      ? { ...item, [key]: key === 'price' ? Number(value) : value }
      : item));
  };

  const saveImportDrafts = async () => {
    if (!restaurant || importDrafts.length === 0) return;
    const invalid = importDrafts.some((item) => !item.name.trim() || !item.category.trim() || !Number.isFinite(item.price) || item.price < 0);
    if (invalid) { setMessage('Check every imported dish name, category, and price before saving.'); return; }
    let saved = 0;
    for (const item of importDrafts) {
      const error = await addMenuItem(restaurant.id, { ...item, isAvailable: true });
      if (error) { setMessage(`${saved} items saved; ${error}`); await refresh(); return; }
      saved += 1;
    }
    setImportDrafts([]);
    setMessage(`${saved} reviewed dish${saved === 1 ? '' : 'es'} added to your menu.`);
    await refresh();
  };

  const chooseDishMedia = () => {
    if (!editingMenuItemId) { setMessage('Save the dish details first, then attach its photo or video.'); return; }
    if (Platform.OS !== 'web' || typeof document === 'undefined') { setMessage('Dish media upload is available in the web manager.'); return; }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime';
    input.onchange = () => setSelectedMediaFile(input.files?.[0] ?? null);
    input.click();
  };

  const uploadDishMedia = async () => {
    if (!restaurant || !editingMenuItemId || !selectedMediaFile) return;
    setMessage('Uploading dish media…');
    const error = await uploadMenuMedia(restaurant.id, editingMenuItemId, selectedMediaFile);
    setMessage(error ?? 'Dish photo or video added to the customer menu.');
    if (!error) { setSelectedMediaFile(null); await refresh(); }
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
      <Pressable onPress={() => { if (typeof window !== 'undefined') void Linking.openURL(`${window.location.origin}${window.location.pathname}?mode=reset-password`); }}><Text style={styles.cancelEdit}>Forgot password? Verify by email</Text></Pressable>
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
            {razorpayStatus?.isConfigured ? <Text style={styles.connectedText}>Connected to Razorpay {razorpayStatus.mode} mode · key ending {razorpayStatus.keySuffix}</Text> : <View style={styles.razorpayForm}><Text style={styles.formHelp}>1. Open your Razorpay Dashboard and switch to Test Mode. 2. Go to Account & Settings → API Keys → Generate Key. 3. Paste the Key ID and Key Secret below. We verify and encrypt the secret on the server. Test payments are simulated; use Live keys only after testing and account activation.</Text><Pressable onPress={() => void Linking.openURL('https://razorpay.com/docs/payments/payment-gateway/quick-integration/integration-steps?locale=en-IN')}><Text style={styles.razorpayGuide}>Open Razorpay setup guide ↗</Text></Pressable><TextInput autoCapitalize="none" onChangeText={setRazorpayKeyId} placeholder="Razorpay Test Key ID" placeholderTextColor="#8A918D" style={styles.input} value={razorpayKeyId} /><TextInput autoCapitalize="none" onChangeText={setRazorpayKeySecret} placeholder="Razorpay Test Key Secret" placeholderTextColor="#8A918D" secureTextEntry style={styles.input} value={razorpayKeySecret} /><Pressable style={styles.primaryButton} onPress={connectRazorpay}><Text style={styles.primaryButtonText}>Connect Razorpay securely</Text></Pressable></View>}
          </>}
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Recent orders</Text><Text style={styles.sectionText}>Latest 12 orders for your restaurant</Text>
          {recentOrders.length === 0 ? <Text style={styles.noOrders}>No customer orders yet.</Text> : recentOrders.map((order) => <View key={order.id} style={styles.orderRow}><View><Text style={styles.orderTable}>Table {order.dining_tables?.table_number ?? '—'}</Text><Text style={styles.orderId}>#{order.id.slice(0, 8).toUpperCase()}</Text></View><View style={styles.orderRight}><Text style={styles.orderStatus}>{order.status}</Text><Text style={styles.orderTotal}>Rs. {order.total}</Text></View></View>)}
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Tables</Text><Text style={styles.sectionText}>{tables.length} active table{tables.length === 1 ? '' : 's'}</Text>
          <View style={styles.row}><TextInput keyboardType="numbers-and-punctuation" onChangeText={setTableNumber} placeholder="Table number" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={tableNumber} /><Pressable style={styles.addButton} onPress={createTable}><Text style={styles.addButtonText}>Add</Text></Pressable></View>
          <View style={styles.chips}>{tables.map((table) => <View key={table.id} style={styles.chip}><Text style={styles.chipText}>Table {table.table_number}</Text></View>)}</View>
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Import menu from photos</Text><Text style={styles.sectionText}>Upload clear menu page photos. AI turns readable dish names, prices, and categories into editable drafts for you to review.</Text>
          <Pressable disabled={isReadingMenu} style={[styles.primaryButton, isReadingMenu && styles.disabledButton]} onPress={chooseMenuPhotos}><Text style={styles.primaryButtonText}>{isReadingMenu ? 'Reading menu photos…' : 'Choose menu photos'}</Text></Pressable>
          <Text style={styles.settingSmall}>JPG, PNG, or WebP · up to 6 photos · each up to 4 MB. Photos are sent to the configured AI provider for extraction.</Text>
          {importDrafts.map((item, index) => <View key={`${index}-${item.name}`} style={styles.importCard}>
            <Text style={styles.importLabel}>DISH {index + 1} · REVIEW BEFORE SAVING</Text>
            <TextInput onChangeText={(value) => updateImportDraft(index, 'name', value)} placeholder="Dish name" placeholderTextColor="#8A918D" style={styles.input} value={item.name} />
            <TextInput multiline onChangeText={(value) => updateImportDraft(index, 'description', value)} placeholder="Description" placeholderTextColor="#8A918D" style={styles.input} value={item.description} />
            <View style={styles.row}><TextInput keyboardType="decimal-pad" onChangeText={(value) => updateImportDraft(index, 'price', value)} placeholder="Price" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={Number.isFinite(item.price) ? String(item.price) : ''} /><TextInput onChangeText={(value) => updateImportDraft(index, 'category', value)} placeholder="Category" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={item.category} /></View>
            <Pressable onPress={() => setImportDrafts((current) => current.filter((_draft, draftIndex) => draftIndex !== index))}><Text style={styles.cancelEdit}>Remove this draft</Text></Pressable>
          </View>)}
          {importDrafts.length ? <Pressable style={styles.primaryButton} onPress={saveImportDrafts}><Text style={styles.primaryButtonText}>Save {importDrafts.length} reviewed item{importDrafts.length === 1 ? '' : 's'} to menu</Text></Pressable> : null}
        </View>
        <View style={styles.section}><Text style={styles.sectionTitle}>Menu</Text><Text style={styles.sectionText}>{menu.length} menu item{menu.length === 1 ? '' : 's'} · tap a dish below to edit it or add its media</Text>
          <TextInput onChangeText={setItemName} placeholder="Dish name" placeholderTextColor="#8A918D" style={styles.input} value={itemName} />
          <TextInput multiline onChangeText={setItemDescription} placeholder="Short description (optional)" placeholderTextColor="#8A918D" style={styles.input} value={itemDescription} />
          <View style={styles.row}><TextInput keyboardType="decimal-pad" onChangeText={setItemPrice} placeholder="Price (Rs.)" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={itemPrice} /><TextInput onChangeText={setItemCategory} placeholder="Category" placeholderTextColor="#8A918D" style={[styles.input, styles.rowInput]} value={itemCategory} /></View>
          <Pressable onPress={() => setItemAvailable((available) => !available)} style={styles.settingRow}><Text style={styles.settingName}>Available to order</Text><Text style={[styles.settingValue, itemAvailable && styles.settingOn]}>{itemAvailable ? 'Yes' : 'No'}</Text></Pressable>
          <Pressable style={styles.primaryButton} onPress={createMenuItem}><Text style={styles.primaryButtonText}>{editingMenuItemId ? 'Save menu item' : 'Add menu item'}</Text></Pressable>
          {editingMenuItemId ? <Pressable onPress={() => { setEditingMenuItemId(null); setItemName(''); setItemDescription(''); setItemPrice(''); setItemCategory('Mains'); setItemAvailable(true); }}><Text style={styles.cancelEdit}>Cancel editing</Text></Pressable> : null}
          {editingMenuItemId ? <View style={styles.mediaEditor}><Text style={styles.settingName}>Dish photo or video</Text><Text style={styles.settingSmall}>Customers will see a preview button on this dish.</Text><Pressable style={styles.secondaryButton} onPress={chooseDishMedia}><Text style={styles.secondaryButtonText}>{selectedMediaFile ? selectedMediaFile.name : 'Choose photo or video'}</Text></Pressable>{selectedMediaFile ? <Pressable style={styles.primaryButton} onPress={uploadDishMedia}><Text style={styles.primaryButtonText}>Upload media for this dish</Text></Pressable> : null}{menu.find((item) => item.id === editingMenuItemId)?.mediaUrl ? <Text style={styles.connectedText}>Media attached · choose another file to replace it.</Text> : null}</View> : null}
          {menu.map((item) => <View key={item.id} style={styles.menuRow}><Pressable onPress={() => editMenuItem(item)} style={styles.menuRowMain}><Text style={styles.menuName}>{item.name}</Text><Text style={styles.menuCategory}>{item.category} · tap to edit</Text></Pressable><Pressable accessibilityLabel={`${item.isAvailable === false ? 'Enable' : 'Disable'} ${item.name}`} onPress={() => { if (!restaurant) return; void updateMenuItem(restaurant.id, item.id, { name: item.name, description: item.description, price: item.price, category: item.category, preparationMinutes: item.preparationMinutes, isAvailable: item.isAvailable === false }).then(async (error) => { setMessage(error ?? `${item.name} is now ${item.isAvailable === false ? 'available' : 'unavailable'}.`); if (!error) await refresh(); }); }} style={styles.menuAction}><Text style={styles.menuActionText}>{item.isAvailable === false ? 'Enable' : 'Disable'}</Text></Pressable><Pressable accessibilityLabel={`Remove ${item.name}`} onPress={() => removeMenuItem(item)} style={styles.menuDelete}><Text style={styles.menuDeleteText}>Remove</Text></Pressable><Text style={styles.menuPrice}>Rs. {item.price}</Text></View>)}
        </View>
        </> : <View style={styles.section}><Text style={styles.sectionTitle}>Access paused</Text><Text style={styles.sectionText}>This restaurant’s subscription is {restaurant.subscription_status.replace('_', ' ')}. Menu, kitchen, and ordering access are paused. Contact your TableMate administrator to restore access.</Text></View>}
      </> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#FFF9F3', flexGrow: 1, padding: 22, paddingTop: 62 }, loginScreen: { backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 26 }, kicker: { color: '#A16B3A', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }, title: { color: '#183C35', fontSize: 29, fontWeight: '800', marginTop: 7 }, subtitle: { color: '#706861', fontSize: 15, lineHeight: 22, marginTop: 8 }, input: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 12, borderWidth: 1, color: '#1D2723', fontSize: 15, marginTop: 11, paddingHorizontal: 13, paddingVertical: 13 }, primaryButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 12, marginTop: 12, paddingVertical: 14 }, primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' }, message: { color: '#706861', fontSize: 14, lineHeight: 20, marginTop: 16, textAlign: 'center' }, loader: { marginTop: 26 }, empty: { color: '#706861', fontSize: 15, marginTop: 26, textAlign: 'center' }, metrics: { flexDirection: 'row', gap: 8, marginTop: 20 }, metricCard: { backgroundColor: '#183C35', borderRadius: 13, flex: 1, padding: 11 }, metricNumber: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' }, metricLabel: { color: '#D6E3DE', fontSize: 9, fontWeight: '800', letterSpacing: 0.5, marginTop: 5 }, section: { backgroundColor: '#FFFFFF', borderRadius: 17, marginTop: 22, padding: 16 }, sectionTitle: { color: '#183C35', fontSize: 19, fontWeight: '800' }, sectionText: { color: '#706861', fontSize: 13, marginTop: 3 }, settingRow: { alignItems: 'center', borderTopColor: '#F0E6DC', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 13, paddingTop: 13 }, settingName: { color: '#1D2723', fontSize: 15, fontWeight: '800' }, settingSmall: { color: '#8A7566', fontSize: 11, marginTop: 3 }, settingValue: { color: '#8A7566', fontSize: 13, fontWeight: '800' }, settingOn: { color: '#276051' }, razorpayForm: { marginTop: 6 }, formHelp: { color: '#706861', fontSize: 12, lineHeight: 18, marginTop: 12 }, razorpayGuide: { color: '#276051', fontSize: 13, fontWeight: '800', marginTop: 12 }, connectedText: { color: '#276051', fontSize: 13, fontWeight: '800', marginTop: 13 }, cancelEdit: { color: '#8A7566', fontSize: 12, fontWeight: '700', marginTop: 12, textAlign: 'center' }, planGate: { color: '#8A7566', fontSize: 12, lineHeight: 18, marginTop: 14 }, noOrders: { color: '#8A7566', fontSize: 14, marginTop: 18, textAlign: 'center' }, orderRow: { alignItems: 'center', borderTopColor: '#F0E6DC', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, paddingTop: 13 }, orderTable: { color: '#1D2723', fontSize: 15, fontWeight: '800' }, orderId: { color: '#8A7566', fontSize: 11, fontWeight: '700', marginTop: 3 }, orderRight: { alignItems: 'flex-end' }, orderStatus: { color: '#276051', fontSize: 12, fontWeight: '800', textTransform: 'capitalize' }, orderTotal: { color: '#183C35', fontSize: 14, fontWeight: '800', marginTop: 4 }, row: { flexDirection: 'row', gap: 9 }, rowInput: { flex: 1 }, addButton: { alignItems: 'center', backgroundColor: '#C86532', borderRadius: 12, justifyContent: 'center', marginTop: 11, paddingHorizontal: 17 }, addButtonText: { color: '#FFFFFF', fontWeight: '800' }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }, chip: { backgroundColor: '#E7F0E9', borderRadius: 11, paddingHorizontal: 10, paddingVertical: 7 }, chipText: { color: '#276051', fontSize: 12, fontWeight: '800' }, importCard: { backgroundColor: '#FFF9F3', borderColor: '#E7DDD2', borderRadius: 13, borderWidth: 1, marginTop: 12, padding: 12 }, importLabel: { color: '#A16B3A', fontSize: 10, fontWeight: '800', letterSpacing: 0.7 }, mediaEditor: { backgroundColor: '#F5F1EA', borderRadius: 12, marginTop: 14, padding: 12 }, secondaryButton: { alignItems: 'center', backgroundColor: '#E7F0E9', borderRadius: 10, marginTop: 10, padding: 12 }, secondaryButtonText: { color: '#276051', fontSize: 13, fontWeight: '800' }, disabledButton: { opacity: 0.6 }, menuRowMain: { flex: 1 }, menuAction: { backgroundColor: '#E7F0E9', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 7 }, menuActionText: { color: '#276051', fontSize: 10, fontWeight: '800' }, menuDelete: { backgroundColor: '#FCE8E6', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 7 }, menuDeleteText: { color: '#B42318', fontSize: 10, fontWeight: '800' }, menuRow: { alignItems: 'center', borderTopColor: '#F0E6DC', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', gap: 7, marginTop: 14, paddingTop: 14 }, menuName: { color: '#1D2723', fontSize: 15, fontWeight: '800' }, menuCategory: { color: '#8A7566', fontSize: 12, marginTop: 2 }, menuPrice: { color: '#183C35', fontSize: 14, fontWeight: '800' },
});
