import { StyleSheet, Text, View } from 'react-native';
import { blindSchedule } from '@pokerpal/engine';
import { C, chips } from '../theme';

/** "0:45" style elapsed time at which a level starts. */
const at = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

/** One-line summary: "Blinds go up every 15 min: 5/10, 10/20, 15/30 …" */
export function blindSummary(smallBlind: number, bigBlind: number, levelMinutes: number, count = 6): string {
  const levels = blindSchedule(smallBlind, bigBlind, count).map((l) => `${chips(l.smallBlind)}/${chips(l.bigBlind)}`);
  return `Blinds go up every ${levelMinutes} min: ${levels.join(', ')} …`;
}

/** The tournament blind structure as a table: level, blinds, and when each level starts. */
export function BlindSchedule({ smallBlind, bigBlind, levelMinutes, currentLevel, levels = 15 }: {
  smallBlind: number; bigBlind: number; levelMinutes: number; currentLevel?: number; levels?: number;
}) {
  const schedule = blindSchedule(smallBlind, bigBlind, Math.max(levels, (currentLevel ?? 0) + 3));
  return (
    <View>
      <View style={[st.row, st.head]}>
        <Text style={[st.cell, st.h]}>Level</Text>
        <Text style={[st.cell, st.h, st.wide]}>Blinds</Text>
        <Text style={[st.cell, st.h, st.right]}>Starts at</Text>
      </View>
      {schedule.map((l) => {
        const now = l.level === currentLevel;
        const past = currentLevel !== undefined && l.level < currentLevel;
        return (
          <View key={l.level} style={[st.row, now && st.now]}>
            <Text style={[st.cell, past && st.past, now && st.nowText]}>{l.level}</Text>
            <Text style={[st.cell, st.wide, past && st.past, now && st.nowText]}>{chips(l.smallBlind)} / {chips(l.bigBlind)}</Text>
            <Text style={[st.cell, st.right, past && st.past, now && st.nowText]}>{now ? 'Now' : at((l.level - 1) * levelMinutes)}</Text>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8 },
  head: { borderBottomWidth: 1, borderBottomColor: C.line, borderRadius: 0, marginBottom: 2 },
  cell: { color: C.ink, fontSize: 15, flex: 1, fontVariant: ['tabular-nums'] },
  wide: { flex: 2 },
  right: { textAlign: 'right' },
  h: { color: C.mute, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  past: { color: C.mute },
  now: { backgroundColor: 'rgba(240,190,50,0.18)' },
  nowText: { color: C.gold, fontWeight: '800' },
});
