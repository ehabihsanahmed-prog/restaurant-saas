import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import QRCode from 'qrcode';
import { signInStaffWithPassword } from '../lib/kitchen';
import { supabase } from '../lib/supabase';
import { getRestaurantTables, type RestaurantTable } from '../lib/tables';
import { getDemoSignedInRole } from '../lib/demo';
import { getTableMenuUrl } from '../lib/tableLinks';

export function TableQrManager() {
  const [isStaff, setIsStaff] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadTables = async () => {
    setIsLoading(true);
    setTables(await getRestaurantTables());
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

  useEffect(() => { if (isStaff) loadTables(); }, [isStaff]);

  useEffect(() => {
    if (!selectedTable) return;
    const menuLink = getTableMenuUrl(selectedTable.public_code);
    QRCode.toDataURL(menuLink, { color: { dark: '#183C35', light: '#FFF9F3' }, errorCorrectionLevel: 'M', margin: 2, width: 560 })
      .then(setQrImage)
      .catch(() => setQrImage(null));
  }, [selectedTable]);

  const signIn = async () => {
    if (!email.trim() || !password) return;
    setMessage('Signing in…');
    const error = await signInStaffWithPassword(email.trim(), password);
    setMessage(error);
    if (!error && !supabase) setIsStaff(true);
  };

  if (!isStaff) {
    return (
      <View style={styles.loginScreen}>
        <Text style={styles.kicker}>RESTAURANT TOOLS</Text>
        <Text style={styles.title}>Table QR manager</Text>
        <Text style={styles.loginText}>Sign in with your restaurant staff email and password to create distinct QR codes for each table.</Text>
        <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="staff@restaurant.com" placeholderTextColor="#8A918D" style={styles.input} value={email} />
        <TextInput autoComplete="current-password" onChangeText={setPassword} placeholder="Password" placeholderTextColor="#8A918D" secureTextEntry style={styles.input} value={password} />
        <Pressable style={styles.primaryButton} onPress={signIn}><Text style={styles.primaryButtonText}>Sign in to manage QR codes</Text></Pressable>
        <Text style={styles.helpText}>Your owner account is created during restaurant onboarding. Normal staff sign-in does not rely on email links.</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.kicker}>RESTAURANT TOOLS</Text>
      <Text style={styles.title}>Table QR manager</Text>
      <Text style={styles.subtitle}>Choose a table. Each QR is different and opens the menu for that exact table.</Text>
      {isLoading ? <ActivityIndicator color="#C86532" size="large" style={styles.loader} /> : null}
      {!isLoading && tables.length === 0 ? <Text style={styles.empty}>No active tables found for this staff account.</Text> : null}
      <View style={styles.tableGrid}>
        {tables.map((table) => (
          <Pressable key={table.id} onPress={() => setSelectedTable(table)} style={[styles.tableButton, selectedTable?.id === table.id && styles.selectedTableButton]}>
            <Text style={[styles.tableButtonLabel, selectedTable?.id === table.id && styles.selectedTableButtonLabel]}>TABLE</Text>
            <Text style={[styles.tableNumber, selectedTable?.id === table.id && styles.selectedTableButtonLabel]}>{table.table_number}</Text>
          </Pressable>
        ))}
      </View>
      {selectedTable ? (
        <View style={styles.qrPanel}>
          <Text style={styles.qrTitle}>QR for Table {selectedTable.table_number}</Text>
          <View style={styles.qrCard}>{qrImage ? <Image source={{ uri: qrImage }} style={styles.qrImage} /> : <ActivityIndicator color="#C86532" size="large" />}</View>
          <Text style={styles.qrTip}>Screenshot or print this QR. It is unique to Table {selectedTable.table_number}.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#FFF9F3', flexGrow: 1, padding: 23, paddingTop: 62 },
  loginScreen: { backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 26 },
  kicker: { color: '#A16B3A', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: '#183C35', fontSize: 29, fontWeight: '800', marginTop: 7 },
  subtitle: { color: '#706861', fontSize: 15, lineHeight: 22, marginTop: 8 },
  loginText: { color: '#706861', fontSize: 15, lineHeight: 22, marginTop: 10 },
  input: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 13, borderWidth: 1, color: '#1D2723', fontSize: 16, marginTop: 25, paddingHorizontal: 14, paddingVertical: 15 },
  primaryButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 13, marginTop: 12, paddingVertical: 15 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  message: { color: '#706861', fontSize: 14, lineHeight: 20, marginTop: 16, textAlign: 'center' },
  helpText: { color: '#8A7566', fontSize: 12, lineHeight: 18, marginTop: 14, textAlign: 'center' },
  loader: { marginTop: 32 },
  empty: { color: '#706861', fontSize: 15, marginTop: 32, textAlign: 'center' },
  tableGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 24 },
  tableButton: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#F0E6DC', borderRadius: 14, borderWidth: 1, paddingVertical: 14, width: '30%' },
  selectedTableButton: { backgroundColor: '#183C35', borderColor: '#183C35' },
  tableButtonLabel: { color: '#8A7566', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  tableNumber: { color: '#183C35', fontSize: 22, fontWeight: '800', marginTop: 3 },
  selectedTableButtonLabel: { color: '#FFFFFF' },
  qrPanel: { alignItems: 'center', backgroundColor: '#E7F0E9', borderRadius: 19, marginTop: 25, padding: 20 },
  qrTitle: { color: '#183C35', fontSize: 18, fontWeight: '800' },
  qrCard: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, justifyContent: 'center', marginTop: 14, minHeight: 220, padding: 12, width: 220 },
  qrImage: { height: 196, width: 196 },
  qrTip: { color: '#45645B', fontSize: 13, lineHeight: 19, marginTop: 14, textAlign: 'center' },
});
