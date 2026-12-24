import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getKitchenOrders, signInStaffWithPassword, updateOrderStatus, type KitchenOrder } from '../lib/kitchen';
import { supabase } from '../lib/supabase';
import { getDemoSignedInRole } from '../lib/demo';

const nextStatus: Record<KitchenOrder['status'], KitchenOrder['status'] | null> = {
  pending: 'confirmed',
  confirmed: 'preparing',
  preparing: 'ready',
  ready: 'served',
  served: null,
  cancelled: null,
};

const actionLabel: Record<KitchenOrder['status'], string> = {
  pending: 'Accept order',
  confirmed: 'Start preparing',
  preparing: 'Mark ready',
  ready: 'Mark served',
  served: 'Completed',
  cancelled: 'Cancelled',
};

export function KitchenDashboard() {
  const [isStaff, setIsStaff] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadOrders = async () => {
    setIsLoading(true);
    setOrders(await getKitchenOrders());
    setIsLoading(false);
  };

  useEffect(() => {
    if (!supabase) {
      void getDemoSignedInRole().then((role) => { setIsStaff(role === 'staff'); setIsLoading(false); });
      return;
    }

    supabase.auth.getSession().then(({ data }) => setIsStaff(Boolean(data.session)));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setIsStaff(Boolean(session)));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (isStaff) loadOrders();
  }, [isStaff]);

  useEffect(() => {
    if (!isStaff) return;
    if (!supabase) {
      const timer = setInterval(() => { void loadOrders(); }, 2500);
      return () => clearInterval(timer);
    }

    const client = supabase;

    const channel = client
      .channel('kitchen-order-queue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, loadOrders)
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [isStaff]);

  const signIn = async () => {
    if (!email.trim() || !password) return;
    setMessage('Signing in…');
    const error = await signInStaffWithPassword(email.trim(), password);
    setMessage(error);
    if (!error && !supabase) setIsStaff(true);
  };

  const advanceOrder = async (order: KitchenOrder) => {
    const status = nextStatus[order.status];
    if (!status) return;
    const error = await updateOrderStatus(order.id, status);
    if (error) {
      setMessage(error);
      return;
    }
    await loadOrders();
  };

  if (!isStaff) {
    return (
      <View style={styles.loginScreen}>
        <Text style={styles.kicker}>SAFFRON HOUSE</Text>
        <Text style={styles.loginTitle}>Kitchen sign in</Text>
        <Text style={styles.loginText}>Use your restaurant staff email and password to open the secure kitchen order queue.</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          onChangeText={setEmail}
          placeholder="staff@restaurant.com"
          placeholderTextColor="#8A918D"
          style={styles.input}
          value={email}
        />
        <TextInput
          autoComplete="current-password"
          onChangeText={setPassword}
          placeholder="Password"
          placeholderTextColor="#8A918D"
          secureTextEntry
          style={styles.input}
          value={password}
        />
        <Pressable style={styles.primaryButton} onPress={signIn}>
          <Text style={styles.primaryButtonText}>Sign in to kitchen</Text>
        </Pressable>
        <Pressable onPress={() => { if (typeof window !== 'undefined') void Linking.openURL(`${window.location.origin}${window.location.pathname}?mode=reset-password`); }}><Text style={styles.helpText}>Forgot password? Verify by email</Text></Pressable>
        <Text style={styles.helpText}>Your first owner account is created during restaurant onboarding. Staff sign-ins do not send an email every time.</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.app}>
      <View style={styles.header}>
        <View><Text style={styles.kicker}>LIVE KITCHEN</Text><Text style={styles.title}>Order queue</Text></View>
        <Pressable onPress={loadOrders}><Text style={styles.refresh}>Refresh</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.list}>
        {isLoading ? <ActivityIndicator color="#C86532" size="large" /> : null}
        {!isLoading && orders.length === 0 ? <Text style={styles.empty}>No active orders right now.</Text> : null}
        {orders.map((order) => (
          <View key={order.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View><Text style={styles.table}>TABLE {order.dining_tables?.table_number ?? '—'}</Text><Text style={styles.orderId}>#{order.id.slice(0, 8).toUpperCase()}</Text></View>
              <Text style={styles.status}>{order.status}</Text>
            </View>
            {order.order_items.map((item) => <Text key={`${order.id}-${item.item_name}`} style={styles.item}>{item.quantity}× {item.item_name}</Text>)}
            {order.customer_note ? <View style={styles.note}><Text style={styles.noteTitle}>CUSTOMER NOTE</Text><Text style={styles.noteText}>{order.customer_note}</Text></View> : null}
            <Pressable style={styles.action} onPress={() => advanceOrder(order)}>
              <Text style={styles.actionText}>{actionLabel[order.status]}</Text>
            </Pressable>
          </View>
        ))}
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { backgroundColor: '#FFF9F3', flex: 1 },
  header: { alignItems: 'center', backgroundColor: '#183C35', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 26, paddingHorizontal: 22, paddingTop: 62 },
  kicker: { color: '#D8AF58', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', marginTop: 4 },
  refresh: { color: '#D8AF58', fontSize: 14, fontWeight: '800' },
  list: { padding: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 17, marginBottom: 13, padding: 17 },
  cardTop: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 13 },
  table: { color: '#183C35', fontSize: 15, fontWeight: '800' },
  orderId: { color: '#8A7566', fontSize: 11, fontWeight: '700', marginTop: 3 },
  status: { backgroundColor: '#E7F0E9', borderRadius: 12, color: '#276051', fontSize: 12, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 5, textTransform: 'uppercase' },
  item: { color: '#353A37', fontSize: 15, lineHeight: 23 },
  note: { backgroundColor: '#FFF3DF', borderRadius: 10, marginTop: 12, padding: 11 },
  noteTitle: { color: '#A16B3A', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  noteText: { color: '#564B42', fontSize: 14, lineHeight: 20, marginTop: 4 },
  action: { alignItems: 'center', backgroundColor: '#C86532', borderRadius: 11, marginTop: 15, paddingVertical: 12 },
  actionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  empty: { color: '#706861', fontSize: 15, paddingTop: 35, textAlign: 'center' },
  loginScreen: { backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 26 },
  loginTitle: { color: '#1D2723', fontSize: 30, fontWeight: '800', marginTop: 8 },
  loginText: { color: '#706861', fontSize: 15, lineHeight: 22, marginTop: 9 },
  input: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 13, borderWidth: 1, color: '#1D2723', fontSize: 16, marginTop: 25, paddingHorizontal: 14, paddingVertical: 15 },
  primaryButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 13, marginTop: 12, paddingVertical: 15 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  message: { color: '#706861', fontSize: 14, lineHeight: 20, marginTop: 16, textAlign: 'center' },
  helpText: { color: '#8A7566', fontSize: 12, lineHeight: 18, marginTop: 14, textAlign: 'center' },
});
