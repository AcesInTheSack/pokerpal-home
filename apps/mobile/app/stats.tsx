import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PlayerStatsSummary } from '@pokerpal/engine';
import { api } from '../src/api';
import { H2, Loading, P } from '../src/components/ui';
import { C, chips } from '../src/theme';

export default function Stats() {
  const [s, setS] = useState<PlayerStatsSummary | null>(null);
  const [lb, setLb] = useState<{ userId: string; name: string; net: number; games: number }[]>([]);
  const [tb, setTb] = useState<{ userId: string; name: string; games: number; wins: number; top3: number; avgPlace: number }[]>([]);
  const [board, setBoard] = useState<'points' | 'tournament'>('points');
  useEffect(() => {
    api('/stats/me').then(setS).catch(() => {});
    api('/leaderboard').then(setLb).catch(() => {});
    api('/leaderboard?mode=tournament').then(setTb).catch(() => {});
  }, []);
  if (!s) return <Loading />;
  const rows: [string, string, string][] = [
    ['Hands played', chips(s.hands), `across ${s.games} game${s.games === 1 ? '' : 's'}`],
    ['Voluntarily in pot (VPIP)', `${s.vpip}%`, 'how often you play a hand'],
    ['Pre-flop raise (PFR)', `${s.pfr}%`, 'how often you raise first-in or re-raise'],
    ['Fold %', `${s.fold}%`, 'hands you folded'],
    ['Saw the flop', `${s.sawFlop}%`, ''],
    ['Went to showdown', `${s.showdown}%`, ''],
    ['Won at showdown', `${s.showdownWon}%`, 'of the showdowns you reached'],
    ['Hands won', chips(s.won), ''],
    ['Points net', `${s.netPoints >= 0 ? '+' : ''}${chips(s.netPoints)}`, 'finished Points games'],
  ];
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      {rows.map(([k, v, hint]) => (
        <View key={k} style={st.row}>
          <View style={{ flex: 1 }}><Text style={st.k}>{k}</Text>{!!hint && <Text style={st.hint}>{hint}</Text>}</View>
          <Text style={st.v}>{v}</Text>
        </View>
      ))}
      <H2>Leaderboards (people you've played)</H2>
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 6 }}>
        {(['points', 'tournament'] as const).map((b) => (
          <Pressable key={b} onPress={() => setBoard(b)} style={[st.tab, board === b && st.tabOn]}>
            <Text style={[st.tabText, board === b && { color: C.bg }]}>{b === 'points' ? 'Points games' : 'Tournaments'}</Text>
          </Pressable>
        ))}
      </View>
      {board === 'points' && (
        <>
          <P mute>Chips won and lost across finished Points games. Deleting a Points game keeps its results here.</P>
          {lb.length === 0 && <P mute>Finish a Points game to start this board.</P>}
          {lb.map((r, i) => (
            <View key={r.userId} style={st.row}>
              <Text style={[st.k, { flex: 1 }]}>{i + 1}. {r.name} <Text style={st.hint}>· {r.games} game{r.games === 1 ? '' : 's'}</Text></Text>
              <Text style={[st.v, { color: r.net >= 0 ? '#7be3a3' : '#ff8f87' }]}>{r.net >= 0 ? '+' : ''}{chips(r.net)}</Text>
            </View>
          ))}
        </>
      )}
      {board === 'tournament' && (
        <>
          <P mute>Wins, top-three finishes and average place. Deleting a tournament removes its results.</P>
          {tb.length === 0 && <P mute>Finish a tournament to start this board.</P>}
          {tb.map((r, i) => (
            <View key={r.userId} style={st.row}>
              <View style={{ flex: 1 }}>
                <Text style={st.k}>{i + 1}. {r.name}</Text>
                <Text style={st.hint}>{r.games} played · {r.top3} top 3 · avg place {r.avgPlace}</Text>
              </View>
              <Text style={st.v}>{r.wins} win{r.wins === 1 ? '' : 's'}</Text>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

export const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  k: { color: C.ink, fontSize: 16, fontWeight: '600' },
  hint: { color: C.mute, fontSize: 12, marginTop: 2 },
  v: { color: C.gold, fontSize: 18, fontWeight: '800' },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center' },
  tabOn: { backgroundColor: C.gold, borderColor: C.gold },
  tabText: { color: C.ink, fontWeight: '800' },
});
