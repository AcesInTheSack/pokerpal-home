/**
 * The whole table at a glance from a slight oblique angle (not top-down): the felt tilts away
 * from you, seats further back sit smaller, and every player's video sits at their seat.
 * You are always at the bottom. Flop, turn and river slots stay visible in the middle.
 * Laid out for a phone held upright: a tall oval table with seats around it.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RoomView, SeatView } from '@pokerpal/engine';
import { Card } from './Card';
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

export function TableView({ room, width: W, height: H, now, blocked, onSeatPress, onDiscard, moveFrom }: Props) {
  const video = useVideo();
  const hand = room.hand;
  const max = room.settings.maxSeats;
  const mySeat = room.you.seat;
  const anchor = mySeat ?? 0;
  const portrait = H > W;
  const cx = W / 2, cy = H * (portrait ? 0.48 : 0.47);
  const rx = W * (portrait ? 0.36 : 0.4), ry = H * (portrait ? 0.37 : 0.33);
  const feltW = W * (portrait ? 0.6 : 0.68), feltH = H * (portrait ? 0.72 : 0.72);
  const cardW = portrait ? Math.min(44, W * 0.095) : Math.min(46, W * 0.055);
  const tilt = portrait ? '28deg' : '42deg';
  const myCardW = portrait ? Math.min(58, W * 0.13) : Math.min(50, W * 0.075);
  const result = hand?.phase === 'complete' ? hand.result : null;

  const pos = (seat: number) => {
    const k = (seat - anchor + max) % max;
    const a = Math.PI / 2 + (k / max) * Math.PI * 2; // you at the bottom, then clockwise
    const depth = (Math.sin(a) + 1) / 2; // 1 = near (bottom), 0 = far (top)
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), scale: 0.72 + 0.28 * depth, a };
  };

  const winners = new Set(result?.pots.filter((p) => !p.returned).flatMap((p) => p.winners) ?? []);
  const nameOf = (id: string) => room.seats.find((s) => s.userId === id)?.name ?? 'Player';
  const banner = result
    ? result.pots.filter((p) => !p.returned).map((p, i) =>
        `${p.winners.map(nameOf).join(' & ')} ${p.winners.length > 1 ? 'split' : 'wins'} ${chips(p.amount)}${p.hand ? ` with ${p.hand}` : ''}${result.pots.length > 1 && i > 0 ? ' (side pot)' : ''}`).join('\n')
    : null;
  const bannerW = W * (portrait ? 0.56 : 0.5);
  const deadline = room.actionDeadline;
  const total = room.settings.actionSeconds * 1000;

  return (
    <View style={{ width: W, height: H }}>
      {/* Felt, tilted away from the viewer */}
      <View style={[st.feltWrap, { left: cx - feltW / 2, top: cy - feltH / 2, width: feltW, height: feltH, transform: [{ perspective: 900 }, { rotateX: tilt }] }]}>
        <View style={[st.rail, { borderRadius: Math.min(feltW, feltH) / 2 }]}>
          <View style={[st.felt, { borderRadius: Math.min(feltW, feltH) / 2 }]}>
            <Text style={st.feltLogo}>POKERPAL</Text>
          </View>
        </View>
      </View>

      {/* Board: flop, turn, river slots */}
      <View style={[st.board, { left: cx - (cardW * 5 + 24) / 2, top: cy - cardW * 0.75, width: cardW * 5 + 24 }]}>
        {Array.from({ length: 5 }, (_, i) => {
          const c = hand?.board[i];
          return <Card key={i} card={c ?? null} slot={!c} w={cardW} style={{ marginHorizontal: 2 }} />;
        })}
      </View>
      {hand && (
        <Text style={[st.pot, { left: cx - 100, top: cy - cardW * 0.75 - 26 }]}>
          Pot {chips(hand.phase === 'complete' ? hand.totalPot : hand.pot)}
        </Text>
      )}
      {banner && <Text style={[st.banner, { left: cx - bannerW / 2, top: cy + cardW * 0.85, width: bannerW }]}>{banner}</Text>}
      {!hand && room.status === 'running' && (
        <Text style={[st.banner, { left: cx - bannerW / 2, top: cy + cardW * 0.85, width: bannerW }]}>
          {room.nextHandAt ? `Next hand in ${Math.max(0, Math.ceil((room.nextHandAt - now) / 1000))}…` : room.settings.autoDeal ? 'Waiting for players…' : 'Waiting for the host to deal'}
        </Text>
      )}

      {/* Seats */}
      {Array.from({ length: max }, (_, seat) => {
        const p = pos(seat);
        const occ = room.seats.find((s) => s.seat === seat) ?? null;
        const base = portrait ? Math.min(96, W * 0.21, H * 0.13) : Math.min(96, W * 0.15, H * 0.24);
        const tileW = base * p.scale, tileH = base * 0.75 * p.scale;
        if (!occ) {
          const canSit = mySeat === null && room.status !== 'finished' && !(room.settings.mode === 'tournament' && room.status !== 'lobby');
          const canMove = !!moveFrom;
          if (!canSit && !canMove) return <View key={seat} style={[st.empty, { left: p.x - tileW / 2, top: p.y - tileH / 2, width: tileW, height: tileH, opacity: 0.35 }]} />;
          return (
            <Pressable key={seat} onPress={() => onSeatPress(seat, null)} style={[st.empty, { left: p.x - tileW / 2, top: p.y - tileH / 2, width: tileW, height: tileH }]}>
              <Text style={st.emptyText}>{canMove ? 'Move here' : 'Sit here'}</Text>
            </Pressable>
          );
        }
        const hp = hand?.players.find((x) => x.playerId === occ.userId);
        const isMe = occ.userId === room.you.userId;
        const toAct = hand?.toAct === occ.userId;
        const speaking = video.speaking.has(occ.userId);
        const isBlocked = blocked.includes(occ.userId);
        const frac = toAct && deadline ? Math.max(0, Math.min(1, (deadline - now) / total)) : 0;
        // Bets sit between the player and the middle of the table.
        const bx = p.x + (cx - p.x) * 0.45, by = p.y + (cy - p.y) * 0.45;
        // Far seats put their name above the tile so it never collides with their bet.
        const far = Math.sin(p.a) < -0.2;
        const shownCards = hp?.cards && !isMe ? hp.cards : null;
        const status = occ.busted ? (occ.finishPlace ? `Out · ${ordinal(occ.finishPlace)}` : 'Out')
          : occ.frozen ? 'Away (frozen)' : occ.sittingOut ? 'Sitting out' : !occ.connected ? 'Reconnecting' : hp?.folded ? 'Folded' : hp?.allIn ? 'All in' : null;
        return (
          <View key={seat} pointerEvents="box-none">
            <Pressable
              onPress={() => onSeatPress(seat, occ)}
              style={[st.tile, {
                left: p.x - tileW / 2, top: p.y - tileH / 2, width: tileW, height: tileH,
                borderColor: toAct ? C.gold : speaking ? '#5fe08f' : moveFrom === occ.userId ? '#7fb8ff' : 'rgba(255,255,255,0.25)',
                borderWidth: toAct || speaking || moveFrom === occ.userId ? 3 : 1,
                opacity: hp?.folded || occ.sittingOut || occ.busted ? 0.55 : 1,
              }]}
            >
              {isBlocked ? <View style={[st.fill, { backgroundColor: '#222' }]} /> : <SeatVideo userId={occ.userId} name={occ.name} isMe={isMe} isBot={occ.isBot} style={st.fill} />}
              {toAct && <View style={[st.timer, { width: `${frac * 100}%`, backgroundColor: frac < 0.25 ? C.red : C.gold }]} />}
              {winners.has(occ.userId) && <View style={st.winGlow} />}
            </Pressable>
            <View pointerEvents="none" style={[st.label, { left: Math.max(2, Math.min(W - 122, p.x - 60)), top: far ? p.y - tileH / 2 - 32 : p.y + tileH / 2 + 2, width: 120 }]}>
              <Text numberOfLines={1} style={[st.name, { fontSize: 12 * p.scale + 1 }]}>
                {occ.userId === room.hostId ? '★ ' : ''}{occ.name}
              </Text>
              <Text style={[st.stack, { fontSize: 12 * p.scale + 1 }]}>{status ?? chips(occ.stack)}</Text>
            </View>
            {/* Dealer button */}
            {hand && hand.buttonSeat === seat && (
              <View pointerEvents="none" style={[st.dealer, { left: p.x + (cx - p.x) * 0.3 + (p.x < cx ? 26 : -48), top: p.y + (cy - p.y) * 0.3 - 11 }]}>
                <Text style={st.dealerText}>D</Text>
              </View>
            )}
            {/* Other players' cards: backs, or faces at showdown */}
            {hp && !isMe && hp.cardCount > 0 && (
              <View pointerEvents="none" style={[st.mini, { left: p.x - tileW / 2 - 4, top: far ? p.y + tileH / 2 - cardW * 0.4 : p.y - tileH / 2 - cardW * 0.55 }]}>
                {(shownCards ?? Array(hp.cardCount).fill(null)).map((c: string | null, i: number) => (
                  <Card key={i} card={c} w={shownCards ? cardW * 0.8 : cardW * 0.5} style={{ marginRight: -cardW * 0.12 }} />
                ))}
              </View>
            )}
            {hp && hp.committed > 0 && (
              <View pointerEvents="none" style={[st.bet, { left: bx - 30, top: by - 10 }]}>
                <View style={st.chip} />
                <Text style={st.betText}>{chips(hp.committed)}</Text>
              </View>
            )}
            {result?.handNames[occ.userId] && (
              <Text pointerEvents="none" style={[st.handName, { left: p.x - 70, top: far ? p.y + tileH / 2 + 4 : p.y - tileH / 2 - 22, width: 140 }]}>{result.handNames[occ.userId]}</Text>
            )}
          </View>
        );
      })}

      {/* Your cards, large, at the bottom */}
      <MyCards room={room} cardW={myCardW} left={cx + (portrait ? W * 0.08 : -4)} top={cy + ry - myCardW * (portrait ? 1.2 : 0.9)} onDiscard={onDiscard} />
    </View>
  );
}

function MyCards({ room, cardW, left, top, onDiscard }: { room: RoomView; cardW: number; left: number; top: number; onDiscard?(c: string): void }) {
  const me = room.hand?.players.find((p) => p.playerId === room.you.userId);
  if (!me?.cards?.length) return null;
  const discarding = me.mustDiscard && onDiscard;
  return (
    <View style={{ position: 'absolute', left, top, flexDirection: 'row', alignItems: 'flex-end' }}>
      {me.cards.map((c, i) => (
        <Pressable key={c} disabled={!discarding} onPress={() => onDiscard?.(c)} style={{ marginRight: discarding ? 6 : -cardW * 0.18, transform: [{ rotate: `${(i - (me.cards!.length - 1) / 2) * 7}deg` }] }}>
          <Card card={c} w={cardW} dim={me.folded} style={discarding ? { borderWidth: 2, borderColor: C.gold } : undefined} />
        </Pressable>
      ))}
      
      {discarding && <Text style={st.discardHint}>Tap a card{'\n'}to throw away</Text>}
    </View>
  );
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

const st = StyleSheet.create({
  feltWrap: { position: 'absolute' },
  rail: { flex: 1, backgroundColor: C.rail, padding: 12, shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 14 } },
  felt: { flex: 1, backgroundColor: C.felt, borderWidth: 2, borderColor: C.feltDark, alignItems: 'center', justifyContent: 'center' },
  feltLogo: { color: 'rgba(255,255,255,0.08)', fontSize: 30, fontWeight: '900', letterSpacing: 6, marginTop: 150 },
  board: { position: 'absolute', flexDirection: 'row', justifyContent: 'center' },
  pot: { position: 'absolute', width: 200, textAlign: 'center', color: C.ink, fontWeight: '800', fontSize: 15 },
  banner: { position: 'absolute', textAlign: 'center', color: C.gold, fontWeight: '800', fontSize: 14, textShadowColor: '#000', textShadowRadius: 4 },
  tile: { position: 'absolute', borderRadius: 12, overflow: 'hidden', backgroundColor: '#1d4a37' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  timer: { position: 'absolute', left: 0, bottom: 0, height: 5 },
  winGlow: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderWidth: 3, borderColor: C.gold, borderRadius: 12 },
  empty: { position: 'absolute', borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)' },
  emptyText: { color: C.ink, fontWeight: '700', fontSize: 13 },
  label: { position: 'absolute', alignItems: 'center' },
  name: { color: C.ink, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 3 },
  stack: { color: C.gold, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 3 },
  dealer: { position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#999' },
  dealerText: { fontWeight: '900', fontSize: 12, color: '#111' },
  mini: { position: 'absolute', flexDirection: 'row' },
  bet: { position: 'absolute', width: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  chip: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.red, borderWidth: 3, borderColor: '#fff', marginRight: 4 },
  betText: { color: C.ink, fontWeight: '800', fontSize: 13, textShadowColor: '#000', textShadowRadius: 3 },
  handName: { position: 'absolute', textAlign: 'center', color: '#fff', fontSize: 11, fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, overflow: 'hidden', paddingVertical: 2 },
  discardHint: { color: C.gold, fontWeight: '800', marginLeft: 8, fontSize: 13, textShadowColor: '#000', textShadowRadius: 3 },
});
