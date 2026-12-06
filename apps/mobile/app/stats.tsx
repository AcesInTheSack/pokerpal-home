import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PlayerStatsSummary } from '@pokerpal/engine';
import { api } from '../src/api';
import { H2, Loading, P } from '../src/components/ui';
import { C, chips } from '../src/theme';

export default function Stats() {
  const [s, setS] = useState<PlayerStatsSummary | null>(null);
  const [lb, setLb] = useState<{ userId: string; name: string; net: number; games: number }[]>([]);
  useEffect(() => {
    api('/stats/me').then(setS).catch(() => {});
    api('/leaderboard').then(setLb).catch(() => {});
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
      <H2>Leaderboard (people you've played)</H2>
      {lb.length === 0 && <P mute>Finish a Points game to start the leaderboard.</P>}
      {lb.map((r, i) => (
        <View key={r.userId} style={st.row}>
          <Text style={st.k}>{i + 1}. {r.name}</Text>
          <Text style={[st.v, { color: r.net >= 0 ? '#7be3a3' : '#ff8f87' }]}>{r.net >= 0 ? '+' : ''}{chips(r.net)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

export const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  k: { color: C.ink, fontSize: 16, fontWeight: '600' },
  hint: { color: C.mute, fontSize: 12, marginTop: 2 },
  v: { color: C.gold, fontSize: 18, fontWeight: '800' },
});
