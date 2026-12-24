import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const pages = [
  { title: 'Customer · Table 07', query: 'table=saffron-table-07' },
  { title: 'Kitchen', query: 'mode=kitchen' },
  { title: 'Restaurant manager', query: 'mode=manage' },
  { title: 'Table QR manager', query: 'mode=qr-manager' },
  { title: 'Platform admin', query: 'mode=platform-admin' },
  { title: 'Demo hub', query: 'mode=demo' },
];

function navigate(query: string) {
  if (typeof window !== 'undefined') window.location.assign(`${window.location.pathname}?${query}`);
}

export function DemoPageSwitcher() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Switch demo page" onPress={() => setIsOpen((open) => !open)} style={styles.toggle}>
        <Text style={styles.toggleText}>Switch page {isOpen ? '⌃' : '⌄'}</Text>
      </Pressable>
      {isOpen ? <View style={styles.menu}>
        {pages.map((page) => <Pressable key={page.query} onPress={() => navigate(page.query)} style={styles.choice}><Text style={styles.choiceText}>{page.title}</Text></Pressable>)}
      </View> : null}
    </View>
  );
}

export function DemoPageShell({ children }: { children: ReactNode }) {
  return <View style={styles.shell}><DemoPageSwitcher /><View style={styles.body}>{children}</View></View>;
}

const styles = StyleSheet.create({
  shell: { backgroundColor: '#0E1010', flex: 1 },
  bar: { alignItems: 'flex-end', backgroundColor: '#0E1010', height: 42, justifyContent: 'center', paddingHorizontal: 12, zIndex: 10 },
  body: { flex: 1 },
  toggle: { backgroundColor: '#211D18', borderColor: '#58432D', borderRadius: 18, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 7 },
  toggleText: { color: '#F6E6D0', fontSize: 11, fontWeight: '800' },
  menu: { backgroundColor: '#1A1A18', borderColor: '#58432D', borderRadius: 14, borderWidth: 1, minWidth: 190, padding: 6, position: 'absolute', right: 12, top: 39, zIndex: 20 },
  choice: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10 },
  choiceText: { color: '#F6E6D0', fontSize: 13, fontWeight: '700' },
});
