import { StyleSheet, View } from 'react-native';

/** Casino colors by value, biggest first. */
const DENOMS: { v: number; color: string; edge: string }[] = [
  { v: 25000, color: '#7a4bc4', edge: '#e6d8ff' },
  { v: 5000, color: '#e07a1f', edge: '#ffe2c4' },
  { v: 1000, color: '#e8b931', edge: '#fff4cc' },
  { v: 500, color: '#6a3fa0', edge: '#e2d4f5' },
  { v: 100, color: '#1b1b1b', edge: '#d9d9d9' },
  { v: 25, color: '#1f8a4c', edge: '#d4f2df' },
  { v: 5, color: '#c8312a', edge: '#ffd9d6' },
  { v: 1, color: '#f4f4f0', edge: '#3a6fd1' },
];

/**
 * A picture of someone's chips: up to `columns` stacks of real-looking chips that grow with
 * the amount (the number is shown next to it). Purely visual.
 */
export function ChipStack({ amount, size = 18, columns = 3, maxPerStack = 8 }: { amount: number; size?: number; columns?: number; maxPerStack?: number }) {
  if (amount <= 0) return null;
  let left = amount;
  const stacks: { color: string; edge: string; count: number }[] = [];
  for (const d of DENOMS) {
    const n = Math.floor(left / d.v);
    if (n > 0) { stacks.push({ color: d.color, edge: d.edge, count: n }); left -= n * d.v; }
  }
  const shown = stacks.slice(0, columns);
  const chipH = Math.max(3, size * 0.22);
  const tallest = Math.min(maxPerStack, Math.max(...shown.map((s) => s.count)));
  const height = size * 0.55 + (tallest - 1) * chipH;
  return (
    <View style={[st.row, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shown.map((s, i) => {
        const n = Math.min(maxPerStack, s.count);
        return (
          <View key={i} style={{ width: size, height, marginLeft: i ? -size * 0.15 : 0 }}>
            {Array.from({ length: n }, (_, k) => (
              <View key={k} style={[st.chip, {
                width: size, height: size * 0.55, borderRadius: size / 2, bottom: k * chipH,
                backgroundColor: s.color, borderColor: s.edge,
              }]}>
                <View style={[st.stripe, { borderColor: s.edge, borderRadius: size / 2 }]} />
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  chip: { position: 'absolute', left: 0, borderWidth: 1.5, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 1, shadowOffset: { width: 0, height: 1 } },
  stripe: { position: 'absolute', left: '22%', right: '22%', top: '25%', bottom: '25%', borderWidth: 1, borderStyle: 'dashed', opacity: 0.8 },
});
