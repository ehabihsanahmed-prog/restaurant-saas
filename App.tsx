import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

type MenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
};

type CartItem = MenuItem & {
  quantity: number;
};

const menuItems: MenuItem[] = [
  { id: 'paneer-tikka', name: 'Tandoori Paneer Tikka', description: 'Char-grilled paneer, peppers, mint chutney', price: 289, category: 'Starters' },
  { id: 'butter-chicken', name: 'Butter Chicken', description: 'Creamy tomato curry with tender chicken', price: 349, category: 'Mains' },
  { id: 'veg-biryani', name: 'Royal Veg Biryani', description: 'Fragrant basmati rice, vegetables, raita', price: 269, category: 'Mains' },
];

export default function App() {
  const [cart, setCart] = useState<CartItem[]>([]);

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

  return (
    <View style={styles.app}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.tableLabel}>TABLE 07</Text>
          <Text style={styles.restaurantName}>Saffron House</Text>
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

          {menuItems.map((item) => (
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

      <Pressable style={styles.cartButton}>
        <View>
          <Text style={styles.cartText}>View order</Text>
          <Text style={styles.cartCount}>{itemCount === 0 ? 'Add something delicious' : `${itemCount} item${itemCount === 1 ? '' : 's'}`}</Text>
        </View>
        <Text style={styles.cartTotal}>Rs. {orderTotal}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#FFF9F3' },
  content: { paddingBottom: 100 },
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
