import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createElement, useEffect, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { createOrder, createRazorpayCheckout, getCustomerOrderStatus, getCustomerSessionBill, getPublicMenu, getPublicTableContext, verifyRazorpayPayment, type CustomerBillItem, type CustomerOrderStatus } from './src/lib/restaurant';
import { KitchenDashboard } from './src/components/KitchenDashboard';
import { TableQrCodeScreen } from './src/components/TableQrCodeScreen';
import { TableQrManager } from './src/components/TableQrManager';
import { RestaurantManager } from './src/components/RestaurantManager';
import { AiWaiter } from './src/components/AiWaiter';
import { PlatformAdminDashboard } from './src/components/PlatformAdminDashboard';
import { DemoHub } from './src/components/DemoHub';
import { DemoPageShell, DemoPageSwitcher } from './src/components/DemoPageSwitcher';
import { PasswordRecovery } from './src/components/PasswordRecovery';
import type { CartItem, MenuItem } from './src/types/restaurant';
import { isSupabaseConfigured } from './src/lib/supabase';
import { getRestaurantTheme, restaurantThemes } from './src/lib/themes';

const FALLBACK_TABLE_CODE = 'saffron-table-07';
const FALLBACK_RESTAURANT_NAME = 'Saffron House';
const FALLBACK_TABLE_NUMBER = '07';
const customerSessionKey = (tableCode: string) => `restaurant-saas/session-id/${tableCode}`;
const activeOrderKey = (tableCode: string) => `restaurant-saas/active-order-id/${tableCode}`;
const THEME_KEY = 'restaurant-saas/customer-theme';

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayOptions = {
  key: string; amount: number; currency: string; name: string; description: string; order_id: string;
  theme: { color: string };
  handler: (response: RazorpayResponse) => void;
  modal: { ondismiss: () => void };
};
declare global { interface Window { Razorpay?: new (options: RazorpayOptions) => { open: () => void }; } }

async function loadRazorpayCheckout() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') throw new Error('Razorpay checkout is available in the web app only.');
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const existing = document.getElementById('razorpay-checkout-script') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Razorpay checkout could not load.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = 'razorpay-checkout-script';
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Razorpay checkout could not load.'));
    document.head.appendChild(script);
  });
  if (!window.Razorpay) throw new Error('Razorpay checkout is not available.');
}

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
  const [mediaPreviewItem, setMediaPreviewItem] = useState<MenuItem | null>(null);
  const [orderNote, setOrderNote] = useState('');
  const [restaurantName, setRestaurantName] = useState(FALLBACK_RESTAURANT_NAME);
  const [tableNumber, setTableNumber] = useState(FALLBACK_TABLE_NUMBER);
  const [acceptsRazorpay, setAcceptsRazorpay] = useState(false);
  const [acceptsPayAtCounter, setAcceptsPayAtCounter] = useState(true);
  const [subscriptionTier, setSubscriptionTier] = useState<'normal' | 'pro' | 'premium'>('normal');
  const [paymentMethod, setPaymentMethod] = useState<'counter' | 'razorpay'>('counter');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [pendingPaymentOrderId, setPendingPaymentOrderId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [paymentCompleteMessage, setPaymentCompleteMessage] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [isViewingOrder, setIsViewingOrder] = useState(false);
  const [customerOrderStatus, setCustomerOrderStatus] = useState<CustomerOrderStatus>('pending');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number | null>(20);
  const [sessionBill, setSessionBill] = useState<CustomerBillItem[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isRestaurantUnavailable, setIsRestaurantUnavailable] = useState(false);
  const [themeId, setThemeId] = useState('ember');
  const theme = getRestaurantTheme(themeId);
  const linkedUrl = Linking.useLinkingURL();
  const tableCode = getTableCodeFromUrl(linkedUrl);
  const mode = Linking.parse(linkedUrl ?? '').queryParams?.mode;

  if (mode === 'reset-password') return <PasswordRecovery />;

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY).then((savedTheme) => {
      if (savedTheme) setThemeId(getRestaurantTheme(savedTheme).id);
    });
  }, []);

  const cycleTheme = () => {
    const currentIndex = restaurantThemes.findIndex((candidate) => candidate.id === theme.id);
    const nextTheme = restaurantThemes[(currentIndex + 1) % restaurantThemes.length];
    setThemeId(nextTheme.id);
    void AsyncStorage.setItem(THEME_KEY, nextTheme.id);
  };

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
      const savedSessionId = await AsyncStorage.getItem(customerSessionKey(tableCode));
      const nextSessionId = savedSessionId ?? createSessionId();
      setSessionId(nextSessionId);
      if (!savedSessionId) await AsyncStorage.setItem(customerSessionKey(tableCode), nextSessionId);

      const savedOrderId = await AsyncStorage.getItem(activeOrderKey(tableCode));
      if (savedOrderId) {
        setActiveOrderId(savedOrderId);
        setIsViewingOrder(true);
      }
    };

    restoreCustomerSession();
  }, [tableCode]);

  useEffect(() => {
    setCart([]);
    setActiveOrderId(null);
    setIsViewingOrder(false);
    setIsReviewingOrder(false);
    setPendingPaymentOrderId(null);
    setOrderError(null);
    setPaymentCompleteMessage(null);
  }, [tableCode]);

  useEffect(() => {
    if (!activeOrderId || !sessionId) return;

    const refreshOrderStatus = async () => {
      const status = await getCustomerOrderStatus(activeOrderId, sessionId);
      if (status) {
        setCustomerOrderStatus(status.status);
        setEstimatedMinutes(subscriptionTier === 'normal' ? null : status.estimated_minutes);
        if (status.status === 'served' || status.status === 'cancelled') {
          await AsyncStorage.removeItem(activeOrderKey(tableCode));
        }
      }
    };

    refreshOrderStatus();
    const timer = setInterval(refreshOrderStatus, 10_000);
    return () => clearInterval(timer);
  }, [activeOrderId, sessionId, subscriptionTier]);

  useEffect(() => {
    if (!sessionId) return;
    getCustomerSessionBill(tableCode, sessionId).then(setSessionBill);
  }, [tableCode, sessionId, activeOrderId]);
  const sessionBillTotal = sessionBill.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);

  const addToCart = (menuItem: MenuItem) => {
    setPendingPaymentOrderId(null);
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
    setPendingPaymentOrderId(null);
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
    setIsSubmittingOrder(true);
    setOrderError(null);
    setPaymentCompleteMessage(null);
    try {
      let orderId = pendingPaymentOrderId;
      if (!orderId) {
        const result = await createOrder(tableCode, sessionId, cart, orderNote, paymentMethod);
        if (result.error || !result.orderId) {
          setOrderError(result.error ?? 'We could not place the order. Please try again.');
          return;
        }
        orderId = result.orderId;
      }

      if (paymentMethod === 'razorpay') {
        if (!isSupabaseConfigured) {
          setOrderError('Online checkout needs the restaurant backend and Razorpay account. Please choose Pay at counter.');
          return;
        }
        setPendingPaymentOrderId(orderId);
        const checkout = await createRazorpayCheckout(orderId, sessionId, tableCode);
        if (checkout.error || !checkout.details) {
          setOrderError(checkout.error ?? 'Could not start checkout. Please try again.');
          return;
        }
        await loadRazorpayCheckout();
        const details = checkout.details;
        const Razorpay = window.Razorpay;
        if (!Razorpay) throw new Error('Razorpay checkout is not available.');
        const instance = new Razorpay({
          key: details.keyId,
          amount: details.amount,
          currency: details.currency,
          name: restaurantName,
          description: `Table ${tableNumber} order`,
          order_id: details.gatewayOrderId,
          theme: { color: theme.accent },
          handler: async (response) => {
            setIsSubmittingOrder(true);
            const error = await verifyRazorpayPayment({ orderId: details.restaurantOrderId, sessionId, tableCode, gatewayOrderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id, paymentSignature: response.razorpay_signature });
            if (error) {
              setOrderError(error);
              setIsSubmittingOrder(false);
              return;
            }
            setPendingPaymentOrderId(null);
            setActiveOrderId(details.restaurantOrderId);
            setIsViewingOrder(false);
            setIsReviewingOrder(false);
            await AsyncStorage.setItem(activeOrderKey(tableCode), details.restaurantOrderId);
            setCustomerOrderStatus('pending');
            setEstimatedMinutes(null);
            setCart([]);
            setOrderNote('');
            setPaymentCompleteMessage('Payment received and your order has been sent to the kitchen. You can keep browsing or view its status below.');
            setIsSubmittingOrder(false);
          },
          modal: { ondismiss: () => { setOrderError('Checkout closed. Your order is still unpaid; you can retry payment or choose Pay at counter.'); setIsSubmittingOrder(false); } },
        });
        instance.open();
        return;
      }

      setActiveOrderId(orderId);
      setIsViewingOrder(true);
      await AsyncStorage.setItem(activeOrderKey(tableCode), orderId);
      setCustomerOrderStatus('pending');
      setEstimatedMinutes(null);
      setCart([]);
      setOrderNote('');
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : 'We could not place the order. Please try again.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  if (mode === 'kitchen') return <DemoPageShell><KitchenDashboard /></DemoPageShell>;
  if (mode === 'qr') return <DemoPageShell><TableQrCodeScreen tableCode={tableCode} /></DemoPageShell>;
  if (mode === 'qr-manager') return <DemoPageShell><TableQrManager /></DemoPageShell>;
  if (mode === 'manage') return <DemoPageShell><RestaurantManager /></DemoPageShell>;
  if (mode === 'platform-admin') return <DemoPageShell><PlatformAdminDashboard /></DemoPageShell>;
  if (mode === 'demo') return <DemoHub />;

  if (isRestaurantUnavailable) return (
    <View style={[styles.unavailableScreen, { backgroundColor: theme.background }]}>
      <Text style={styles.confirmationEmoji}>🍽️</Text>
      <Text style={styles.confirmationTitle}>Menu temporarily unavailable</Text>
      <Text style={styles.confirmationText}>This restaurant’s ordering access is paused. Please check with the restaurant team.</Text>
    </View>
  );

  return (
    <View style={[styles.app, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <DemoPageSwitcher />
      {isViewingOrder && activeOrderId ? (
        <View style={[styles.confirmationContent, { backgroundColor: theme.background }]}>
          <Text style={styles.confirmationEmoji}>🎉</Text>
          <Text style={[styles.confirmationTitle, { color: theme.text }]}>{customerOrderStatus === 'ready' ? 'Your food is ready!' : 'Order received!'}</Text>
          <Text style={[styles.confirmationText, { color: theme.muted }]}>{customerOrderStatus === 'preparing' ? 'The kitchen is preparing your food now.' : customerOrderStatus === 'ready' ? `The kitchen has finished your order. It will be brought to Table ${tableNumber} shortly.` : `The kitchen has been notified. We’ll bring your food to Table ${tableNumber} soon.`}</Text>
          <View style={[styles.orderNumberCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
            <Text style={[styles.orderNumberLabel, { color: theme.muted }]}>ORDER NUMBER</Text>
            <Text style={[styles.orderNumber, { color: theme.accent }]}>{`#${activeOrderId.slice(0, 8).toUpperCase()}`}</Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: theme.softAccent }]}><Text style={[styles.statusPillText, { color: theme.accent }]}>{customerOrderStatus === 'pending' ? 'Kitchen notified' : customerOrderStatus.replace('_', ' ')}</Text></View>
          {subscriptionTier !== 'normal' && estimatedMinutes ? <Text style={[styles.estimate, { color: theme.muted }]}>Estimated preparation: about {estimatedMinutes} minutes</Text> : null}
          {sessionBill.length ? <View style={[styles.sessionBill, { backgroundColor: theme.surface, borderColor: theme.border }]}><Text style={[styles.sessionBillTitle, { color: theme.text }]}>Running bill · this table visit</Text>{sessionBill.map((item) => <View key={`${item.item_name}-${item.unit_price}`} style={styles.sessionBillRow}><Text style={[styles.sessionBillName, { color: theme.muted }]}>{item.quantity} × {item.item_name}</Text><Text style={[styles.sessionBillAmount, { color: theme.text }]}>Rs. {item.quantity * item.unit_price}</Text></View>)}<View style={[styles.sessionBillRow, styles.sessionBillTotalRow]}><Text style={[styles.sessionBillTitle, { color: theme.text }]}>Unpaid total</Text><Text style={[styles.sessionBillTitle, { color: theme.accent }]}>Rs. {sessionBillTotal}</Text></View><Text style={[styles.estimate, { color: theme.muted }]}>Every order you place before settling the bill is added here.</Text></View> : null}
          <Pressable style={[styles.newOrderButton, { backgroundColor: theme.accent }]} onPress={() => { setIsViewingOrder(false); setIsReviewingOrder(false); setActiveOrderId(null); void AsyncStorage.removeItem(activeOrderKey(tableCode)); }}>
            <Text style={[styles.newOrderButtonText, { color: theme.accentText }]}>Order more items</Text>
          </Pressable>
        </View>
      ) : isReviewingOrder ? (
        <ScrollView contentContainerStyle={styles.orderContent}>
            <View style={[styles.orderHeader, { backgroundColor: theme.surface }]}>
            <Pressable onPress={() => setIsReviewingOrder(false)}>
              <Text style={[styles.backButton, { color: theme.accent }]}>‹ Menu</Text>
            </Pressable>
            <Text style={[styles.orderTitle, { color: theme.text }]}>Your order</Text>
            <Text style={[styles.orderSubtitle, { color: theme.muted }]}>{restaurantName} · Table {tableNumber}</Text>
          </View>

          <View style={styles.orderBody}>
            {cart.length === 0 ? (
              <View style={[styles.emptyCart, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <Text style={styles.emptyCartEmoji}>🍽️</Text>
              <Text style={[styles.emptyCartTitle, { color: theme.text }]}>Your order is empty</Text>
              <Text style={[styles.emptyCartText, { color: theme.muted }]}>Choose something from the menu to get started.</Text>
              </View>
            ) : (
              cart.map((item) => (
                  <View key={item.id} style={[styles.orderItem, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
                  <View style={styles.orderItemInfo}>
                    <Text style={[styles.orderItemName, { color: theme.text }]}>{item.name}</Text>
                    <Text style={[styles.orderItemPrice, { color: theme.muted }]}>Rs. {item.price} each</Text>
                  </View>
                  <View style={styles.quantityControls}>
                    <Pressable style={[styles.quantityButton, { backgroundColor: theme.softAccent }]} onPress={() => decreaseQuantity(item.id)}>
                      <Text style={[styles.quantityButtonText, { color: theme.accent }]}>−</Text>
                    </Pressable>
                    <Text style={[styles.quantity, { color: theme.text }]}>{item.quantity}</Text>
                    <Pressable style={[styles.quantityButton, { backgroundColor: theme.softAccent }]} onPress={() => addToCart(item)}>
                      <Text style={[styles.quantityButtonText, { color: theme.accent }]}>+</Text>
                    </Pressable>
                  </View>
                  <Text style={[styles.orderItemTotal, { color: theme.accent }]}>Rs. {item.price * item.quantity}</Text>
                </View>
              ))
            )}

            <View style={[styles.billCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
              <View style={styles.billRow}><Text style={[styles.billLabel, { color: theme.muted }]}>Subtotal</Text><Text style={[styles.billValue, { color: theme.text }]}>Rs. {orderTotal}</Text></View>
              <View style={styles.billRow}><Text style={[styles.billLabel, { color: theme.muted }]}>Taxes</Text><Text style={[styles.billValue, { color: theme.text }]}>Calculated at checkout</Text></View>
              <View style={styles.billDivider} />
              <View style={styles.billRow}><Text style={[styles.billTotalLabel, { color: theme.text }]}>Estimated total</Text><Text style={[styles.billTotal, { color: theme.accent }]}>Rs. {orderTotal}</Text></View>
            </View>
            <Text style={[styles.noteLabel, { color: theme.text }]}>Kitchen note (optional)</Text>
            <TextInput
              maxLength={300}
              multiline
              onChangeText={(value) => { setOrderNote(value); setPendingPaymentOrderId(null); }}
              placeholder="Example: less spicy, no onions"
              placeholderTextColor="#8A918D"
              style={[styles.noteInput, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
              value={orderNote}
            />
            <Text style={[styles.noteLabel, { color: theme.text }]}>Payment method</Text>
            <View style={styles.paymentMethods}>
              {acceptsPayAtCounter ? <Pressable onPress={() => { setPaymentMethod('counter'); setPendingPaymentOrderId(null); }} style={[styles.paymentOption, { backgroundColor: theme.surface, borderColor: theme.border }, paymentMethod === 'counter' && { backgroundColor: theme.softAccent, borderColor: theme.accent }]}><Text style={[styles.paymentOptionText, { color: theme.muted }, paymentMethod === 'counter' && { color: theme.accent } ]}>Pay at counter</Text></Pressable> : null}
              {acceptsRazorpay ? <Pressable onPress={() => { setPaymentMethod('razorpay'); setPendingPaymentOrderId(null); }} style={[styles.paymentOption, { backgroundColor: theme.surface, borderColor: theme.border }, paymentMethod === 'razorpay' && { backgroundColor: theme.softAccent, borderColor: theme.accent }]}><Text style={[styles.paymentOptionText, { color: theme.muted }, paymentMethod === 'razorpay' && { color: theme.accent }]}>UPI / Razorpay</Text></Pressable> : null}
            </View>
            {paymentMethod === 'razorpay' ? <Text style={styles.paymentHint}>Secure Razorpay checkout opens after the restaurant adds its Razorpay account keys.</Text> : null}
            {orderError ? <Text style={styles.orderError}>{orderError}</Text> : null}

            <Pressable
              disabled={cart.length === 0 || isSubmittingOrder}
              style={[styles.placeOrderButton, { backgroundColor: theme.accent }, (cart.length === 0 || isSubmittingOrder) && styles.disabledButton]}
              onPress={placeOrder}
            >
              <Text style={styles.placeOrderButtonText}>{isSubmittingOrder ? 'Sending order…' : paymentMethod === 'razorpay' ? 'Continue to payment' : 'Place order'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.hero, { backgroundColor: theme.surface, borderBottomColor: theme.border, borderBottomWidth: 1 }]}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[styles.tableLabel, { color: theme.accent }]}>TABLE {tableNumber}</Text>
            <Pressable accessibilityLabel={`Change theme, current theme ${theme.label}`} onPress={cycleTheme} style={{ backgroundColor: theme.softAccent, borderColor: theme.border, borderRadius: 18, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 7 }}>
              <Text style={{ color: theme.text, fontSize: 11, fontWeight: '700' }}>◉ {theme.label} · Theme</Text>
            </Pressable>
          </View>
          <Text style={[styles.restaurantName, { color: theme.text }]}>{restaurantName}</Text>
          <Text style={[styles.welcome, { color: theme.muted }]}>Good evening. What are you in the mood for?</Text>
        </View>
        {paymentCompleteMessage ? <View style={styles.paymentSuccess}><Text style={styles.paymentSuccessText}>{paymentCompleteMessage}</Text></View> : null}

        <View style={styles.menuSection}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={[styles.eyebrow, { color: theme.accent }]}>TODAY'S MENU</Text>
              <Text style={[styles.heading, { color: theme.text }]}>Made for your table</Text>
            </View>
            <View style={[styles.aiPill, { backgroundColor: theme.softAccent }]}><Text style={[styles.aiPillText, { color: theme.accent }]}>AI picks</Text></View>
          </View>

          <AiWaiter menu={menu} onAddToCart={addToCart} theme={theme} />

          {menu.map((item) => (
            <View key={item.id} style={[styles.menuCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Pressable style={styles.menuCardMain} onPress={() => addToCart(item)}>
                {item.mediaUrl && item.mediaType === 'image' ? <Image source={{ uri: item.mediaUrl }} resizeMode="cover" style={styles.dishPhoto} /> : <View style={[styles.dishImage, { backgroundColor: theme.softAccent }]}><Text style={styles.dishEmoji}>{item.category === 'Starters' ? '🔥' : '🍛'}</Text></View>}
                <View style={styles.itemDetails}>
                  <Text style={[styles.category, { color: theme.accent }]}>{item.category}</Text>
                  <Text style={[styles.itemName, { color: theme.text }]}>{item.name}</Text>
                  <Text style={[styles.description, { color: theme.muted }]}>{item.description}</Text>
                  <Text style={[styles.price, { color: theme.accent }]}>Rs. {item.price}</Text>
                </View>
                <View style={[styles.addButton, { backgroundColor: theme.accent }]}><Text style={[styles.addButtonText, { color: theme.accentText }]}>+</Text></View>
              </Pressable>
              {item.mediaUrl ? <Pressable style={[styles.mediaLink, { borderTopColor: theme.border }]} onPress={() => setMediaPreviewItem(item)}><Text style={[styles.mediaLinkText, { color: theme.accent }]}>{item.mediaType === 'video' ? '▶ Watch dish video' : '◉ See dish photo'}</Text></Pressable> : null}
            </View>
          ))}
        </View>
        </ScrollView>
      )}

      {!isViewingOrder ? <Pressable disabled={itemCount === 0 && !activeOrderId} style={[styles.cartButton, { backgroundColor: theme.accent }, itemCount === 0 && !activeOrderId && styles.disabledButton]} onPress={() => itemCount > 0 ? setIsReviewingOrder(true) : activeOrderId ? setIsViewingOrder(true) : undefined}>
        <View>
          <Text style={[styles.cartText, { color: theme.accentText }]}>{itemCount > 0 ? 'Review new items' : activeOrderId ? 'View active order' : 'Browse the menu'}</Text>
          <Text style={[styles.cartCount, { color: theme.accentText }]}>{itemCount > 0 ? `${itemCount} item${itemCount === 1 ? '' : 's'}` : activeOrderId ? 'Track your kitchen status' : 'Add something delicious'}</Text>
        </View>
        <Text style={[styles.cartTotal, { color: theme.accentText }]}>{itemCount > 0 ? `Rs. ${orderTotal}` : activeOrderId ? 'Open' : `Rs. ${orderTotal}`}</Text>
      </Pressable> : null}
      <Modal animationType="fade" onRequestClose={() => setMediaPreviewItem(null)} transparent visible={Boolean(mediaPreviewItem?.mediaUrl)}>
        <View style={styles.mediaBackdrop}>
          <View style={[styles.mediaPanel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.mediaHeader}><Text style={[styles.mediaTitle, { color: theme.text }]}>{mediaPreviewItem?.name}</Text><Pressable onPress={() => setMediaPreviewItem(null)}><Text style={[styles.mediaClose, { color: theme.accent }]}>Close</Text></Pressable></View>
            {mediaPreviewItem?.mediaType === 'video' && mediaPreviewItem.mediaUrl
              ? Platform.OS === 'web' ? createElement('video', { controls: true, playsInline: true, src: mediaPreviewItem.mediaUrl, style: { width: '100%', maxHeight: 420, backgroundColor: '#000' } }) : <Pressable onPress={() => mediaPreviewItem.mediaUrl && void Linking.openURL(mediaPreviewItem.mediaUrl)}><Text style={[styles.mediaLinkText, { color: theme.accent }]}>Open dish video</Text></Pressable>
              : mediaPreviewItem?.mediaUrl ? <Image source={{ uri: mediaPreviewItem.mediaUrl }} resizeMode="contain" style={styles.mediaImage} /> : null}
          </View>
        </View>
      </Modal>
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
  sessionBill: { borderRadius: 16, borderWidth: 1, marginTop: 18, maxWidth: 460, padding: 15, width: '100%' },
  sessionBillTitle: { fontSize: 14, fontWeight: '800' },
  sessionBillRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  sessionBillName: { flex: 1, fontSize: 13 },
  sessionBillAmount: { fontSize: 13, fontWeight: '700' },
  sessionBillTotalRow: { borderTopColor: '#E7DDD2', borderTopWidth: 1, marginTop: 13, paddingTop: 12 },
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
  paymentSuccess: { backgroundColor: '#E7F0E9', borderRadius: 13, marginHorizontal: 20, marginTop: 14, padding: 13 },
  paymentSuccessText: { color: '#276051', fontSize: 13, fontWeight: '700', lineHeight: 19 },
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
  menuCard: { backgroundColor: '#FFFFFF', borderColor: '#F0E6DC', borderRadius: 18, borderWidth: 1, marginBottom: 12, overflow: 'hidden', padding: 12 },
  menuCardMain: { alignItems: 'center', flexDirection: 'row' },
  dishImage: { alignItems: 'center', backgroundColor: '#F4E5D2', borderRadius: 13, height: 74, justifyContent: 'center', width: 74 },
  dishPhoto: { backgroundColor: '#EEE8DF', borderRadius: 13, height: 74, width: 74 },
  mediaLink: { borderTopWidth: 1, marginTop: 11, paddingTop: 10 },
  mediaLinkText: { fontSize: 12, fontWeight: '800' },
  mediaBackdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.76)', flex: 1, justifyContent: 'center', padding: 20 },
  mediaPanel: { borderRadius: 18, borderWidth: 1, maxWidth: 680, padding: 14, width: '100%' },
  mediaHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  mediaTitle: { fontSize: 18, fontWeight: '800', flex: 1 },
  mediaClose: { fontSize: 13, fontWeight: '800', padding: 7 },
  mediaImage: { height: 420, maxWidth: '100%', width: '100%' },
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
