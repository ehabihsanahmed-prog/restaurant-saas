import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

const destinations = [
  { title: 'Customer menu', detail: 'Browse the Saffron House menu, ask the waiter, and place a demo order.', query: 'table=saffron-table-07', mark: '01' },
  { title: 'Kitchen queue', detail: 'View orders and update their preparation status.', query: 'mode=kitchen', mark: '02' },
  { title: 'Restaurant manager', detail: 'Edit menu items and tables, check sales totals, and configure payment options.', query: 'mode=manage', mark: '03' },
  { title: 'Table QR manager', detail: 'Create table QR links for restaurant tables.', query: 'mode=qr-manager', mark: '04' },
  { title: 'Platform controls', detail: 'Change demo restaurant plans and pause access.', query: 'mode=platform-admin', mark: '05' },
];

function getDestination(query: string) {
  if (typeof window === 'undefined') return `/?${query}`;
  return `${window.location.pathname}?${query}`;
}

export function DemoHub() {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>RESTAURANT SAAS · INTERACTIVE DEMO</Text>
        <Text style={styles.title}>Explore the full table-to-kitchen flow.</Text>
        <Text style={styles.copy}>Choose a space below. Demo data is saved in this browser, so you can place an order and then see it in the kitchen.</Text>
      </View>
      <View style={styles.grid}>
        {destinations.map((destination) => (
          <Pressable key={destination.query} onPress={() => { if (typeof window !== 'undefined') window.location.assign(getDestination(destination.query)); }} style={styles.card}>
            <Text style={styles.mark}>{destination.mark}</Text>
            <Text style={styles.cardTitle}>{destination.title}</Text>
            <Text style={styles.cardCopy}>{destination.detail}</Text>
            <Text style={styles.open}>OPEN SPACE ↗</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Demo setup</Text>
        <Text style={styles.noticeCopy}>Staff login: demo@tablemate.local · demo1234</Text>
        <Text style={styles.noticeCopy}>Platform login: admin@tablemate.local · admin1234</Text>
        <Text style={styles.noticeCopy}>AI and online payments need a connected Supabase backend. Checkout also needs a restaurant Razorpay account.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#0E1010', flexGrow: 1, padding: 22, paddingBottom: 42 },
  hero: { backgroundColor: '#171817', borderColor: '#383025', borderRadius: 22, borderWidth: 1, marginBottom: 16, padding: 22 },
  eyebrow: { color: '#E99A4D', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#F6E6D0', fontSize: 30, fontWeight: '800', lineHeight: 36, marginTop: 12, maxWidth: 580 },
  copy: { color: '#B8ACA0', fontSize: 14, lineHeight: 21, marginTop: 10, maxWidth: 620 },
  grid: { gap: 12 },
  card: { backgroundColor: '#171817', borderColor: '#473828', borderRadius: 18, borderWidth: 1, padding: 18 },
  mark: { color: '#E99A4D', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  cardTitle: { color: '#F6E6D0', fontSize: 19, fontWeight: '800', marginTop: 10 },
  cardCopy: { color: '#B8ACA0', fontSize: 13, lineHeight: 19, marginTop: 5 },
  open: { color: '#E99A4D', fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 16 },
  notice: { backgroundColor: '#211D18', borderColor: '#51402B', borderRadius: 16, borderWidth: 1, marginTop: 15, padding: 16 },
  noticeTitle: { color: '#F6E6D0', fontSize: 14, fontWeight: '800', marginBottom: 6 },
  noticeCopy: { color: '#C3B4A3', fontSize: 12, lineHeight: 19 },
});
