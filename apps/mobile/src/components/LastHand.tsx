import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GAME_NAMES, type LastHandView } from '@pokerpal/engine';
import { Card } from './Card';
import { Button } from './ui';
import { C, chips } from '../theme';

const STREET_NAMES: Record<string, string> = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' };
const VERB: Record<string, string> = { fold: 'folds', check: 'checks', call: 'calls', bet: 'bets', raise: 'raises to', allin: 'all in' };

/** Post-hand review: the board, the hands that were shown (only those), who won, and every action. */
export function LastHandSheet({ hand, visible, onClose }: { hand: LastHandView | null; visible: boolean; onClose(): void }) {
  if (!hand) return null;
  const name = (id: string) => hand.players.find((p) => p.playerId === id)?.name ?? 'Player';
  // Group actions by street.
  const streets: { street: string; lines: string[]; cards?: string[] }[] = [{ street: 'preflop', lines: [] }];
  for (const e of hand.log) {
    const cur = streets[streets.length - 1];
    if (e.t === 'post') cur.lines.push(`${name(e.playerId)} posts ${e.blind === 'SB' ? 'small' : 'big'} blind ${chips(e.amount)}`);
    else if (e.t === 'action') cur.lines.push(`${name(e.playerId)} ${VERB[e.type] ?? e.type}${e.type === 'raise' || e.type === 'allin' ? ` ${chips(e.to)}` : e.amount ? ` ${chips(e.amount)}` : ''}`);
    else if (e.t === 'discard') cur.lines.push(`${name(e.playerId)} throws a card away`);
    else if (e.t === 'deal' && e.street !== 'hole' && e.street !== 'preflop') streets.push({ street: e.street, lines: [], cards: e.cards });
  }
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']}>
      <Pressable style={st.scrim} onPress={onClose}>
        <Pressable style={st.sheet} onPress={() => {}}>
          <Text style={st.title}>Last hand · #{hand.handNo}</Text>
          <Text style={st.sub}>{GAME_NAMES[hand.gameType]} · blinds {chips(hand.smallBlind)}/{chips(hand.bigBlind)}</Text>
          <View style={st.board}>
            {Array.from({ length: 5 }, (_, i) => (
              <Card key={i} card={hand.board[i] ?? null} slot={!hand.board[i]} label={['Flop', 'Flop', 'Flop', 'Turn', 'River'][i]} w={48} style={{ marginHorizontal: 3 }} />
            ))}
          </View>
          <ScrollView style={{ maxHeight: 420 }}>
            {hand.pots.filter((p) => !p.returned).map((p, i) => (
              <Text key={i} style={st.win}>{i === 0 ? '🏆 ' : 'Side pot: '}{p.winners.map(name).join(' & ')} won {chips(p.amount)}{p.hand ? ` with ${p.hand}` : ''}</Text>
            ))}
            <Text style={st.section}>Players</Text>
            {hand.players.slice().sort((a, b) => b.net - a.net).map((p) => (
              <View key={p.playerId} style={st.player}>
                <View style={{ flex: 1 }}>
                  <Text style={st.pname} numberOfLines={1}>{p.name}</Text>
                  <Text style={st.pmeta}>{p.handName ?? (p.shown ? '' : 'Cards not shown')}</Text>
                </View>
                <View style={{ flexDirection: 'row', marginRight: 8 }}>
                  {(p.shown ?? []).map((c) => <Card key={c} card={c} w={30} style={{ marginLeft: 2 }} />)}
                </View>
                <Text style={[st.net, { color: p.net > 0 ? '#7ee2a8' : p.net < 0 ? '#ff8f87' : C.mute }]}>{p.net > 0 ? '+' : ''}{chips(p.net)}</Text>
              </View>
            ))}
            <Text style={st.section}>Action</Text>
            {streets.filter((s) => s.lines.length || s.cards).map((s, i) => (
              <View key={i} style={{ marginBottom: 8 }}>
                <Text style={st.street}>{STREET_NAMES[s.street] ?? s.street}{s.cards?.length ? `  ${s.cards.map(pretty).join(' ')}` : ''}</Text>
                {s.lines.map((l, j) => <Text key={j} style={st.line}>{l}</Text>)}
              </View>
            ))}
          </ScrollView>
          <Button small title="Close" kind="secondary" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const SUIT: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
const pretty = (c: string) => `${c[0] === 'T' ? '10' : c[0]}${SUIT[c[1]]}`;

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  sheet: { width: 440, maxWidth: '94%', maxHeight: '92%', backgroundColor: C.bg2, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.line },
  title: { color: C.ink, fontSize: 20, fontWeight: '800' },
  sub: { color: C.mute, fontSize: 13, marginBottom: 10 },
  board: { flexDirection: 'row', justifyContent: 'center', marginBottom: 10 },
  win: { color: C.gold, fontWeight: '800', fontSize: 15, marginBottom: 4 },
  section: { color: C.mute, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 12, marginBottom: 6 },
  player: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  pname: { color: C.ink, fontWeight: '700', fontSize: 15 },
  pmeta: { color: C.mute, fontSize: 12 },
  net: { fontWeight: '800', fontSize: 15, minWidth: 56, textAlign: 'right' },
  street: { color: C.gold, fontWeight: '800', marginBottom: 2 },
  line: { color: C.ink, fontSize: 14, lineHeight: 20 },
});
