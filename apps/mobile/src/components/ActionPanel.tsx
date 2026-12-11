import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Action, HandView, LegalActions } from '@pokerpal/engine';
import { C, chips } from '../theme';
import { usePrefs } from '../prefs';

/**
 * Fold / check / call / bet / raise / all-in, with quick sizes and a fine adjuster for no-limit.
 * Limit games show just Fold, Check or Call, and Bet or Raise (no All-in button).
 * When your turn starts the row slides up and every button pulses together, the same way, so the
 * animation never hints at a move (still when Reduce Motion is on). One light buzz, if switched on.
 */
export function ActionPanel({ hand, legal, onAct, onFold }: { hand: HandView; legal: LegalActions; onAct(a: Action): void; onFold?(): void }) {
  const aggressive = legal.canBet || legal.canRaise;
  const [to, setTo] = useState(legal.minTo);
  const prefs = usePrefs();
  const slide = useRef(new Animated.Value(0)).current;
  const beat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (prefs.buzz) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!live) return;
      if (reduce) { slide.setValue(1); return; }
      const pulse = Animated.sequence([
        Animated.timing(beat, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]);
      Animated.sequence([
        Animated.timing(slide, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }),
        pulse, Animated.delay(120), pulse,
      ]).start();
    }).catch(() => slide.setValue(1));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setTo(legal.minTo), [legal.minTo, legal.maxTo]);

  const me = hand.players.find((p) => p.playerId === legal.playerId)!;
  const potAfterCall = hand.totalPot + legal.callAmount;
  const clamp = (v: number) => Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(v)));
  const currentBet = Math.max(...hand.players.map((p) => p.committed));
  // Pot-sized raise: call, then raise the size of the pot after calling.
  const sized = (f: number) => clamp(currentBet + potAfterCall * f);
  const step = hand.bigBlind;
  const clampRef = useRef(clamp); clampRef.current = clamp;
  const nudge = (d: number) => setTo((v) => clampRef.current(v + d));
  const act = (a: Action) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); onAct(a); };
  const limit = legal.isLimit;
  const allIn = !limit && to >= legal.maxTo;
  const shortCall = legal.callAmount >= me.stack;
  const lift = slide.interpolate({ inputRange: [0, 1], outputRange: [40, 0] });
  const scale = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  const glow = beat.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  return (
    <Animated.View style={[st.wrap, { opacity: slide, transform: [{ translateY: lift }] }]}>
      {aggressive && !legal.isLimit && (
        <>
          <View style={st.row}>
            {([['Min', legal.minTo], ['½', sized(0.5)], ['¾', sized(0.75)], ['Pot', sized(1)], ['Max', legal.maxTo]] as const).map(([label, v]) => (
              <Pressable key={label} onPress={() => setTo(v)} style={[st.preset, to === v && st.presetOn]}>
                <Text style={[st.presetText, to === v && { color: C.bg }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {/* Big steps by the big blind on the outside, single chips on the inside. Hold a button to repeat, faster the longer you hold. */}
          <View style={st.row}>
            <Hold label={`−${chips(step)}`} onStep={() => nudge(-step)} />
            <Hold label="−1" onStep={() => nudge(-1)} />
            <Text style={st.amount}>{chips(to)}</Text>
            <Hold label="+1" onStep={() => nudge(1)} />
            <Hold label={`+${chips(step)}`} onStep={() => nudge(step)} />
          </View>
        </>
      )}
      <View style={st.buttons}>
      {/* No bet to face: Fold / Check / Bet. Facing a bet (the big blind counts): Fold / Call / Raise. */}
      <Btn label="Fold" color="#5b6b62" scale={scale} glow={glow} onPress={() => { onFold?.(); act({ type: 'fold' }); }} />
      {legal.canCheck
        ? <Btn label="Check" color="#2f7d55" scale={scale} glow={glow} onPress={() => act({ type: 'check' })} />
        : <Btn label={`Call ${chips(legal.callAmount)}${shortCall ? ' (all in)' : ''}`} color="#2f7d55" scale={scale} glow={glow} onPress={() => act({ type: 'call' })} />}
      {aggressive && (
        <Btn
          label={`${legal.canBet ? 'Bet' : 'Raise to'} ${chips(limit ? legal.minTo : allIn ? legal.maxTo : to)}${allIn ? ' (all in)' : ''}`}
          color={C.red} scale={scale} glow={glow}
          onPress={() => act(allIn ? { type: 'allin' } : { type: legal.canBet ? 'bet' : 'raise', to: limit ? legal.minTo : to })}
        />
      )}
      </View>
    </Animated.View>
  );
}

/** Steps once on touch, then repeats while held: slow at first, then faster. */
function Hold({ label, onStep }: { label: string; onStep(): void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepRef = useRef(onStep); stepRef.current = onStep;
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const start = () => {
    stop();
    stepRef.current();
    Haptics.selectionAsync().catch(() => {});
    let n = 0;
    const tick = () => { stepRef.current(); n++; timer.current = setTimeout(tick, n < 8 ? 110 : n < 30 ? 55 : 25); };
    timer.current = setTimeout(tick, 380);
  };
  useEffect(() => stop, []);
  return (
    <Pressable onPressIn={start} onPressOut={stop} style={({ pressed }) => [st.adj, pressed && { opacity: 0.6 }]} accessibilityRole="adjustable" accessibilityLabel={label}>
      <Text style={st.adjText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
    </Pressable>
  );
}

const Btn = ({ label, color, onPress, scale, glow }: { label: string; color: string; onPress(): void; scale: Animated.AnimatedInterpolation<number>; glow: Animated.AnimatedInterpolation<number> }) => (
  <Animated.View style={{ flex: 1, transform: [{ scale }] }}>
    <Pressable onPress={onPress} style={({ pressed }) => [st.btn, { backgroundColor: color }, pressed && { opacity: 0.7 }]}>
      <Animated.View pointerEvents="none" style={[st.glow, { opacity: glow }]} />
      <Text style={st.btnText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
    </Pressable>
  </Animated.View>
);

const st = StyleSheet.create({
  wrap: { backgroundColor: 'rgba(5,25,16,0.88)', borderRadius: 16, padding: 8, borderWidth: 1, borderColor: C.line },
  buttons: { flexDirection: 'row', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, marginVertical: 3 },
  preset: { flex: 1, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignItems: 'center' },
  presetOn: { backgroundColor: C.gold, borderColor: C.gold },
  presetText: { color: C.ink, fontWeight: '700', fontSize: 12 },
  adj: { width: 50, height: 36, paddingHorizontal: 4, borderRadius: 8, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center' },
  adjText: { color: C.ink, fontSize: 15, fontWeight: '800' },
  amount: { color: C.ink, fontWeight: '800', fontSize: 17, flex: 1, textAlign: 'center' },
  glow: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 12, borderWidth: 2.5, borderColor: C.gold, backgroundColor: 'rgba(232,185,49,0.18)' },
  btn: { paddingVertical: 13, paddingHorizontal: 8, borderRadius: 12, alignItems: 'center', marginTop: 6 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
