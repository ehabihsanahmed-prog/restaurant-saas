import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import QRCode from 'qrcode';
import { getPublicTableContext } from '../lib/restaurant';
import { getTableMenuUrl } from '../lib/tableLinks';

type Props = { tableCode: string };

export function TableQrCodeScreen({ tableCode }: Props) {
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState('Restaurant');
  const [tableNumber, setTableNumber] = useState('');
  const menuLink = getTableMenuUrl(tableCode);

  useEffect(() => {
    QRCode.toDataURL(menuLink, {
      color: { dark: '#183C35', light: '#FFF9F3' },
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 560,
    }).then(setQrImage).catch(() => setQrImage(null));

    getPublicTableContext(tableCode).then((context) => {
      if (context) {
        setRestaurantName(context.restaurantName);
        setTableNumber(context.tableNumber);
      }
    });
  }, [menuLink, tableCode]);

  return (
    <View style={styles.screen}>
      <Text style={styles.kicker}>TABLE QR CODE</Text>
      <Text style={styles.restaurantName}>{restaurantName}</Text>
      <Text style={styles.tableLabel}>Table {tableNumber || '—'}</Text>
      <View style={styles.qrCard}>
        {qrImage ? <Image source={{ uri: qrImage }} style={styles.qrImage} /> : <ActivityIndicator color="#C86532" size="large" />}
      </View>
      <Text style={styles.instruction}>Place this code on the table. A customer scans it with their phone camera to open the menu for this exact table.</Text>
      <View style={styles.linkCard}>
        <Text style={styles.linkLabel}>QR DESTINATION</Text>
        <Text selectable style={styles.link}>{menuLink}</Text>
      </View>
      <Text style={styles.tip}>For this demo, take a screenshot or print this page. When we publish the web app, this QR will use a normal HTTPS link that opens on every phone.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { alignItems: 'center', backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 28 },
  kicker: { color: '#A16B3A', fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  restaurantName: { color: '#183C35', fontSize: 29, fontWeight: '800', marginTop: 8, textAlign: 'center' },
  tableLabel: { color: '#706861', fontSize: 16, marginTop: 4 },
  qrCard: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 20, justifyContent: 'center', marginTop: 24, minHeight: 260, padding: 14, width: 260 },
  qrImage: { height: 232, width: 232 },
  instruction: { color: '#353A37', fontSize: 15, lineHeight: 22, marginTop: 22, textAlign: 'center' },
  linkCard: { backgroundColor: '#E7F0E9', borderRadius: 13, marginTop: 20, padding: 14, width: '100%' },
  linkLabel: { color: '#276051', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  link: { color: '#183C35', fontSize: 12, marginTop: 5 },
  tip: { color: '#8A7566', fontSize: 12, lineHeight: 18, marginTop: 16, textAlign: 'center' },
});
