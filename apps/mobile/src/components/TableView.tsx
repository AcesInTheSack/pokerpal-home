/**
 * The table, laid out for a phone held upright. Each player's video tile is their seat:
 *   - opponents in a row above the felt and a row below it (up to 4 each), clockwise from your left,
 *   - each seat's cards, bet, and dealer / blind markers sit on the felt edge right next to its tile,
 *   - the felt in the middle with the House Dealer, the pot, the board (Flop, Turn, River) and the winner,
 *   - your own seat at the bottom: your camera, your big cards, your chips.
 */
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { RoomView, SeatView } from '@pokerpal/engine';
import { Card, FlipCard } from './Card';
import { ChipStack } from './ChipStack';
import { Dealer, dealerPose } from './Dealer';
import { SeatVideo, useVideo } from '../video';
import { VIDEO } from '../config';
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
  cheerOn?: boolean;
}

const BOARD_LABELS = ['Flop', 'Flop', 'Flop', 'Turn', 'River'];
/** Badge on a bot's tile so you can tell how it plays; the tile is tinted the same way. */
const STYLE_TAG = {
  aggressive: { text: 'AGGRO', color: '#b3261e', tint: '#4a2422' },
  cautious: { text: 'TIGHT', color: '#2f5f9e', tint: '#1f3550' },
  loose: { text: 'LOOSE', color: '#2f7d55', tint: '#1f4733' },
} as const;
const GAP = 8;
const RIM = 36; // the strip of felt edge next to a row of tiles: cards, bet, markers

export function TableView({ room, width: W, height: H, now, blocked, onSeatPress, onDiscard, moveFrom, cheerOn = true }: Props) {
  const hand = room.hand;
  const max = room.settings.maxSeats;
  const mySeat = room.you.seat;
  const result = hand?.phase === 'complete' ? hand.result : null;

  // Everyone but you, clockwise from your left (or every seat when you are watching).
  const order = Array.from({ length: max }, (_, i) => ((mySeat ?? -1) + 1 + i + max) % max).filter((s) => s !== mySeat);
  const n = order.length;
  const topN = n <= 4 ? n : Math.min(4, Math.ceil(n / 2));
  const botN = n - topN;
  // Going clockwise from you (bottom centre): the left part of the lower row (moving left), the top row
  // left to right, then the right part of the lower row (moving back toward you).
  const leftN = Math.floor(botN / 2);
  const bottomSlots: number[] = Array(botN);
  const topSlots: number[] = [];
  let k = 0;
  for (let i = leftN - 1; i >= 0; i--) bottomSlots[i] = order[k++];
  for (let i = 0; i < topN; i++) topSlots.push(order[k++]);
  for (let i = botN - 1; i >= leftN; i--) bottomSlots[i] = order[k++];

  // Space: your seat at the bottom, the felt in the middle, tile rows share what is left.
  const rows = botN > 0 ? 2 : 1;
  const heroH = mySeat !== null ? Math.max(108, Math.min(150, H * 0.24)) : 0;
  const boardW = Math.min(66, (W - 2 * GAP - 2 * 9 - 2 * 26 - 4 * 8) / 5);
  const sidePots = Math.max(0, (result?.pots.filter((p) => !p.returned).length ?? 1) - 1);
  const feltH = boardW * 1.4 + 122 + sidePots * 18;
  const cols = Math.max(topN, botN, 1);
  const tileW = (W - 2 * GAP - (cols - 1) * GAP) / cols;
  const free = H - heroH - feltH - rows * RIM - GAP * (rows + 1);
  const tileH = Math.max(60, Math.min(tileW * 1.2, free / rows));
  const spare = Math.max(0, free - tileH * rows);
  const pad = spare / (rows + 2);

  const winners = new Set(result?.pots.filter((p) => !p.returned).flatMap((p) => p.winners) ?? []);
  const mainWinner = result?.pots.find((p) => !p.returned)?.winners[0];
  const winCards = new Set(result?.showdown && mainWinner ? result.best?.[mainWinner] ?? [] : []);
  const nameOf = (id: string) => room.seats.find((s) => s.userId === id)?.name ?? 'Player';
  const banner = result
    ? null
    : !hand && room.status === 'running'
      ? room.waitingForHost ? 'Waiting for the host to deal' : room.nextHandAt ? `Next hand in ${Math.max(0, Math.ceil((room.nextHandAt - now) / 1000))}…` : room.settings.autoDeal ? 'Waiting for players…' : 'Waiting for the host to deal'
      : null;
  const me = room.seats.find((s) => s.seat === mySeat) ?? null;
  const common = { room, now, blocked, winners, winCards, moveFrom, onSeatPress };
  const dealerH = Math.min(58, feltH * 0.3);

  const row = (slots: number[], side: 'top' | 'bottom') => (
    <View style={[st.row, { paddingHorizontal: GAP, gap: GAP }]}>
      {slots.map((seat, i) => (
        <Seat key={seat} seat={seat} w={tileW} h={tileH} side={side} align={i < slots.length / 2 ? 'left' : 'right'} occ={room.seats.find((s) => s.seat === seat) ?? null} {...common} />
      ))}
    </View>
  );

  return (
    <View style={{ width: W, height: H }}>
      <View style={{ height: pad }} />
      {row(topSlots, 'top')}

      {/* The felt: dealer, pot, board and the winner */}
      <View style={{ height: feltH, marginTop: GAP, paddingHorizontal: GAP }}>
        <LinearGradient colors={['#6b4524', '#3b2414', '#22140a']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={[st.rail, { borderRadius: feltH / 3 }]}>
          <View style={[st.pinstripe, { borderRadius: feltH / 3 - 6 }]}>
            <LinearGradient colors={['#1d9a62', '#127046', '#0a4a2e']} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} style={[st.felt, { borderRadius: feltH / 3 - 8 }]}>
              <Text style={st.feltLogo} pointerEvents="none">POKERPAL</Text>
              <View style={st.potRow}>
                <View style={st.potPill}>
                  <Text style={st.potText}>{hand ? `Pot ${chips(hand.phase === 'complete' ? hand.totalPot : hand.pot)}` : room.status === 'lobby' ? 'Waiting to deal' : 'Pot 0'}</Text>
                </View>
              </View>
              <View style={st.board}>
                {Array.from({ length: 5 }, (_, i) => {
                  const c = hand?.board[i];
                  return <FlipCard key={i} delay={i < 3 ? i * 140 : 0} card={c ?? null} slot={!c} label={BOARD_LABELS[i]} w={boardW} style={{ marginHorizontal: 4 }}
                    highlight={!!c && winCards.has(c)} dim={!!c && winCards.size > 0 && !winCards.has(c)} />;
                })}
              </View>
              {/* Fixed height, so the board doesn't jump when the result appears */}
              <View style={[st.resultSlot, { height: 56 + sidePots * 18 }]}>
                {result ? <Winners result={result} nameOf={nameOf} /> : <Text style={st.banner} numberOfLines={2}>{banner ?? ' '}</Text>}
              </View>
            </LinearGradient>
          </View>
        </LinearGradient>
        {/* The House Dealer peeks over the far rail, at the dealer's spot */}
        <View pointerEvents="none" style={[st.dealer, { top: -dealerH * 0.62, left: GAP + 14 }]}>
          <Dealer pose={dealerPose(room, cheerOn)} height={dealerH} />
        </View>
      </View>

      {botN > 0 && <View style={{ height: GAP }} />}
      {botN > 0 && row(bottomSlots, 'bottom')}
      <View style={{ height: pad }} />

      {mySeat !== null && me && <HeroSeat {...common} me={me} h={heroH} w={W} onDiscard={onDiscard} top={GAP + pad} />}
    </View>
  );
}

/** Who won each pot, their cards, and with what; shown on the felt until the next deal. */
function Winners({ result, nameOf }: { result: NonNullable<NonNullable<RoomView['hand']>['result']>; nameOf(id: string): string }) {
  const pots = result.pots.filter((p) => !p.returned);
  const w = pots[0]?.winners[0];
  const cards = result.showdown && w ? result.shown[w] : null;
  return (
    <View style={st.winBox}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {cards && <View style={{ flexDirection: 'row', gap: 3 }}>{cards.map((c) => <Card key={c} card={c} w={30} highlight />)}</View>}
        <View style={{ flexShrink: 1 }}>
          {pots.map((p, i) => (
            <Text key={i} style={i === 0 ? st.winMain : st.winSide} numberOfLines={1} adjustsFontSizeToFit>
              {i === 0 ? '🏆 ' : 'Side pot: '}{p.winners.map(nameOf).join(' & ')} {p.winners.length > 1 ? 'split' : 'wins'} {chips(p.amount)}
            </Text>
          ))}
          <Text style={st.winHand} numberOfLines={1} adjustsFontSizeToFit>
            {result.showdown ? `with ${pots[0]?.hand ?? result.handNames[w ?? ''] ?? ''}` : 'Everyone else folded'}
          </Text>
        </View>
      </View>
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

/** A gold glow that throbs around the tile of the player whose turn it is (steady with Reduce Motion). */
function TurnGlow({ radius }: { radius: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) { t.setValue(0.6); return; }
      loop = Animated.loop(Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 550, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 550, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]));
      loop.start();
    }).catch(() => t.setValue(0.6));
    return () => loop?.stop();
  }, [t]);
  const opacity = t.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });
  const scale = t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  return (
    <Animated.View pointerEvents="none" style={[st.turnGlow, { borderRadius: radius + 4, opacity, transform: [{ scale }] }]} />
  );
}

function TimerBar({ room, now, userId }: { room: RoomView; now: number; userId: string }) {
  const toAct = room.hand?.toAct === userId && room.actionDeadline;
  if (!toAct) return null;
  const frac = Math.max(0, Math.min(1, (room.actionDeadline! - now) / (room.settings.actionSeconds * 1000)));
  return <View style={[st.timer, { width: `${frac * 100}%`, backgroundColor: frac < 0.25 ? C.red : C.gold }]} />;
}

/** Dealer button, small blind and big blind, as round markers. */
export function Markers({ room, seat, big }: { room: RoomView; seat: number; big?: boolean }) {
  const h = room.hand;
  if (!h) return null;
  const d = h.buttonSeat === seat, sb = h.sbSeat === seat, bb = h.bbSeat === seat;
  if (!d && !sb && !bb) return null;
  const s = big ? 1.15 : 1;
  return (
    <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
      {d && <View style={[st.dButton, { width: 26 * s, height: 26 * s, borderRadius: 13 * s }]}><Text style={[st.dText, { fontSize: 13 * s }]}>D</Text></View>}
      {sb && <View style={[st.blind, { backgroundColor: '#2f6fd1' }]}><Text style={st.blindText}>SB</Text></View>}
      {bb && <View style={[st.blind, { backgroundColor: '#e8b931' }]}><Text style={[st.blindText, { color: '#1b1b1b' }]}>BB</Text></View>}
    </View>
  );
}

function Seat({ seat, w, h, side, align, occ, room, now, blocked, winners, winCards, moveFrom, onSeatPress }: Common & { seat: number; w: number; h: number; side: 'top' | 'bottom'; align: 'left' | 'right'; occ: SeatView | null }) {
  const video = useVideo();
  const hand = room.hand;
  if (!occ) {
    const watching = room.you.seat === null;
    const canSit = watching && room.status !== 'finished' && !(room.settings.mode === 'tournament' && room.status !== 'lobby');
    const canBot = room.you.isHost && room.status !== 'finished' && (room.settings.mode === 'points' || room.status === 'lobby');
    const label = moveFrom ? 'Move here' : canSit ? 'Sit here' : canBot ? '+ Bot' : 'Empty';
    const active = !!moveFrom || canSit || canBot;
    const tile = (
      <Pressable disabled={!active} onPress={() => onSeatPress(seat, null)} style={[st.empty, { width: w, height: h, opacity: active ? 1 : 0.35 }]}>
        <Text style={st.emptyText}>{label}</Text>
      </Pressable>
    );
    return <View style={{ width: w }}>{side === 'bottom' && <View style={{ height: RIM }} />}{tile}{side === 'top' && <View style={{ height: RIM }} />}</View>;
  }
  const hp = hand?.players.find((p) => p.playerId === occ.userId);
  const toAct = hand?.toAct === occ.userId;
  const speaking = video.speaking.has(occ.userId);
  const status = statusOf(occ, hp);
  const shown = hp?.cards ?? null;
  const miniW = shown ? Math.min(30, (w - 8) / 2.6) : 16;
  const handName = hand?.result?.handNames[occ.userId];
  const tag = occ.isBot && occ.botStyle ? STYLE_TAG[occ.botStyle] : null;
  const isBlocked = blocked.includes(occ.userId);
  const hasCam = !occ.isBot && !isBlocked && video.tracks.has(occ.userId);

  const rim = (
    <View style={[st.rim, { justifyContent: align === 'left' ? 'flex-start' : 'flex-end' }]}>
      {align === 'right' && hp && hp.committed > 0 && <Bet amount={hp.committed} />}
      {align === 'left' && <Markers room={room} seat={seat} />}
      {hp && hp.cardCount > 0 && (
        <View style={st.minis}>
          {(shown ?? Array(hp.cardCount).fill(null)).map((c: string | null, i: number) => (
            <FlipCard key={i} delay={i * 120} card={c} w={miniW} style={{ marginRight: shown ? 2 : -miniW * 0.4 }} highlight={!!c && winCards.has(c)} />
          ))}
        </View>
      )}
      {align === 'right' && <Markers room={room} seat={seat} />}
      {align === 'left' && hp && hp.committed > 0 && <Bet amount={hp.committed} />}
    </View>
  );

  return (
    <View style={{ width: w }}>
      {side === 'bottom' && rim}
      <View>
      {toAct && <TurnGlow radius={12} />}
      <Pressable
        onPress={() => onSeatPress(seat, occ)}
        accessibilityLabel={`${occ.name}, ${chips(occ.stack)} chips${status ? `, ${status}` : ''}`}
        style={[st.tile, {
          width: w, height: h, backgroundColor: tag ? tag.tint : '#1d4a37',
          borderColor: toAct || winners.has(occ.userId) ? C.gold : speaking ? '#5fe08f' : moveFrom === occ.userId ? '#7fb8ff' : 'rgba(255,255,255,0.14)',
          borderWidth: toAct || winners.has(occ.userId) || speaking || moveFrom === occ.userId ? 2.5 : 1,
          opacity: hp?.folded || occ.sittingOut || occ.busted ? 0.5 : 1,
        }]}
      >
        {/* The tile is the player's camera; without one: initials, or a robot for a bot */}
        {isBlocked ? <View style={[st.fill, { backgroundColor: '#222' }]} />
          : <SeatVideo userId={occ.userId} name={occ.name} isMe={false} isBot={occ.isBot} style={{ ...st.fill, backgroundColor: 'transparent' }} />}
        {VIDEO && !occ.isBot && !hasCam && !isBlocked && <Text style={st.camOff}>📷̸</Text>}
        {tag && <View style={[st.styleTag, { backgroundColor: tag.color }]}><Text style={st.styleTagText}>{tag.text}</Text></View>}
        {status && <View style={st.statusPill}><Text style={st.statusText} numberOfLines={1}>{status}</Text></View>}
        {handName ? <Text numberOfLines={1} style={st.handName}>{handName}</Text> : null}
        {/* Name and chips across the top, so faces stay clear */}
        <View style={st.nameBar}>
          <Text numberOfLines={1} style={st.tileName}>{occ.userId === room.hostId ? '★ ' : ''}{occ.name}</Text>
          <View style={[st.stackRow, { alignItems: 'center' }]}>
            <View style={st.miniChip} />
            <Text style={st.tileStack}>{chips(occ.stack)}</Text>
          </View>
        </View>
        <TimerBar room={room} now={now} userId={occ.userId} />
      </Pressable>
      </View>
      {side === 'top' && rim}
    </View>
  );
}

function HeroSeat({ room, now, winners, winCards, me, w, h, top, onSeatPress, onDiscard }: Common & { me: SeatView; w: number; h: number; top: number; onDiscard?(c: string): void }) {
  const hand = room.hand;
  const video = useVideo();
  const hp = hand?.players.find((p) => p.playerId === me.userId);
  const camW = VIDEO ? Math.min(70, (h - 16) * 0.75) : 0;
  const nCards = Math.max(2, hp?.cards?.length ?? 2);
  // Cards sit side by side, never covering each other.
  const cardW = Math.min(80, (h - 22) / 1.4, ((w - camW) * 0.46) / nCards - 6);
  const discarding = !!(hp?.mustDiscard && onDiscard);
  const status = statusOf(me, hp);
  const handName = hand?.result?.handNames[me.userId];
  const toAct = hand?.toAct === me.userId;
  return (
    <View style={{ marginTop: top }}>
    {toAct && <View style={{ position: 'absolute', left: GAP, right: GAP, top: 0, bottom: 0 }}><TurnGlow radius={16} /></View>}
    <View style={[st.hero, { height: h, borderColor: toAct || winners.has(me.userId) ? C.gold : 'rgba(255,255,255,0.14)', borderWidth: toAct ? 2.5 : 1 }]}>
      {VIDEO && (
        <Pressable onPress={video.toggleCam} style={[st.selfCam, { width: camW, height: camW / 0.75 }]} accessibilityLabel={video.camOn ? 'Turn camera off' : 'Turn camera on'}>
          <SeatVideo userId={me.userId} name={me.name} isMe style={st.fill} />
        </Pressable>
      )}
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
          <Markers room={room} seat={me.seat} big />
          <Text numberOfLines={1} style={[st.name, { fontSize: 15, flexShrink: 1 }]}>{me.userId === room.hostId ? '★ ' : ''}{me.name}</Text>
        </View>
        <View style={[st.stackRow, { justifyContent: 'flex-start', marginTop: 2 }]}>
          <ChipStack amount={me.stack} size={18} maxPerStack={7} />
          <Text style={[st.stack, { fontSize: 17 }]}>{chips(me.stack)}</Text>
        </View>
        {status && <Text style={st.heroStatus}>{status}</Text>}
        {hp && hp.committed > 0 && <Bet amount={hp.committed} big />}
        {handName ? <Text style={[st.handName, { position: 'relative', marginTop: 4, left: 0, right: 0 }]}>{handName}</Text> : null}
        {discarding && <Text style={st.discardHint}>Tap a card to throw it away</Text>}
        {toAct && !discarding && <Text style={st.yourTurn}>Your turn</Text>}
      </Pressable>
      <TimerBar room={room} now={now} userId={me.userId} />
    </View>
    </View>
  );
}

const Bet = ({ amount, big }: { amount: number; big?: boolean }) => (
  <View style={[st.bet, big && { marginTop: 6, alignSelf: 'flex-start' }]}>
    <View style={st.chip} />
    <Text style={[st.betText, big && { fontSize: 15 }]}>{chips(amount)}</Text>
  </View>
);

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

const st = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center' },
  rim: { height: RIM, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  tile: { borderRadius: 12, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  camOff: { position: 'absolute', bottom: 8, right: 6, fontSize: 11, opacity: 0.7 },
  nameBar: { position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 4, paddingVertical: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3 },
  tileName: { color: C.ink, fontWeight: '700', fontSize: 10, flexShrink: 1 },
  tileStack: { color: C.gold, fontWeight: '800', fontSize: 10 },
  miniChip: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: C.gold, borderWidth: 1, borderColor: '#fff' },
  name: { color: C.ink, fontWeight: '800', fontSize: 12 },
  stack: { color: C.gold, fontWeight: '800', fontSize: 12 },
  stackRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  minis: { flexDirection: 'row' },
  timer: { position: 'absolute', left: 0, bottom: 0, height: 4 },
  turnGlow: { position: 'absolute', left: -4, right: -4, top: -4, bottom: -4, borderWidth: 3, borderColor: C.gold, backgroundColor: 'rgba(232,185,49,0.12)', shadowColor: C.gold, shadowOpacity: 1, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  empty: { borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.3)', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.2)' },
  emptyText: { color: C.ink, fontWeight: '700', fontSize: 13 },
  dButton: { backgroundColor: '#fffdf5', alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: C.gold, shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  dText: { fontWeight: '900', color: '#111' },
  blind: { minWidth: 22, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' },
  blindText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  styleTag: { position: 'absolute', bottom: 8, right: 4, borderRadius: 6, paddingHorizontal: 4, paddingVertical: 1, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
  styleTagText: { color: '#fff', fontSize: 7, fontWeight: '900', letterSpacing: 0.5 },
  statusPill: { position: 'absolute', bottom: 8, left: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 5, paddingHorizontal: 4, paddingVertical: 0, maxWidth: '70%' },
  statusText: { color: C.ink, fontSize: 9, fontWeight: '800' },
  bet: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  chip: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.red, borderWidth: 2.5, borderColor: '#fff', marginRight: 4 },
  betText: { color: C.ink, fontWeight: '800', fontSize: 12 },
  handName: { position: 'absolute', left: 4, right: 4, bottom: 22, textAlign: 'center', color: '#fff', fontSize: 10, fontWeight: '800', backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 6, overflow: 'hidden', paddingVertical: 2 },
  rail: { flex: 1, padding: 7, shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  pinstripe: { flex: 1, borderWidth: 1.5, borderColor: 'rgba(232,185,49,0.7)', padding: 2 },
  felt: { flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.35)' },
  feltLogo: { position: 'absolute', bottom: 6, color: 'rgba(255,255,255,0.07)', fontSize: 22, fontWeight: '900', letterSpacing: 8 },
  dealer: { position: 'absolute' },
  potRow: { flexDirection: 'row', justifyContent: 'center', alignSelf: 'stretch', marginBottom: 6 },
  potPill: { backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 3, borderWidth: 1, borderColor: 'rgba(232,185,49,0.5)' },
  potText: { color: C.gold, fontWeight: '900', fontSize: 14 },
  board: { flexDirection: 'row', justifyContent: 'center' },
  resultSlot: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-start' },
  winBox: { alignItems: 'center', marginTop: 8, paddingHorizontal: 10, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 12, paddingVertical: 4, maxWidth: '94%' },
  winMain: { color: C.gold, fontWeight: '900', fontSize: 15 },
  winSide: { color: C.gold, fontWeight: '700', fontSize: 12 },
  winHand: { color: '#fff', fontWeight: '800', fontSize: 13 },
  banner: { color: C.gold, fontWeight: '800', fontSize: 13, textAlign: 'center', marginTop: 6, paddingHorizontal: 16, textShadowColor: '#000', textShadowRadius: 4 },
  hero: { marginHorizontal: GAP, borderRadius: 16, backgroundColor: 'rgba(8,40,26,0.92)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, overflow: 'hidden', gap: 8 },
  selfCam: { borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: '#1d4a37' },
  heroCards: { flexDirection: 'row', alignItems: 'center' },
  heroWait: { color: C.mute, fontSize: 14, fontStyle: 'italic' },
  heroInfo: { flex: 1, paddingLeft: 4, justifyContent: 'center' },
  heroStatus: { color: C.mute, fontWeight: '700', marginTop: 2 },
  discardHint: { color: C.gold, fontWeight: '800', marginTop: 6, fontSize: 13 },
  yourTurn: { color: C.gold, fontWeight: '900', marginTop: 6, fontSize: 14, letterSpacing: 0.5 },
});
