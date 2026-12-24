import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { signInStaffWithPassword } from '../lib/kitchen';
import { getPlatformRestaurants, updatePlatformSubscription, type PlatformRestaurant, type SubscriptionStatus, type SubscriptionTier } from '../lib/platform';
import { supabase } from '../lib/supabase';
import { getDemoSignedInRole, signOutDemo } from '../lib/demo';

const tiers: SubscriptionTier[] = ['normal', 'pro', 'premium'];
const statuses: SubscriptionStatus[] = ['active', 'past_due', 'paused', 'cancelled'];

export function PlatformAdminDashboard() {
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [restaurants, setRestaurants] = useState<PlatformRestaurant[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { tier: SubscriptionTier; status: SubscriptionStatus; expiresAt: string }>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const refresh = async () => {
    setIsLoading(true);
    const result = await getPlatformRestaurants();
    setRestaurants(result.rows);
    if (result.error) setMessage(result.error);
    else setMessage(null);
    setDrafts(Object.fromEntries(result.rows.map((restaurant) => [restaurant.id, {
      tier: restaurant.subscription_tier,
      status: restaurant.subscription_status,
      expiresAt: restaurant.subscription_expires_at?.slice(0, 10) ?? '',
    }])));
    setIsLoading(false);
  };

  useEffect(() => {
    if (!supabase) {
      void getDemoSignedInRole().then((role) => setSignedIn(role === 'platform-admin'));
      return;
    }
    supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (signedIn) void refresh(); }, [signedIn]);

  const signIn = async () => {
    if (!email.trim() || !password) return;
    setMessage('Signing in…');
    const error = await signInStaffWithPassword(email.trim(), password, 'platform-admin');
    if (error) setMessage(error);
  };

  const save = async (restaurant: PlatformRestaurant) => {
    const draft = drafts[restaurant.id];
    if (!draft) return;
    const expiryDate = draft.expiresAt ? new Date(`${draft.expiresAt}T23:59:59`) : null;
    if (expiryDate && Number.isNaN(expiryDate.getTime())) { setMessage('Enter the expiry date as YYYY-MM-DD, or leave it blank.'); return; }
    const expiresAt = expiryDate?.toISOString() ?? null;
    setMessage(`Saving ${restaurant.name}…`);
    const error = await updatePlatformSubscription(restaurant.id, draft.tier, draft.status, expiresAt);
    setMessage(error ?? `${restaurant.name} subscription updated.`);
    if (!error) await refresh();
  };

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
    else await signOutDemo();
    setRestaurants([]);
    setMessage(null);
  };

  if (!signedIn) return (
    <View style={styles.loginScreen}>
      <Text style={styles.kicker}>PLATFORM CONTROL</Text>
      <Text style={styles.title}>Subscription access</Text>
      <Text style={styles.subtitle}>Sign in with the account explicitly provisioned as a platform administrator.</Text>
      <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="admin@example.com" placeholderTextColor="#8A918D" style={styles.input} value={email} />
      <TextInput autoComplete="current-password" onChangeText={setPassword} placeholder="Password" placeholderTextColor="#8A918D" secureTextEntry style={styles.input} value={password} />
      <Pressable style={styles.primaryButton} onPress={signIn}><Text style={styles.primaryButtonText}>Sign in to platform controls</Text></Pressable>
      <Pressable onPress={() => { if (typeof window !== 'undefined') void Linking.openURL(`${window.location.origin}${window.location.pathname}?mode=reset-password`); }}><Text style={styles.message}>Forgot password? Verify by email</Text></Pressable>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={styles.kicker}>PLATFORM CONTROL</Text>
          <Text style={styles.title}>Restaurant access</Text>
          <Text style={styles.subtitle}>Assign plans and manage access across tenant accounts.</Text>
        </View>
        <Pressable onPress={signOut}><Text style={styles.signOut}>Sign out</Text></Pressable>
      </View>
      <View style={styles.notice}><Text style={styles.noticeTitle}>Manual subscription controls</Text><Text style={styles.noticeText}>This dashboard assigns plan and account status. It does not charge restaurants or process subscription payments.</Text></View>
      <View style={styles.integrationCard}><Text style={styles.integrationTitle}>Platform AI connection</Text><Text style={styles.integrationText}>You connect AI once for every restaurant. Restaurant owners only upload menu photos and manage their menu; they do not enter an AI key.</Text><Text style={styles.integrationText}>{supabase ? 'In Supabase Dashboard → Edge Functions → Secrets, set OPENROUTER_API_KEY. Deploy ai-waiter and parse-menu-image once for this project.' : 'This public demo has no Supabase project connected yet, so the key cannot be activated from this screen. Connect a Supabase project, then set OPENROUTER_API_KEY in its Edge Function Secrets.'}</Text><Text style={styles.integrationText}>For this hosted site, GitHub repository Settings → Secrets and variables → Actions → Variables needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Do not put the OpenRouter key or a Supabase service-role key in GitHub or the browser.</Text><Pressable onPress={() => void Linking.openURL('https://openrouter.ai/settings/keys')}><Text style={styles.integrationLink}>Create or manage your free OpenRouter key ↗</Text></Pressable></View>
      {isLoading ? <ActivityIndicator color="#C86532" size="large" style={styles.loader} /> : null}
      {!isLoading && restaurants.length === 0 ? <Text style={styles.empty}>No restaurant accounts were returned. Confirm this account is in platform_admins and the SQL migration is applied.</Text> : null}
      {restaurants.map((restaurant) => {
        const draft = drafts[restaurant.id];
        if (!draft) return null;
        return (
          <View key={restaurant.id} style={styles.card}>
            <Text style={styles.restaurantName}>{restaurant.name}</Text>
            <Text style={styles.created}>Restaurant account · added {new Date(restaurant.created_at).toLocaleDateString()}</Text>
            <Text style={styles.fieldLabel}>PLAN</Text>
            <View style={styles.choiceRow}>{tiers.map((tier) => <Pressable key={tier} onPress={() => setDrafts((current) => ({ ...current, [restaurant.id]: { ...draft, tier } }))} style={[styles.choice, draft.tier === tier && styles.selectedChoice]}><Text style={[styles.choiceText, draft.tier === tier && styles.selectedChoiceText]}>{tier}</Text></Pressable>)}</View>
            <Text style={styles.fieldLabel}>ACCESS STATUS</Text>
            <View style={styles.choiceRow}>{statuses.map((status) => <Pressable key={status} onPress={() => setDrafts((current) => ({ ...current, [restaurant.id]: { ...draft, status } }))} style={[styles.statusChoice, draft.status === status && styles.selectedChoice]}><Text style={[styles.choiceText, draft.status === status && styles.selectedChoiceText]}>{status.replace('_', ' ')}</Text></Pressable>)}</View>
            <Text style={styles.fieldLabel}>OPTIONAL EXPIRY DATE</Text>
            <TextInput onChangeText={(expiresAt) => setDrafts((current) => ({ ...current, [restaurant.id]: { ...draft, expiresAt } }))} placeholder="YYYY-MM-DD" placeholderTextColor="#8A918D" style={styles.input} value={draft.expiresAt} />
            <Pressable onPress={() => void save(restaurant)} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Save restaurant access</Text></Pressable>
          </View>
        );
      })}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#FFF9F3', flexGrow: 1, padding: 22, paddingTop: 62 },
  loginScreen: { backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 26 },
  headerRow: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
  headerCopy: { flex: 1 },
  kicker: { color: '#A16B3A', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: '#183C35', fontSize: 29, fontWeight: '800', marginTop: 7 },
  subtitle: { color: '#706861', fontSize: 14, lineHeight: 21, marginTop: 8 },
  signOut: { color: '#276051', fontSize: 12, fontWeight: '800', paddingTop: 3 },
  notice: { backgroundColor: '#F1F6EE', borderColor: '#DCE8D8', borderRadius: 14, borderWidth: 1, marginTop: 18, padding: 13 },
  noticeTitle: { color: '#183C35', fontSize: 13, fontWeight: '800' },
  noticeText: { color: '#66746B', fontSize: 11, lineHeight: 16, marginTop: 3 },
  integrationCard: { backgroundColor: '#211D18', borderColor: '#51402B', borderRadius: 15, borderWidth: 1, marginTop: 14, padding: 15 },
  integrationTitle: { color: '#F6E6D0', fontSize: 16, fontWeight: '800' },
  integrationText: { color: '#C3B4A3', fontSize: 12, lineHeight: 18, marginTop: 8 },
  integrationLink: { color: '#E99A4D', fontSize: 12, fontWeight: '800', marginTop: 13 },
  card: { backgroundColor: '#FFFFFF', borderColor: '#F0E6DC', borderRadius: 16, borderWidth: 1, marginTop: 14, padding: 15 },
  restaurantName: { color: '#183C35', fontSize: 18, fontWeight: '800' },
  created: { color: '#8A7566', fontSize: 11, marginTop: 3 },
  fieldLabel: { color: '#8A7566', fontSize: 9, fontWeight: '800', letterSpacing: 1, marginTop: 14 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 7 },
  choice: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 9, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  statusChoice: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 9, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  selectedChoice: { backgroundColor: '#183C35', borderColor: '#183C35' },
  choiceText: { color: '#706861', fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  selectedChoiceText: { color: '#FFFFFF' },
  input: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 11, borderWidth: 1, color: '#1D2723', fontSize: 13, marginTop: 6, paddingHorizontal: 12, paddingVertical: 11 },
  primaryButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 11, marginTop: 12, paddingVertical: 12 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  message: { color: '#706861', fontSize: 13, lineHeight: 19, marginTop: 14, textAlign: 'center' },
  loader: { marginTop: 25 },
  empty: { color: '#706861', fontSize: 14, lineHeight: 20, marginTop: 22, textAlign: 'center' },
});
