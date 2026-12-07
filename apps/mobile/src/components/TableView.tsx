/**
 * The table, laid out for a phone held upright:
 *   - opponents on top, one clear tile each (picture or initials, name, chips, cards, bet),
 *   - the felt in the middle with the pot and a full-width board: Flop, Turn and River,
 *   - your own seat at the bottom with your cards shown big.
 * Seats run clockwise from your left, so the order matches who acts next.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { RoomView, SeatView } from '@pokerpal/engine';
import { Card, FlipCard } from './Card';
import { ChipStack } from './ChipStack';
import { SeatVideo, useVideo } from '../video';
import { C, chips } from '../theme';

interface Props {
  room: RoomView;
  width: number;
  height: number;
  now: number;
  blocked: string[];
  onSeatPress(seat: number, occupant: SeatView | null): void;
  onDiscard?(card: string): void;
  moveFrom: string | null;
}

const BOARD_LABELS = ['Flop', 'Flop', 'Flop', 'Turn', 'River'];
/** Little badge on a bot's picture so you can tell how it plays. */
const STYLE_TAG = {
  aggressive: { text: 'AGGRO', color: '#b3261e' },
  cautious: { text: 'TIGHT', color: '#2f5f9e' },
  loose: { text: 'LOOSE', color: '#2f7d55' },
} as const;
const GAP = 8;

export function TableView({ room, width: W, height: H, now, blocked, onSeatPress, onDiscard, moveFrom }: Props) {
  const hand = room.hand;
  const max = room.settings.maxSeats;
  const mySeat = room.you.seat;
  const result = hand?.phase === 'complete' ? hand.result : null;

  // Everyone but you, clockwise from your left (or every seat when you are watching).
  const order = Array.from({ length: max }, (_, i) => ((mySeat ?? -1) + 1 + i + max) % max).filter((s) => s !== mySeat);
  const n = order.length;
  const cols = n <= 4 ? Math.max(1, n) : n <= 8 ? 4 : 3;
  const rows = Math.ceil(n / cols);

  // Space: your seat at the bottom, the felt and board in the middle, opponents fill the rest.
  const heroH = mySeat !== null ? Math.max(112, Math.min(160, H * 0.26)) : 0;
  // The board sits inside the rail with room to spare at the rounded ends, so no card is clipped.
  const boardW = Math.min(70, (W - 2 * GAP - 2 * 9 - 2 * 26 - 4 * 8) / 5);
  const sidePots = Math.max(0, (result?.pots.filter((p) => !p.returned).length ?? 1) - 1);
  // Room for the pot, the board and the winner box under it (more lines with side pots).
  const feltH = boardW * 1.4 + 112 + sidePots * 18;
  const maxOppH = Math.max(80, H - heroH - feltH - GAP * 2);
  const tileW = (W - 2 * GAP - (cols - 1) * GAP) / cols;
  const tileH = Math.min(150, (maxOppH - (rows - 1) * GAP) / rows);
  const oppH = rows * tileH + (rows - 1) * GAP;
  // Spare height goes between the sections instead of piling up above the opponents.
  const spare = Math.max(0, H - heroH - feltH - oppH - GAP * 2);
  const padTop = spare * 0.2, padMid = spare * 0.4;

  const winners = new Set(result?.pots.filter((p) => !p.returned).flatMap((p) => p.winners) ?? []);
  // The main pot winner's five cards light up on the board and in their hand.
  const mainWinner = result?.pots.find((p) => !p.returned)?.winners[0];
  const winCards = new Set(result?.showdown && mainWinner ? result.best?.[mainWinner] ?? [] : []);
  const nameOf = (id: string) => room.seats.find((s) => s.userId === id)?.name ?? 'Player';
  const banner = result
    ? null
    : !hand && room.status === 'running'
      ? room.nextHandAt ? `Next hand in ${Math.max(0, Math.ceil((room.nextHandAt - now) / 1000))}…` : room.settings.autoDeal ? 'Waiting for players…' : 'Waiting for the host to deal'
      : null;
  const me = room.seats.find((s) => s.seat === mySeat) ?? null;
  const common = { room, now, blocked, winners, winCards, moveFrom, onSeatPress };

  return (
    <View style={{ width: W, height: H }}>
      {/* Opponents */}
      <View style={[st.grid, { height: oppH, marginTop: padTop, paddingHorizontal: GAP, gap: GAP }]}>
        {Array.from({ length: rows }, (_, r) => (
          <View key={r} style={[st.gridRow, { gap: GAP }]}>
            {order.slice(r * cols, r * cols + cols).map((seat) => (
              <SeatTile key={seat} seat={seat} w={tileW} h={tileH} occ={room.seats.find((s) => s.seat === seat) ?? null} {...common} />
            ))}
          </View>
        ))}
      </View>

      {/* The felt: pot, board (flop, turn, river) and what just happened */}
      <View style={{ height: feltH, marginTop: GAP + padMid, paddingHorizontal: GAP }}>
        <LinearGradient colors={['#6b4524', '#3b2414', '#22140a']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={[st.rail, { borderRadius: feltH / 3 }]}>
          <View style={[st.pinstripe, { borderRadius: feltH / 3 - 6 }]}>
            <LinearGradient colors={['#1d9a62', '#127046', '#0a4a2e']} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} style={[st.felt, { borderRadius: feltH / 3 - 8 }]}>
              <Text style={st.feltLogo} pointerEvents="none">POKERPAL</Text>
              <View style={st.potPill}>
                <Text style={st.potText}>{hand ? `Pot ${chips(hand.phase === 'complete' ? hand.totalPot : hand.pot)}` : room.status === 'lobby' ? 'Waiting to deal' : 'Pot 0'}</Text>
              </View>
              <View style={st.board}>
                {Array.from({ length: 5 }, (_, i) => {
                  const c = hand?.board[i];
                  return <FlipCard key={i} delay={i < 3 ? i * 140 : 0} card={c ?? null} slot={!c} label={BOARD_LABELS[i]} w={boardW} style={{ marginHorizontal: 4 }}
                    highlight={!!c && winCards.has(c)} dim={!!c && winCards.size > 0 && !winCards.has(c)} />;
                })}
              </View>
              {result ? <Winners result={result} nameOf={nameOf} /> : <Text style={st.banner} numberOfLines={2}>{banner ?? ' '}</Text>}
            </LinearGradient>
          </View>
        </LinearGradient>
      </View>

      {/* You */}
      {mySeat !== null && me && (
        <HeroSeat {...common} me={me} h={heroH} w={W} onDiscard={onDiscard} top={GAP + padMid} />
      )}
    </View>
  );
}

/** Who won each pot and with what; shown on the felt until the next deal. */
function Winners({ result, nameOf }: { result: NonNullable<NonNullable<RoomView['hand']>['result']>; nameOf(id: string): string }) {
  const pots = result.pots.filter((p) => !p.returned);
  return (
    <View style={st.winBox}>
      {pots.map((p, i) => (
        <Text key={i} style={i === 0 ? st.winMain : st.winSide} numberOfLines={1} adjustsFontSizeToFit>
          {i === 0 ? '🏆 ' : 'Side pot: '}{p.winners.map(nameOf).join(' & ')} {p.winners.length > 1 ? 'split' : 'wins'} {chips(p.amount)}
        </Text>
      ))}
      <Text style={st.winHand} numberOfLines={1} adjustsFontSizeToFit>
        {result.showdown ? `with ${pots[0]?.hand ?? result.handNames[pots[0]?.winners[0] ?? ''] ?? ''}` : 'Everyone else folded'}
      </Text>
    </View>
  );
}

type Common = {
  room: RoomView; now: number; blocked: string[]; winners: Set<string>; winCards: Set<string>; moveFrom: string | null;
  onSeatPress(seat: number, occupant: SeatView | null): void;
};

function statusOf(occ: SeatView, hp: { folded: boolean; allIn: boolean } | undefined) {
  if (occ.busted) return occ.finishPlace ? `Out · ${ordinal(occ.finishPlace)}` : 'Out';
  if (occ.frozen) return 'Away (frozen)';
  if (occ.sittingOut) return 'Sitting out';
  if (!occ.connected) return 'Reconnecting';
  if (hp?.folded) return 'Folded';
  if (hp?.allIn) return 'All in';
  return null;
}

function TimerBar({ room, now, userId }: { room: RoomView; now: number; userId: string }) {
  const toAct = room.hand?.toAct === userId && room.actionDeadline;
  if (!toAct) return null;
  const frac = Math.max(0, Math.min(1, (room.actionDeadline! - now) / (room.settings.actionSeconds * 1000)));
  return <View style={[st.timer, { width: `${frac * 100}%`, backgroundColor: frac < 0.25 ? C.red : C.gold }]} />;
}

function SeatTile({ seat, w, h, occ, room, now, blocked, winners, winCards, moveFrom, onSeatPress }: Common & { seat: number; w: number; h: number; occ: SeatView | null }) {
  const video = useVideo();
  const hand = room.hand;
  if (!occ) {
    const watching = room.you.seat === null;
    const canSit = watching && room.status !== 'finished' && !(room.settings.mode === 'tournament' && room.status !== 'lobby');
    const canBot = room.you.isHost && room.status !== 'finished' && (room.settings.mode === 'points' || room.status === 'lobby');
    const label = moveFrom ? 'Move here' : canSit ? 'Sit here' : canBot ? '+ Bot' : 'Empty';
    const active = !!moveFrom || canSit || canBot;
    return (
      <Pressable disabled={!active} onPress={() => onSeatPress(seat, null)} style={[st.empty, { width: w, height: h, opacity: active ? 1 : 0.35 }]}>
        <Text style={st.emptyText}>{label}</Text>
      </Pressable>
    );
  }
  const hp = hand?.players.find((p) => p.playerId === occ.userId);
  const toAct = hand?.toAct === occ.userId;
  const speaking = video.speaking.has(occ.userId);
  const status = statusOf(occ, hp);
  const shown = hp?.cards ?? null;
  const avatar = Math.min(h * 0.4, w * 0.5, 52);
  const miniW = shown ? Math.min(30, w * 0.3) : Math.min(18, w * 0.18);
  const handName = hand?.result?.handNames[occ.userId];
  return (
    <Pressable
      onPress={() => onSeatPress(seat, occ)}
      style={[st.tile, {
        width: w, height: h,
        borderColor: toAct ? C.gold : winners.has(occ.userId) ? C.gold : speaking ? '#5fe08f' : moveFrom === occ.userId ? '#7fb8ff' : 'rgba(255,255,255,0.14)',
        borderWidth: toAct || winners.has(occ.userId) || speaking || moveFrom === occ.userId ? 2.5 : 1,
        opacity: hp?.folded || occ.sittingOut || occ.busted ? 0.5 : 1,
      }]}
    >
      <View style={st.tileTop}>
        <View style={[st.avatar, { width: avatar, height: avatar, borderRadius: avatar / 2 }]}>
          {blocked.includes(occ.userId) ? <View style={[st.fill, { backgroundColor: '#222' }]} /> : <SeatVideo still userId={occ.userId} name={occ.name} isMe={false} isBot={occ.isBot} style={st.fill} />}
        </View>
        {hand && hand.buttonSeat === seat && <View style={st.dealer}><Text style={st.dealerText}>D</Text></View>}
        {occ.isBot && occ.botStyle && (
          <View style={[st.styleTag, { backgroundColor: STYLE_TAG[occ.botStyle].color }]}>
            <Text style={st.styleTagText}>{STYLE_TAG[occ.botStyle].text}</Text>
          </View>
        )}
      </View>
      <Text numberOfLines={1} style={st.name}>{occ.userId === room.hostId ? '★ ' : ''}{occ.name}</Text>
      <View style={st.stackRow}>
        {!status && <ChipStack amount={occ.stack} size={Math.min(14, w * 0.14)} maxPerStack={h > 120 ? 5 : 3} />}
        <Text numberOfLines={1} style={[st.stack, status && { color: C.mute }]}>{status ?? chips(occ.stack)}</Text>
      </View>
      <View style={st.tileBottom}>
        {hp && hp.cardCount > 0 && (
          <View style={st.minis}>
            {(shown ?? Array(hp.cardCount).fill(null)).map((c: string | null, i: number) => (
              <FlipCard key={i} delay={i * 120} card={c} w={miniW} style={{ marginRight: shown ? 2 : -miniW * 0.35 }} highlight={!!c && winCards.has(c)} />
            ))}
          </View>
        )}
        {hp && hp.committed > 0 && <Bet amount={hp.committed} />}
      </View>
      {handName ? <Text numberOfLines={1} style={st.handName}>{handName}</Text> : null}
      <TimerBar room={room} now={now} userId={occ.userId} />
    </Pressable>
  );
}

function HeroSeat({ room, now, winners, winCards, me, w, h, top, onSeatPress, onDiscard }: Common & { me: SeatView; w: number; h: number; top: number; onDiscard?(c: string): void }) {
  const hand = room.hand;
  const hp = hand?.players.find((p) => p.playerId === me.userId);
  const nCards = Math.max(2, hp?.cards?.length ?? 2);
  // Cards sit side by side, never covering each other.
  const cardW = Math.min(84, (h - 22) / 1.4, (w * 0.48) / nCards - 6);
  const discarding = !!(hp?.mustDiscard && onDiscard);
  const status = statusOf(me, hp);
  const handName = hand?.result?.handNames[me.userId];
  const toAct = hand?.toAct === me.userId;
  return (
    <View style={[st.hero, { height: h, marginTop: top, borderColor: toAct || winners.has(me.userId) ? C.gold : 'rgba(255,255,255,0.14)', borderWidth: toAct ? 2.5 : 1 }]}>
      <View style={st.heroCards}>
        {hp?.cards?.length ? hp.cards.map((c, i) => (
          <Pressable key={c} disabled={!discarding} onPress={() => onDiscard?.(c)} style={{ marginRight: discarding ? 8 : 6, transform: [{ rotate: `${(i - (hp.cards!.length - 1) / 2) * 3}deg` }] }}>
            <FlipCard flipOnMount delay={i * 160} card={c} w={cardW} dim={hp.folded} highlight={winCards.has(c)} style={discarding ? { borderWidth: 3, borderColor: C.gold } : undefined} />
          </Pressable>
        )) : (
          <Text style={st.heroWait}>{room.status === 'lobby' ? 'Your cards show here' : hand ? 'Sitting this hand out' : 'Next hand soon'}</Text>
        )}
      </View>
      <Pressable style={st.heroInfo} onPress={() => onSeatPress(me.seat, me)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {hand && hand.buttonSeat === me.seat && <View style={[st.dealer, { position: 'relative', top: 0, right: 0 }]}><Text style={st.dealerText}>D</Text></View>}
          <Text numberOfLines={1} style={[st.name, { fontSize: 16, flexShrink: 1 }]}>{me.userId === room.hostId ? '★ ' : ''}{me.name} (you)</Text>
        </View>
        <View style={[st.stackRow, { justifyContent: 'flex-start', marginTop: 2 }]}>
          <ChipStack amount={me.stack} size={20} maxPerStack={7} />
          <Text style={[st.stack, { fontSize: 18 }]}>{chips(me.stack)}</Text>
        </View>
        {status && <Text style={st.heroStatus}>{status}</Text>}
        {hp && hp.committed > 0 && <Bet amount={hp.committed} big />}
        {handName ? <Text style={[st.handName, { position: 'relative', marginTop: 4 }]}>{handName}</Text> : null}
        {discarding && <Text style={st.discardHint}>Tap a card to throw it away</Text>}
        {toAct && !discarding && <Text style={st.yourTurn}>Your turn</Text>}
      </Pressable>
      <TimerBar room={room} now={now} userId={me.userId} />
    </View>
  );
}

const Bet = ({ amount, big }: { amount: number; big?: boolean }) => (
  <View style={[st.bet, big && { marginTop: 6 }]}>
    <View style={st.chip} />
    <Text style={[st.betText, big && { fontSize: 15 }]}>{chips(amount)}</Text>
  </View>
);

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

const st = StyleSheet.create({
  grid: { justifyContent: 'flex-end' },
  gridRow: { flexDirection: 'row', justifyContent: 'center' },
  tile: { borderRadius: 14, backgroundColor: 'rgba(8,40,26,0.92)', alignItems: 'center', paddingTop: 6, paddingHorizontal: 4, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  tileTop: { alignItems: 'center', justifyContent: 'center' },
  avatar: { overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(232,185,49,0.55)', backgroundColor: '#1d4a37' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  name: { color: C.ink, fontWeight: '800', fontSize: 13, marginTop: 3, maxWidth: '100%' },
  stack: { color: C.gold, fontWeight: '800', fontSize: 13 },
  stackRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 5 },
  tileBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 3 },
  minis: { flexDirection: 'row' },
  timer: { position: 'absolute', left: 0, bottom: 0, height: 4 },
  empty: { borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.3)', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.2)' },
  emptyText: { color: C.ink, fontWeight: '700', fontSize: 13 },
  dealer: { position: 'absolute', top: -2, right: -16, width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#999' },
  styleTag: { position: 'absolute', bottom: -6, alignSelf: 'center', borderRadius: 6, paddingHorizontal: 4, paddingVertical: 1, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
  styleTagText: { color: '#fff', fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  dealerText: { fontWeight: '900', fontSize: 11, color: '#111' },
  bet: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  chip: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.red, borderWidth: 2.5, borderColor: '#fff', marginRight: 4 },
  betText: { color: C.ink, fontWeight: '800', fontSize: 12 },
  handName: { position: 'absolute', left: 4, right: 4, top: 4, textAlign: 'center', color: '#fff', fontSize: 11, fontWeight: '800', backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 6, overflow: 'hidden', paddingVertical: 2 },
  rail: { flex: 1, padding: 7, shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  pinstripe: { flex: 1, borderWidth: 1.5, borderColor: 'rgba(232,185,49,0.7)', padding: 2 },
  felt: { flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.35)' },
  feltLogo: { position: 'absolute', bottom: 6, color: 'rgba(255,255,255,0.07)', fontSize: 22, fontWeight: '900', letterSpacing: 8 },
  potPill: { backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 3, marginBottom: 6, borderWidth: 1, borderColor: 'rgba(232,185,49,0.5)' },
  potText: { color: C.gold, fontWeight: '900', fontSize: 14 },
  board: { flexDirection: 'row', justifyContent: 'center' },
  winBox: { alignItems: 'center', marginTop: 8, paddingHorizontal: 12, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 12, paddingVertical: 4, maxWidth: '92%' },
  winMain: { color: C.gold, fontWeight: '900', fontSize: 15 },
  winSide: { color: C.gold, fontWeight: '700', fontSize: 12 },
  winHand: { color: '#fff', fontWeight: '800', fontSize: 14 },
  banner: { color: C.gold, fontWeight: '800', fontSize: 13, textAlign: 'center', marginTop: 6, paddingHorizontal: 16, textShadowColor: '#000', textShadowRadius: 4 },
  hero: { marginHorizontal: GAP, borderRadius: 16, backgroundColor: 'rgba(8,40,26,0.92)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, overflow: 'hidden' },
  heroCards: { flexDirection: 'row', alignItems: 'center', minWidth: '45%' },
  heroWait: { color: C.mute, fontSize: 14, fontStyle: 'italic' },
  heroInfo: { flex: 1, paddingLeft: 12, justifyContent: 'center' },
  heroStatus: { color: C.mute, fontWeight: '700', marginTop: 2 },
  discardHint: { color: C.gold, fontWeight: '800', marginTop: 6, fontSize: 13 },
  yourTurn: { color: C.gold, fontWeight: '900', marginTop: 6, fontSize: 14, letterSpacing: 0.5 },
});
