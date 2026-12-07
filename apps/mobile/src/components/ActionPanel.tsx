import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Action, HandView, LegalActions } from '@pokerpal/engine';
import { C, chips } from '../theme';

/** Fold / check / call / bet / raise / all-in, with quick sizes and a fine adjuster for no-limit. */
export function ActionPanel({ hand, legal, onAct }: { hand: HandView; legal: LegalActions; onAct(a: Action): void }) {
  const aggressive = legal.canBet || legal.canRaise;
  const [to, setTo] = useState(legal.minTo);
  useEffect(() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); }, []);
  useEffect(() => setTo(legal.minTo), [legal.minTo, legal.maxTo]);

  const me = hand.players.find((p) => p.playerId === legal.playerId)!;
  const potAfterCall = hand.totalPot + legal.callAmount;
  const clamp = (v: number) => Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(v)));
  const currentBet = Math.max(...hand.players.map((p) => p.committed));
  // Pot-sized raise: call, then raise the size of the pot after calling.
  const sized = (f: number) => clamp(currentBet + potAfterCall * f);
  const step = hand.bigBlind;
  const act = (a: Action) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); onAct(a); };
  const allIn = to >= legal.maxTo;

  return (
    <View style={st.wrap}>
      {aggressive && !legal.isLimit && (
        <>
          <View style={st.row}>
            {([['Min', legal.minTo], ['½', sized(0.5)], ['¾', sized(0.75)], ['Pot', sized(1)], ['Max', legal.maxTo]] as const).map(([label, v]) => (
              <Pressable key={label} onPress={() => setTo(v)} style={[st.preset, to === v && st.presetOn]}>
                <Text style={[st.presetText, to === v && { color: C.bg }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={st.row}>
            <Pressable onPress={() => setTo(clamp(to - step))} style={st.adj}><Text style={st.adjText}>−</Text></Pressable>
            <Text style={st.amount}>{chips(to)}</Text>
            <Pressable onPress={() => setTo(clamp(to + step))} style={st.adj}><Text style={st.adjText}>+</Text></Pressable>
          </View>
        </>
      )}
      <View style={st.buttons}>
      {!legal.canCheck && <Btn label="Fold" color="#5b6b62" onPress={() => act({ type: 'fold' })} />}
      {legal.canCheck
        ? <Btn label="Check" color="#2f7d55" onPress={() => act({ type: 'check' })} />
        : <Btn label={legal.callAmount >= me.stack ? `All in ${chips(legal.callAmount)}` : `Call ${chips(legal.callAmount)}`} color="#2f7d55" onPress={() => act({ type: 'call' })} />}
      {aggressive && (
        <Btn
          label={allIn ? `All in ${chips(legal.maxTo)}` : `${legal.canBet ? 'Bet' : 'Raise to'} ${chips(legal.isLimit ? legal.minTo : to)}`}
          color={C.red}
          onPress={() => act(allIn ? { type: 'allin' } : { type: legal.canBet ? 'bet' : 'raise', to: legal.isLimit ? legal.minTo : to })}
        />
      )}
      </View>
    </View>
  );
}

const Btn = ({ label, color, onPress }: { label: string; color: string; onPress(): void }) => (
  <Pressable onPress={onPress} style={({ pressed }) => [st.btn, { backgroundColor: color }, pressed && { opacity: 0.7 }]}>
    <Text style={st.btnText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
  </Pressable>
);

const st = StyleSheet.create({
  wrap: { backgroundColor: 'rgba(5,25,16,0.88)', borderRadius: 16, padding: 8, borderWidth: 1, borderColor: C.line },
  buttons: { flexDirection: 'row', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, marginVertical: 3 },
  preset: { flex: 1, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignItems: 'center' },
  presetOn: { backgroundColor: C.gold, borderColor: C.gold },
  presetText: { color: C.ink, fontWeight: '700', fontSize: 12 },
  adj: { width: 52, height: 34, borderRadius: 8, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center' },
  adjText: { color: C.ink, fontSize: 20, fontWeight: '800' },
  amount: { color: C.ink, fontWeight: '800', fontSize: 17, flex: 1, textAlign: 'center' },
  btn: { flex: 1, paddingVertical: 13, paddingHorizontal: 8, borderRadius: 12, alignItems: 'center', marginTop: 6 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
