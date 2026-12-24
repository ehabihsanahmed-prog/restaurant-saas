import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { createOrder, getCustomerOrderStatus, getPublicMenu, getPublicTableContext, type CustomerOrderStatus } from './src/lib/restaurant';
import { KitchenDashboard } from './src/components/KitchenDashboard';
import { TableQrCodeScreen } from './src/components/TableQrCodeScreen';
import { TableQrManager } from './src/components/TableQrManager';
import { RestaurantManager } from './src/components/RestaurantManager';
import { AiWaiter } from './src/components/AiWaiter';
import { PlatformAdminDashboard } from './src/components/PlatformAdminDashboard';
import type { CartItem, MenuItem } from './src/types/restaurant';
import { isSupabaseConfigured } from './src/lib/supabase';

const FALLBACK_TABLE_CODE = 'saffron-table-07';
const FALLBACK_RESTAURANT_NAME = 'Saffron House';
const FALLBACK_TABLE_NUMBER = '07';
const SESSION_ID_KEY = 'restaurant-saas/session-id';
const ACTIVE_ORDER_KEY = 'restaurant-saas/active-order-id';

const demoMenuItems: MenuItem[] = [
  { id: 'paneer-tikka', name: 'Tandoori Paneer Tikka', description: 'Char-grilled paneer, peppers, mint chutney', price: 289, category: 'Starters' },
  { id: 'butter-chicken', name: 'Butter Chicken', description: 'Creamy tomato curry with tender chicken', price: 349, category: 'Mains' },
  { id: 'veg-biryani', name: 'Royal Veg Biryani', description: 'Fragrant basmati rice, vegetables, raita', price: 269, category: 'Mains' },
];

function getTableCodeFromUrl(url: string | null): string {
  if (!url) return FALLBACK_TABLE_CODE;

  const tableCode = Linking.parse(url).queryParams?.table;
  return typeof tableCode === 'string' && tableCode.length > 0
    ? tableCode
    : FALLBACK_TABLE_CODE;
}

function createSessionId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export default function App() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isReviewingOrder, setIsReviewingOrder] = useState(false);
  const [menu, setMenu] = useState<MenuItem[]>(demoMenuItems);
  const [orderNote, setOrderNote] = useState('');
  const [restaurantName, setRestaurantName] = useState(FALLBACK_RESTAURANT_NAME);
  const [tableNumber, setTableNumber] = useState(FALLBACK_TABLE_NUMBER);
  const [acceptsRazorpay, setAcceptsRazorpay] = useState(false);
  const [acceptsPayAtCounter, setAcceptsPayAtCounter] = useState(true);
  const [subscriptionTier, setSubscriptionTier] = useState<'normal' | 'pro' | 'premium'>('normal');
  const [paymentMethod, setPaymentMethod] = useState<'counter' | 'razorpay'>('counter');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [isViewingOrder, setIsViewingOrder] = useState(false);
  const [customerOrderStatus, setCustomerOrderStatus] = useState<CustomerOrderStatus>('pending');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number | null>(20);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isRestaurantUnavailable, setIsRestaurantUnavailable] = useState(false);
  const linkedUrl = Linking.useLinkingURL();
  const tableCode = getTableCodeFromUrl(linkedUrl);
  const mode = Linking.parse(linkedUrl ?? '').queryParams?.mode;

  useEffect(() => {
    getPublicMenu(tableCode).then((databaseMenu) => {
      if (databaseMenu) setMenu(databaseMenu);
    });
    getPublicTableContext(tableCode).then((context) => {
      if (context) {
        setRestaurantName(context.restaurantName);
        setTableNumber(context.tableNumber);
        setAcceptsRazorpay(context.acceptsRazorpay);
        setAcceptsPayAtCounter(context.acceptsPayAtCounter);
        setSubscriptionTier(context.subscriptionTier);
        setPaymentMethod(context.acceptsPayAtCounter ? 'counter' : 'razorpay');
        setIsRestaurantUnavailable(context.subscriptionStatus !== 'active');
      } else if (isSupabaseConfigured) {
        setIsRestaurantUnavailable(true);
      }
    });
  }, [tableCode]);

  useEffect(() => {
    const restoreCustomerSession = async () => {
      const savedSessionId = await AsyncStorage.getItem(SESSION_ID_KEY);
      const nextSessionId = savedSessionId ?? createSessionId();
      setSessionId(nextSessionId);
      if (!savedSessionId) await AsyncStorage.setItem(SESSION_ID_KEY, nextSessionId);

      const savedOrderId = await AsyncStorage.getItem(ACTIVE_ORDER_KEY);
      if (savedOrderId) {
        setActiveOrderId(savedOrderId);
        setIsViewingOrder(true);
      }
    };

    restoreCustomerSession();
  }, []);

  useEffect(() => {
    if (!activeOrderId || !sessionId) return;

    const refreshOrderStatus = async () => {
      const status = await getCustomerOrderStatus(activeOrderId, sessionId);
      if (status) {
        setCustomerOrderStatus(status.status);
        setEstimatedMinutes(subscriptionTier === 'normal' ? null : status.estimated_minutes);
        if (status.status === 'served' || status.status === 'cancelled') {
          await AsyncStorage.removeItem(ACTIVE_ORDER_KEY);
        }
      }
    };

    refreshOrderStatus();
    const timer = setInterval(refreshOrderStatus, 10_000);
    return () => clearInterval(timer);
  }, [activeOrderId, sessionId, subscriptionTier]);

  const addToCart = (menuItem: MenuItem) => {
    setCart((currentCart) => {
      const itemAlreadyInCart = currentCart.find((item) => item.id === menuItem.id);

      if (itemAlreadyInCart) {
        return currentCart.map((item) =>
          item.id === menuItem.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }

      return [...currentCart, { ...menuItem, quantity: 1 }];
    });
  };

  const itemCount = cart.reduce((total, item) => total + item.quantity, 0);
  const orderTotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);

  const decreaseQuantity = (itemId: string) => {
    setCart((currentCart) =>
      currentCart.flatMap((item) => {
        if (item.id !== itemId) return [item];
        if (item.quantity === 1) return [];
        return [{ ...item, quantity: item.quantity - 1 }];
      }),
    );
  };

  const placeOrder = async () => {
    if (cart.length === 0 || isSubmittingOrder || !sessionId) return;

    if (paymentMethod === 'razorpay') {
      setOrderError('Online checkout is not connected in this app version yet. Please choose Pay at counter.');
      return;
    }

    setIsSubmittingOrder(true);
    setOrderError(null);
    const result = await createOrder(tableCode, sessionId, cart, orderNote, paymentMethod);
    setIsSubmittingOrder(false);

    if (result.error || !result.orderId) {
      setOrderError(result.error ?? 'We could not place the order. Please try again.');
      return;
    }

    setActiveOrderId(result.orderId);
    setIsViewingOrder(true);
    await AsyncStorage.setItem(ACTIVE_ORDER_KEY, result.orderId);
    setCustomerOrderStatus('pending');
    setEstimatedMinutes(null);
    setCart([]);
    setOrderNote('');
  };

  if (mode === 'kitchen') return <KitchenDashboard />;
  if (mode === 'qr') return <TableQrCodeScreen tableCode={tableCode} />;
  if (mode === 'qr-manager') return <TableQrManager />;
  if (mode === 'manage') return <RestaurantManager />;
  if (mode === 'platform-admin') return <PlatformAdminDashboard />;

  if (isRestaurantUnavailable) return (
    <View style={styles.unavailableScreen}>
      <Text style={styles.confirmationEmoji}>🍽️</Text>
      <Text style={styles.confirmationTitle}>Menu temporarily unavailable</Text>
      <Text style={styles.confirmationText}>This restaurant’s ordering access is paused. Please check with the restaurant team.</Text>
    </View>
  );

  return (
    <View style={styles.app}>
      <StatusBar style="light" />
      {isViewingOrder && activeOrderId ? (
        <View style={styles.confirmationContent}>
          <Text style={styles.confirmationEmoji}>🎉</Text>
          <Text style={styles.confirmationTitle}>{customerOrderStatus === 'ready' ? 'Your food is ready!' : 'Order received!'}</Text>
          <Text style={styles.confirmationText}>{customerOrderStatus === 'preparing' ? 'The kitchen is preparing your food now.' : customerOrderStatus === 'ready' ? `The kitchen has finished your order. It will be brought to Table ${tableNumber} shortly.` : `The kitchen has been notified. We’ll bring your food to Table ${tableNumber} soon.`}</Text>
          <View style={styles.orderNumberCard}>
            <Text style={styles.orderNumberLabel}>ORDER NUMBER</Text>
            <Text style={styles.orderNumber}>#{activeOrderId.slice(0, 8).toUpperCase()}</Text>
          </View>
          <View style={styles.statusPill}><Text style={styles.statusPillText}>{customerOrderStatus === 'pending' ? 'Kitchen notified' : customerOrderStatus.replace('_', ' ')}</Text></View>
          {subscriptionTier !== 'normal' && estimatedMinutes ? <Text style={styles.estimate}>Estimated preparation: about {estimatedMinutes} minutes</Text> : null}
          <Pressable style={styles.newOrderButton} onPress={() => { setIsViewingOrder(false); setIsReviewingOrder(false); }}>
            <Text style={styles.newOrderButtonText}>Back to menu</Text>
          </Pressable>
        </View>
      ) : isReviewingOrder ? (
        <ScrollView contentContainerStyle={styles.orderContent}>
          <View style={styles.orderHeader}>
            <Pressable onPress={() => setIsReviewingOrder(false)}>
              <Text style={styles.backButton}>‹ Menu</Text>
            </Pressable>
            <Text style={styles.orderTitle}>Your order</Text>
            <Text style={styles.orderSubtitle}>{restaurantName} · Table {tableNumber}</Text>
          </View>

          <View style={styles.orderBody}>
            {cart.length === 0 ? (
              <View style={styles.emptyCart}>
                <Text style={styles.emptyCartEmoji}>🍽️</Text>
                <Text style={styles.emptyCartTitle}>Your order is empty</Text>
                <Text style={styles.emptyCartText}>Choose something from the menu to get started.</Text>
              </View>
            ) : (
              cart.map((item) => (
                <View key={item.id} style={styles.orderItem}>
                  <View style={styles.orderItemInfo}>
                    <Text style={styles.orderItemName}>{item.name}</Text>
                    <Text style={styles.orderItemPrice}>Rs. {item.price} each</Text>
                  </View>
                  <View style={styles.quantityControls}>
                    <Pressable style={styles.quantityButton} onPress={() => decreaseQuantity(item.id)}>
                      <Text style={styles.quantityButtonText}>−</Text>
                    </Pressable>
                    <Text style={styles.quantity}>{item.quantity}</Text>
                    <Pressable style={styles.quantityButton} onPress={() => addToCart(item)}>
                      <Text style={styles.quantityButtonText}>+</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.orderItemTotal}>Rs. {item.price * item.quantity}</Text>
                </View>
              ))
            )}

            <View style={styles.billCard}>
              <View style={styles.billRow}><Text style={styles.billLabel}>Subtotal</Text><Text style={styles.billValue}>Rs. {orderTotal}</Text></View>
              <View style={styles.billRow}><Text style={styles.billLabel}>Taxes</Text><Text style={styles.billValue}>Calculated at checkout</Text></View>
              <View style={styles.billDivider} />
              <View style={styles.billRow}><Text style={styles.billTotalLabel}>Estimated total</Text><Text style={styles.billTotal}>Rs. {orderTotal}</Text></View>
            </View>
            <Text style={styles.noteLabel}>Kitchen note (optional)</Text>
            <TextInput
              maxLength={300}
              multiline
              onChangeText={setOrderNote}
              placeholder="Example: less spicy, no onions"
              placeholderTextColor="#8A918D"
              style={styles.noteInput}
              value={orderNote}
            />
            <Text style={styles.noteLabel}>Payment method</Text>
            <View style={styles.paymentMethods}>
              {acceptsPayAtCounter ? <Pressable onPress={() => setPaymentMethod('counter')} style={[styles.paymentOption, paymentMethod === 'counter' && styles.selectedPaymentOption]}><Text style={[styles.paymentOptionText, paymentMethod === 'counter' && styles.selectedPaymentOptionText]}>Pay at counter</Text></Pressable> : null}
              {acceptsRazorpay ? <Pressable onPress={() => setPaymentMethod('razorpay')} style={[styles.paymentOption, paymentMethod === 'razorpay' && styles.selectedPaymentOption]}><Text style={[styles.paymentOptionText, paymentMethod === 'razorpay' && styles.selectedPaymentOptionText]}>UPI / Razorpay</Text></Pressable> : null}
            </View>
            {paymentMethod === 'razorpay' ? <Text style={styles.paymentHint}>Secure Razorpay checkout opens after the restaurant adds its Razorpay account keys.</Text> : null}
            {orderError ? <Text style={styles.orderError}>{orderError}</Text> : null}

            <Pressable
              disabled={cart.length === 0 || isSubmittingOrder}
              style={[styles.placeOrderButton, (cart.length === 0 || isSubmittingOrder) && styles.disabledButton]}
              onPress={placeOrder}
            >
              <Text style={styles.placeOrderButtonText}>{isSubmittingOrder ? 'Sending order…' : paymentMethod === 'razorpay' ? 'Continue to payment' : 'Place order'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.tableLabel}>TABLE {tableNumber}</Text>
          <Text style={styles.restaurantName}>{restaurantName}</Text>
          <Text style={styles.welcome}>Good evening. What are you in the mood for?</Text>
        </View>

        <View style={styles.menuSection}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.eyebrow}>TODAY'S MENU</Text>
              <Text style={styles.heading}>Made for your table</Text>
            </View>
            <View style={styles.aiPill}><Text style={styles.aiPillText}>AI picks</Text></View>
          </View>

          <AiWaiter menu={menu} onAddToCart={addToCart} />

          {menu.map((item) => (
            <Pressable key={item.id} style={styles.menuCard} onPress={() => addToCart(item)}>
              <View style={styles.dishImage}><Text style={styles.dishEmoji}>{item.category === 'Starters' ? '🔥' : '🍛'}</Text></View>
              <View style={styles.itemDetails}>
                <Text style={styles.category}>{item.category}</Text>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.description}>{item.description}</Text>
                <Text style={styles.price}>Rs. {item.price}</Text>
              </View>
              <View style={styles.addButton}><Text style={styles.addButtonText}>+</Text></View>
            </Pressable>
          ))}
        </View>
        </ScrollView>
      )}

      {!isViewingOrder ? <Pressable style={styles.cartButton} onPress={() => activeOrderId ? setIsViewingOrder(true) : !isReviewingOrder && setIsReviewingOrder(true)}>
        <View>
          <Text style={styles.cartText}>{activeOrderId ? 'View active order' : isReviewingOrder ? 'Payment comes next' : 'View order'}</Text>
          <Text style={styles.cartCount}>{activeOrderId ? 'Track your kitchen status' : itemCount === 0 ? 'Add something delicious' : `${itemCount} item${itemCount === 1 ? '' : 's'}`}</Text>
        </View>
        <Text style={styles.cartTotal}>{activeOrderId ? 'Open' : `Rs. ${orderTotal}`}</Text>
      </Pressable> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#FFF9F3' },
  unavailableScreen: { alignItems: 'center', backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 28 },
  content: { paddingBottom: 100 },
  orderContent: { paddingBottom: 112 },
  orderHeader: { backgroundColor: '#183C35', paddingHorizontal: 24, paddingTop: 66, paddingBottom: 32 },
  backButton: { color: '#D8AF58', fontSize: 16, fontWeight: '700' },
  orderTitle: { color: '#FFFFFF', fontSize: 31, fontWeight: '800', marginTop: 22 },
  orderSubtitle: { color: '#D6E3DE', fontSize: 14, marginTop: 6 },
  orderBody: { padding: 20 },
  confirmationContent: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 28 },
  confirmationEmoji: { fontSize: 52 },
  confirmationTitle: { color: '#1D2723', fontSize: 28, fontWeight: '800', marginTop: 17 },
  confirmationText: { color: '#706861', fontSize: 15, lineHeight: 22, marginTop: 8, textAlign: 'center' },
  orderNumberCard: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, marginTop: 25, paddingHorizontal: 28, paddingVertical: 18 },
  orderNumberLabel: { color: '#8A7566', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  orderNumber: { color: '#183C35', fontSize: 21, fontWeight: '800', marginTop: 6 },
  statusPill: { backgroundColor: '#E7F0E9', borderRadius: 15, marginTop: 17, paddingHorizontal: 14, paddingVertical: 7 },
  statusPillText: { color: '#276051', fontSize: 13, fontWeight: '800', textTransform: 'capitalize' },
  estimate: { color: '#706861', fontSize: 13, marginTop: 10 },
  newOrderButton: { backgroundColor: '#183C35', borderRadius: 14, marginTop: 26, paddingHorizontal: 25, paddingVertical: 14 },
  newOrderButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  emptyCart: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, padding: 36 },
  emptyCartEmoji: { fontSize: 42 },
  emptyCartTitle: { color: '#1D2723', fontSize: 19, fontWeight: '800', marginTop: 12 },
  emptyCartText: { color: '#706861', fontSize: 14, lineHeight: 20, marginTop: 5, textAlign: 'center' },
  orderItem: { alignItems: 'center', backgroundColor: '#FFFFFF', borderBottomColor: '#F0E6DC', borderBottomWidth: 1, flexDirection: 'row', paddingVertical: 17 },
  orderItemInfo: { flex: 1 },
  orderItemName: { color: '#1D2723', fontSize: 16, fontWeight: '800' },
  orderItemPrice: { color: '#706861', fontSize: 12, marginTop: 4 },
  quantityControls: { alignItems: 'center', flexDirection: 'row', marginRight: 12 },
  quantityButton: { alignItems: 'center', backgroundColor: '#E7F0E9', borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  quantityButtonText: { color: '#183C35', fontSize: 19, fontWeight: '700', lineHeight: 22 },
  quantity: { color: '#1D2723', fontSize: 15, fontWeight: '800', textAlign: 'center', width: 30 },
  orderItemTotal: { color: '#183C35', fontSize: 14, fontWeight: '800', width: 64 },
  billCard: { backgroundColor: '#FFFFFF', borderRadius: 18, marginTop: 22, padding: 18 },
  billRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginVertical: 5 },
  billLabel: { color: '#706861', fontSize: 14 },
  billValue: { color: '#353A37', fontSize: 14, fontWeight: '700' },
  billDivider: { backgroundColor: '#F0E6DC', height: 1, marginVertical: 12 },
  billTotalLabel: { color: '#1D2723', fontSize: 16, fontWeight: '800' },
  billTotal: { color: '#C86532', fontSize: 18, fontWeight: '800' },
  noteLabel: { color: '#353A37', fontSize: 14, fontWeight: '800', marginLeft: 3, marginTop: 20 },
  noteInput: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 13, borderWidth: 1, color: '#1D2723', fontSize: 14, lineHeight: 20, marginTop: 8, minHeight: 74, padding: 13, textAlignVertical: 'top' },
  paymentMethods: { flexDirection: 'row', gap: 9, marginTop: 8 },
  paymentOption: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 12, borderWidth: 1, flex: 1, padding: 12 },
  selectedPaymentOption: { backgroundColor: '#E7F0E9', borderColor: '#276051' },
  paymentOptionText: { color: '#706861', fontSize: 13, fontWeight: '800', textAlign: 'center' },
  selectedPaymentOptionText: { color: '#183C35' },
  paymentHint: { color: '#8A7566', fontSize: 12, lineHeight: 17, marginTop: 8 },
  orderError: { color: '#B42318', fontSize: 14, fontWeight: '700', marginTop: 15, textAlign: 'center' },
  placeOrderButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 14, marginTop: 18, paddingVertical: 17 },
  placeOrderButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  disabledButton: { backgroundColor: '#9AA8A3' },
  hero: { backgroundColor: '#183C35', paddingTop: 72, paddingHorizontal: 24, paddingBottom: 38 },
  tableLabel: { color: '#D8AF58', fontSize: 12, fontWeight: '700', letterSpacing: 1.6 },
  restaurantName: { color: '#FFFFFF', fontSize: 34, fontWeight: '800', marginTop: 10 },
  welcome: { color: '#D6E3DE', fontSize: 16, lineHeight: 23, marginTop: 8, maxWidth: 280 },
  menuSection: { paddingHorizontal: 20, paddingTop: 28 },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  eyebrow: { color: '#8A7566', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  heading: { color: '#1D2723', fontSize: 23, fontWeight: '800', marginTop: 3 },
  aiPill: { backgroundColor: '#E7F0E9', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  aiPillText: { color: '#276051', fontSize: 12, fontWeight: '700' },
  menuCard: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#F0E6DC', borderRadius: 18, borderWidth: 1, flexDirection: 'row', marginBottom: 12, padding: 12 },
  dishImage: { alignItems: 'center', backgroundColor: '#F4E5D2', borderRadius: 13, height: 74, justifyContent: 'center', width: 74 },
  dishEmoji: { fontSize: 31 },
  itemDetails: { flex: 1, paddingHorizontal: 12 },
  category: { color: '#A16B3A', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  itemName: { color: '#1D2723', fontSize: 16, fontWeight: '800', marginTop: 2 },
  description: { color: '#706861', fontSize: 12, lineHeight: 17, marginTop: 3 },
  price: { color: '#183C35', fontSize: 14, fontWeight: '800', marginTop: 6 },
  addButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  addButtonText: { color: '#FFFFFF', fontSize: 22, lineHeight: 27 },
  cartButton: { alignItems: 'center', backgroundColor: '#C86532', borderRadius: 16, bottom: 22, flexDirection: 'row', justifyContent: 'space-between', left: 20, paddingHorizontal: 20, paddingVertical: 17, position: 'absolute', right: 20 },
  cartText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  cartCount: { color: '#FFE9DC', fontSize: 13, fontWeight: '700' },
  cartTotal: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
});
