import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { askAiWaiter, type AiWaiterResult } from '../lib/aiWaiter';
import { isSupabaseConfigured } from '../lib/supabase';
import type { MenuItem } from '../types/restaurant';
import type { RestaurantTheme } from '../lib/themes';

type Props = {
  menu: MenuItem[];
  onAddToCart: (item: MenuItem) => void;
  theme: RestaurantTheme;
};

const quickPrompts = ['Spicy under ₹350', 'Something mild', 'A drink'];

export function AiWaiter({ menu, onAddToCart, theme }: Props) {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<AiWaiterResult | null>(null);
  const [isAsking, setIsAsking] = useState(false);

  const ask = async (text = question) => {
    const nextQuestion = text.trim();
    if (!nextQuestion || isAsking) return;
    setQuestion(nextQuestion);
    setIsAsking(true);
    try {
      setReply(await askAiWaiter(nextQuestion, menu));
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}>
      <View style={styles.headingRow}>
        <View style={[styles.sparkle, { backgroundColor: theme.accent }]}><Text style={[styles.sparkleText, { color: theme.accentText }]}>✦</Text></View>
        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: theme.text }]}>Ask the AI waiter</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>Tell me your mood, budget, or what you’d like to avoid.</Text>
        </View>
      </View>

      <View style={styles.promptRow}>
        {quickPrompts.map((prompt) => (
          <Pressable key={prompt} onPress={() => ask(prompt)} style={[styles.promptChip, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.promptText, { color: theme.accent }]}>{prompt}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel="Ask the AI waiter for a menu recommendation"
          onChangeText={setQuestion}
          onSubmitEditing={() => ask()}
          placeholder="e.g. Something filling under ₹400"
          placeholderTextColor="#8A918D"
          returnKeyType="send"
          style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
          value={question}
        />
        <Pressable accessibilityLabel="Send question" onPress={() => void ask()} style={[styles.sendButton, { backgroundColor: theme.accent }]}>
          <Text style={[styles.sendText, { color: theme.accentText }]}>{isAsking ? 'Thinking…' : 'Ask'}</Text>
        </Pressable>
      </View>

      {reply ? (
        <View style={[styles.reply, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
          <Text style={[styles.replyText, { color: theme.muted }]}>{reply.message}</Text>
          {reply.recommendations.map((item) => (
              <View key={item.id} style={[styles.recommendation, { borderTopColor: theme.border }]}>
              <View style={styles.itemCopy}>
                <Text style={[styles.itemName, { color: theme.text }]}>{item.name}</Text>
                <Text numberOfLines={2} style={[styles.itemDescription, { color: theme.muted }]}>{item.description || item.category}</Text>
              </View>
              <Text style={[styles.price, { color: theme.accent }]}>₹{item.price}</Text>
              <Pressable accessibilityLabel={`Add ${item.name} to order`} onPress={() => onAddToCart(item)} style={[styles.addButton, { backgroundColor: theme.accent }]}>
                <Text style={[styles.addText, { color: theme.accentText }]}>＋</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <Text style={[styles.localNote, { color: theme.muted }]}>{reply?.source === 'ai' ? 'AI answer · based on this restaurant menu' : isSupabaseConfigured ? 'Free AI waiter · grounded in this restaurant menu' : 'Offline demo suggestions · connect the free AI service for open-ended answers'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#F1F6EE', borderColor: '#DCE8D8', borderRadius: 18, borderWidth: 1, marginBottom: 17, padding: 15 },
  headingRow: { alignItems: 'center', flexDirection: 'row' },
  sparkle: { alignItems: 'center', backgroundColor: '#D8AF58', borderRadius: 12, height: 35, justifyContent: 'center', width: 35 },
  sparkleText: { color: '#183C35', fontSize: 18, fontWeight: '800' },
  headingCopy: { flex: 1, marginLeft: 10 },
  title: { color: '#183C35', fontSize: 15, fontWeight: '800' },
  subtitle: { color: '#66746B', fontSize: 11, lineHeight: 16, marginTop: 2 },
  promptRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 },
  promptChip: { backgroundColor: '#FFFFFF', borderColor: '#DCE8D8', borderRadius: 20, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7 },
  promptText: { color: '#35614B', fontSize: 10, fontWeight: '700' },
  inputRow: { alignItems: 'center', flexDirection: 'row', gap: 7, marginTop: 10 },
  input: { backgroundColor: '#FFFFFF', borderColor: '#DCE8D8', borderRadius: 11, borderWidth: 1, color: '#1D2723', flex: 1, fontSize: 12, minHeight: 42, paddingHorizontal: 11 },
  sendButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 10, justifyContent: 'center', minHeight: 42, paddingHorizontal: 13 },
  sendText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  reply: { backgroundColor: '#FFFFFF', borderRadius: 12, marginTop: 11, padding: 11 },
  replyText: { color: '#4D5C52', fontSize: 11, lineHeight: 16 },
  recommendation: { alignItems: 'center', borderTopColor: '#EEF1EC', borderTopWidth: 1, flexDirection: 'row', gap: 8, marginTop: 9, paddingTop: 9 },
  itemCopy: { flex: 1 },
  itemName: { color: '#183C35', fontSize: 12, fontWeight: '800' },
  itemDescription: { color: '#758079', fontSize: 10, marginTop: 2 },
  price: { color: '#183C35', fontSize: 11, fontWeight: '800' },
  addButton: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 10, height: 28, justifyContent: 'center', width: 28 },
  addText: { color: '#FFFFFF', fontSize: 18, lineHeight: 20 },
  localNote: { color: '#7A877D', fontSize: 9, marginTop: 10, textAlign: 'center' },
});
