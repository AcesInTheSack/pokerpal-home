import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { C, SUIT_GLYPH, rankLabel, suitColor } from '../theme';

/** A playing card face, a card back (card = null), or an empty board slot (slot). */
export function Card({ card, w = 40, slot, dim, style }: { card: string | null; w?: number; slot?: boolean; dim?: boolean; style?: ViewStyle }) {
  const h = Math.round(w * 1.4);
  const box = { width: w, height: h, borderRadius: Math.max(4, w * 0.12) };
  if (slot) return <View style={[box, st.slot, style]} />;
  if (!card) {
    return (
      <View style={[box, st.back, style]}>
        <View style={[st.backInner, { borderRadius: Math.max(3, w * 0.09) }]} />
      </View>
    );
  }
  const color = suitColor(card[1]);
  return (
    <View style={[box, st.face, dim && { opacity: 0.45 }, style]} accessibilityLabel={`${rankLabel(card[0])} of ${({ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' } as any)[card[1]]}`}>
      <Text style={{ color, fontSize: w * 0.46, fontWeight: '800', lineHeight: w * 0.52 }}>{rankLabel(card[0])}</Text>
      <Text style={{ color, fontSize: w * 0.5, lineHeight: w * 0.56 }}>{SUIT_GLYPH[card[1]]}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  face: { backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  back: { backgroundColor: '#fff', padding: 2, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  backInner: { flex: 1, backgroundColor: C.red, borderWidth: 2, borderColor: '#f3d2cf' },
  slot: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.28)', borderStyle: 'dashed', backgroundColor: 'rgba(0,0,0,0.12)' },
});
