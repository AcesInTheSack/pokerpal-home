/**
 * Small pieces of the table screen:
 *   - the Practice hint (you alone with bots only; the server never sends one otherwise),
 *   - "Did you know" after you fold (your own cards against random hands, nothing else),
 *   - Show / Muck when your hand is beaten at showdown,
 *   - My stats (This game / Lifetime), and the cheer sound.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { foldFact, type Card as CardT, type Hint, type PlayerStatsSummary } from '@pokerpal/engine';
import { DealerBadge } from './Dealer';
import { Button } from './ui';
import { api } from '../api';
import { C, chips } from '../theme';

export function HintCard({ hint }: { hint: Hint }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable onPress={() => setOpen(!open)} style={st.card} accessibilityRole="button" accessibilityLabel={`Practice hint: ${hint.label}. ${hint.reason}`}>
      <DealerBadge size={34} />
      <View style={{ flex: 1 }}>
        <Text style={st.cardTitle}>Practice hint: <Text style={{ color: C.gold }}>{hint.label}</Text></Text>
        <Text style={st.cardBody} numberOfLines={open ? undefined : 2}>{hint.reason}</Text>
      </View>
    </Pressable>
  );
}

/** What you knew at the moment you folded. */
export interface FoldSnapshot { handNo: number; hole: CardT[]; board: CardT[]; opponents: number; call: number; pot: number }

export function DidYouKnow({ snap, onClose }: { snap: FoldSnapshot; onClose(): void }) {
  const text = useMemo(() => foldFact(snap.hole, snap.board, snap.opponents, snap.call, snap.pot, 2500), [snap]);
  return (
    <Pressable onPress={onClose} style={st.card} accessibilityRole="button" accessibilityLabel={`Did you know? ${text}`}>
      <DealerBadge size={34} />
      <View style={{ flex: 1 }}>
        <Text style={st.cardTitle}>Did you know?</Text>
        <Text style={st.cardBody}>{text}</Text>
      </View>
      <Text style={st.close}>✕</Text>
    </Pressable>
  );
}

export function ShowMuck({ onShow, onMuck }: { onShow(): void; onMuck(): void }) {
  return (
    <View style={st.showRow}>
      <Text style={st.showText}>Your hand is beaten.</Text>
      <Button small title="Show" kind="secondary" onPress={onShow} />
      <Button small title="Muck" kind="ghost" onPress={onMuck} />
    </View>
  );
}

/** Plays the cheer when you win a hand, if the cheer is switched on. */
export function useCheer(enabled: boolean, won: boolean, key: string) {
  const player = useRef<AudioPlayer | null>(null);
  const last = useRef('');
  useEffect(() => () => { player.current?.remove(); }, []);
  useEffect(() => {
    if (!enabled || !won || last.current === key) return;
    last.current = key;
    try {
      if (!player.current) player.current = createAudioPlayer(require('../../assets/sounds/cheer.wav'));
      player.current.seekTo(0);
      player.current.play();
    } catch { /* no sound is fine */ }
  }, [enabled, won, key]);
}

const BOARD_SOUNDS = {
  flop: require('../../assets/sounds/flop.wav'),
  turn: require('../../assets/sounds/turn.wav'),
  river: require('../../assets/sounds/river.wav'),
};

/**
 * Card sounds as the board comes out: a snap for the flop (with a light tap, if the buzz is on),
 * a beep on the turn and on the river. When several streets come at once (all in), the last one plays.
 */
export function useBoardSounds(handNo: number | undefined, boardLen: number, sounds: boolean, buzz: boolean) {
  const players = useRef<Partial<Record<keyof typeof BOARD_SOUNDS, AudioPlayer>>>({});
  const last = useRef<{ hand?: number; len: number }>({ hand: handNo, len: boardLen });
  useEffect(() => () => { for (const p of Object.values(players.current)) p?.remove(); }, []);
  useEffect(() => {
    const prev = last.current;
    last.current = { hand: handNo, len: boardLen };
    if (prev.hand !== handNo || boardLen <= prev.len) return;
    const street = boardLen >= 5 ? 'river' : boardLen === 4 ? 'turn' : boardLen === 3 ? 'flop' : null;
    if (!street) return;
    if (street === 'flop' && buzz) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (!sounds) return;
    try {
      const p = players.current[street] ?? (players.current[street] = createAudioPlayer(BOARD_SOUNDS[street]));
      p.seekTo(0);
      p.play();
    } catch { /* no sound is fine */ }
  }, [handNo, boardLen, sounds, buzz]);
}

const ROWS: [keyof PlayerStatsSummary, string, string][] = [
  ['hands', 'Hands played', ''],
  ['vpip', 'Play a hand (VPIP)', '%'],
  ['pfr', 'Raise before the flop', '%'],
  ['fold', 'Fold', '%'],
  ['sawFlop', 'See the flop', '%'],
  ['showdown', 'Reach showdown', '%'],
  ['showdownWon', 'Win at showdown', '%'],
  ['won', 'Hands won', ''],
];

export function MyStatsSheet({ code, visible, onClose }: { code: string; visible: boolean; onClose(): void }) {
  const [tab, setTab] = useState<'game' | 'life'>('game');
  const [game, setGame] = useState<PlayerStatsSummary | null>(null);
  const [life, setLife] = useState<PlayerStatsSummary | null>(null);
  useEffect(() => {
    if (!visible) return;
    api<PlayerStatsSummary>(`/games/${code}/stats/me`).then(setGame).catch(() => {});
    api<PlayerStatsSummary>('/stats/me').then(setLife).catch(() => {});
  }, [visible, code]);
  const s = tab === 'game' ? game : life;
  const net = s ? (tab === 'game' ? s.netPoints : s.netPoints) : 0;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']}>
      <Pressable style={st.scrim} onPress={onClose}>
        <Pressable style={st.sheet} onPress={() => {}}>
          <Text style={st.title}>My stats</Text>
          <View style={st.tabs}>
            {(['game', 'life'] as const).map((t) => (
              <Pressable key={t} onPress={() => setTab(t)} style={[st.tab, tab === t && st.tabOn]}>
                <Text style={[st.tabText, tab === t && { color: C.bg }]}>{t === 'game' ? 'This game' : 'Lifetime'}</Text>
              </Pressable>
            ))}
          </View>
          <ScrollView style={{ maxHeight: 380 }}>
            {!s ? <Text style={st.cardBody}>Loading…</Text> : s.hands === 0 ? <Text style={st.cardBody}>No hands yet.</Text> : (
              <>
                {ROWS.map(([k, label, unit]) => (
                  <View key={k} style={st.row}>
                    <Text style={st.k}>{label}</Text>
                    <Text style={st.v}>{unit ? `${s[k]}${unit}` : chips(s[k] as number)}</Text>
                  </View>
                ))}
                <View style={st.row}>
                  <Text style={st.k}>{tab === 'game' ? 'Chips won or lost' : 'Points net (finished games)'}</Text>
                  <Text style={[st.v, { color: net >= 0 ? '#7be3a3' : '#ff8f87' }]}>{net >= 0 ? '+' : ''}{chips(net)}</Text>
                </View>
              </>
            )}
            <Text style={st.fine}>Only you can see your stats.</Text>
          </ScrollView>
          <Button small title="Close" kind="secondary" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(5,25,16,0.95)', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: 'rgba(232,185,49,0.6)', marginBottom: 6 },
  cardTitle: { color: C.ink, fontWeight: '900', fontSize: 14 },
  cardBody: { color: C.ink, fontSize: 13, lineHeight: 18, opacity: 0.92 },
  close: { color: C.mute, fontSize: 16, paddingHorizontal: 4 },
  showRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  showText: { color: C.ink, fontWeight: '700', flex: 1 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  sheet: { width: 420, maxWidth: '94%', backgroundColor: C.bg2, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.line },
  title: { color: C.ink, fontSize: 20, fontWeight: '800', marginBottom: 8 },
  tabs: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center' },
  tabOn: { backgroundColor: C.gold, borderColor: C.gold },
  tabText: { color: C.ink, fontWeight: '800' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  k: { color: C.ink, fontSize: 15 },
  v: { color: C.ink, fontSize: 15, fontWeight: '800' },
  fine: { color: C.mute, fontSize: 12, marginTop: 10, marginBottom: 8 },
});
