import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { C, SUIT_GLYPH, rankLabel, suitColor } from '../theme';

const SUIT_NAME: Record<string, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

/**
 * A playing card face, a card back (card = null), or an empty board slot (slot).
 * Faces show the rank with its suit in the corner and a big suit in the middle, so the suit
 * reads at a glance even on small cards. `label` prints under an empty slot (Flop, Turn, River).
 */
export function Card({ card, w = 40, slot, dim, style, label }: {
  card: string | null; w?: number; slot?: boolean; dim?: boolean; style?: ViewStyle; label?: string;
}) {
  const h = Math.round(w * 1.4);
  const box = { width: w, height: h, borderRadius: Math.max(4, w * 0.1) };
  if (slot) {
    return (
      <View style={[box, st.slot, style]}>
        {label ? <Text style={[st.slotText, { fontSize: Math.max(9, w * 0.17) }]}>{label}</Text> : null}
      </View>
    );
  }
  if (!card) {
    return (
      <View style={[box, st.back, style]}>
        <View style={[st.backInner, { borderRadius: Math.max(3, w * 0.08) }]} />
      </View>
    );
  }
  const color = suitColor(card[1]);
  const glyph = SUIT_GLYPH[card[1]];
  const small = w < 34; // tiny cards: rank over suit, nothing else
  return (
    <View style={[box, st.face, dim && { opacity: 0.45 }, style]} accessibilityLabel={`${rankLabel(card[0])} of ${SUIT_NAME[card[1]]}`}>
      {small ? (
        <View style={st.center}>
          <Text style={{ color, fontSize: w * 0.5, fontWeight: '900', lineHeight: w * 0.56 }}>{rankLabel(card[0])}</Text>
          <Text style={{ color, fontSize: w * 0.52, lineHeight: w * 0.58 }}>{glyph}</Text>
        </View>
      ) : (
        <>
          <View style={[st.corner, { left: w * 0.07, top: w * 0.04 }]}>
            <Text style={{ color, fontSize: w * 0.34, fontWeight: '900', lineHeight: w * 0.38 }}>{rankLabel(card[0])}</Text>
            <Text style={{ color, fontSize: w * 0.28, lineHeight: w * 0.32 }}>{glyph}</Text>
          </View>
          <Text style={{ color, fontSize: w * 0.62, lineHeight: w * 0.7, position: 'absolute', right: w * 0.08, bottom: w * 0.06 }}>{glyph}</Text>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  face: { backgroundColor: C.card, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', alignItems: 'center' },
  back: { backgroundColor: '#fff', padding: 2, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  backInner: { flex: 1, backgroundColor: C.red, borderWidth: 2, borderColor: '#f3d2cf' },
  slot: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.3)', borderStyle: 'dashed', backgroundColor: 'rgba(0,0,0,0.18)', alignItems: 'center', justifyContent: 'center' },
  slotText: { color: 'rgba(255,255,255,0.55)', fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
});
