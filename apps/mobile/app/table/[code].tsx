import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as SMS from 'expo-sms';
import * as Clipboard from 'expo-clipboard';
import { captureScreen } from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BOT_STYLES, GAME_NAMES, type BotStyle, type RoomView, type SeatView } from '@pokerpal/engine';
import { useNow, useTable } from '../../src/useTable';
import { VideoProvider, useVideo } from '../../src/video';
import { TableView } from '../../src/components/TableView';
import { ActionPanel } from '../../src/components/ActionPanel';
import { Button, Loading } from '../../src/components/ui';
import { BlindSchedule } from '../../src/components/BlindSchedule';
import { LastHandSheet } from '../../src/components/LastHand';
import { DidYouKnow, HintCard, MyStatsSheet, ShowMuck, useBoardSounds, useCheer, type FoldSnapshot } from '../../src/components/TableExtras';
import { setPref, usePrefs } from '../../src/prefs';
import { api } from '../../src/api';
import { LINK_HOST } from '../../src/config';
import { C, chips } from '../../src/theme';

export default function TableScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { room, receivedAt, status, error, clearError, send } = useTable(String(code).toUpperCase());
  const [blocked, setBlocked] = useState<string[]>([]);

  useEffect(() => {
    api<{ userId: string }[]>('/blocks').then((b) => setBlocked(b.map((x) => x.userId))).catch(() => {});
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clearError, 3500);
    return () => clearTimeout(t);
  }, [error, clearError]);

  if (status === 'kicked') return <Gone text="The host removed you from this game." onBack={() => router.replace('/')} />;
  if (status === 'gone') return <Gone text="This game isn't available. It may have ended." onBack={() => router.replace('/')} />;
  if (!room) return <Loading />;

  return (
    <VideoProvider code={room.code} seated={room.you.seat !== null} blocked={blocked}>
      <Table room={room} receivedAt={receivedAt} send={send} error={error} reconnecting={status === 'reconnecting'} blocked={blocked} setBlocked={setBlocked} />
    </VideoProvider>
  );
}

export function Table({ room, receivedAt, send, error, reconnecting, blocked, setBlocked, initialBlindsOpen = false }: {
  room: RoomView; receivedAt: number; send: ReturnType<typeof useTable>['send']; error: string | null; reconnecting: boolean;
  blocked: string[]; setBlocked(b: string[]): void; initialBlindsOpen?: boolean;
}) {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const video = useVideo();
  const [menu, setMenu] = useState(false);
  const [blindsOpen, setBlindsOpen] = useState(initialBlindsOpen);
  const [lastOpen, setLastOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [mucked, setMucked] = useState<number | null>(null);
  const [foldSnap, setFoldSnap] = useState<FoldSnapshot | null>(null);
  const prefs = usePrefs();
  const [player, setPlayer] = useState<SeatView | null>(null);
  const [moveFrom, setMoveFrom] = useState<string | null>(null);
  const isHost = room.you.isHost;
  const me = room.seats.find((s) => s.userId === room.you.userId) ?? null;
  const hand = room.hand;
  const legal = hand?.legal && hand.phase === 'betting' ? hand.legal : null;
  // The table takes the left part of the screen; actions live in a column on the right.
  // Portrait: top bar, the table, then a dock for your actions at the bottom.
  const W = width - insets.left - insets.right;
  const result = hand?.phase === 'complete' ? hand.result : null;
  const iWon = !!result?.pots.some((p) => !p.returned && p.winners.includes(room.you.userId));
  useCheer(prefs.cheer, iWon, `${room.id}:${hand?.handNo}`);
  useBoardSounds(hand?.handNo, hand?.board.length ?? 0, prefs.cardSounds, prefs.buzz);
  const canShow = !!result?.muckable.includes(room.you.userId) && mucked !== hand?.handNo;
  // After-hand summary (each player's own choice): open the hand review a moment after the result shows.
  const summarized = useRef<number | null>(null);
  useEffect(() => {
    if (!prefs.summary || !result || !hand || summarized.current === hand.handNo || !room.lastHand || room.lastHand.handNo !== hand.handNo) return;
    summarized.current = hand.handNo;
    const t = setTimeout(() => setLastOpen(true), 2500);
    return () => clearTimeout(t);
  }, [prefs.summary, result, hand, room.lastHand]);
  // "Did you know" stays up until the next hand is dealt.
  useEffect(() => { if (foldSnap && hand && hand.handNo !== foldSnap.handNo) setFoldSnap(null); }, [hand?.handNo, foldSnap]);
  const onFold = () => {
    if (!prefs.didYouKnow || !hand || !legal) return;
    const mine = hand.players.find((p) => p.playerId === room.you.userId);
    if (!mine?.cards) return;
    const opponents = hand.players.filter((p) => p.playerId !== room.you.userId && !p.folded).length;
    setFoldSnap({ handNo: hand.handNo, hole: mine.cards, board: hand.board, opponents, call: legal.callAmount, pot: hand.totalPot });
  };
  const H = height - insets.top - insets.bottom - TOP_H - DOCK_H;

  // Screenshot of the table (say, a royal flush) straight to the share sheet: save, text, post.
  const snap = useCallback(async () => {
    try {
      const uri = await captureScreen({ format: 'jpg', quality: 0.9 });
      await Share.share({ url: uri, message: `Pokerpal Home Game · ${room.settings.name}` });
    } catch {
      Alert.alert("Couldn't take the screenshot", 'You can still use the side and volume-up buttons.');
    }
  }, [room.settings.name]);

  const invite = useCallback(async () => {
    const link = `https://${LINK_HOST}/join/${room.code}`;
    const s = room.settings;
    const msg = `Join my Pokerpal poker game "${s.name}": ${GAME_NAMES[s.gameType]}, ${s.mode === 'tournament' ? 'tournament' : 'points'} mode, blinds ${s.smallBlind}/${s.bigBlind}, ${chips(s.startingStack)} chips. Code ${room.code}\n${link}\n(Free play chips only.)`;
    const canText = await SMS.isAvailableAsync();
    const options: any[] = [];
    if (canText) options.push({ text: 'Text message', onPress: () => SMS.sendSMSAsync([], msg) });
    options.push({ text: 'Share…', onPress: () => Share.share({ message: msg }) });
    options.push({ text: 'Copy code', onPress: () => Clipboard.setStringAsync(room.code) });
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Invite friends', `Game code ${room.code}`, options);
  }, [room.code, room.settings]);

  const onSeatPress = (seat: number, occ: SeatView | null) => {
    if (moveFrom) {
      send({ t: 'moveSeat', userId: moveFrom, seat });
      setMoveFrom(null);
      return;
    }
    if (!occ) {
      const sitting = room.you.seat === null;
      if (isHost && canAddBot) {
        const options: any[] = [];
        if (sitting) options.push({ text: 'Sit here', onPress: () => send({ t: 'sit', seat }) });
        options.push({ text: 'Add a bot here', onPress: () => pickBot(seat) });
        options.push({ text: 'Cancel', style: 'cancel' });
        return Alert.alert('Empty seat', undefined, options);
      }
      if (sitting) send({ t: 'sit', seat });
      return;
    }
    setPlayer(occ);
  };

  // Host can fill empty seats with bots: any time in a points game, before the start in a tournament.
  const canAddBot = isHost && room.status !== 'finished' && room.seats.length < room.settings.maxSeats
    && (room.settings.mode === 'points' || room.status === 'lobby');
  const pickBot = (seat?: number) => Alert.alert('Add a bot', (Object.keys(BOT_STYLES) as BotStyle[]).map((k) => `${BOT_STYLES[k].label}: ${BOT_STYLES[k].blurb}`).join('\n\n'), [
    ...(Object.keys(BOT_STYLES) as BotStyle[]).map((style) => ({
      text: BOT_STYLES[style].label,
      onPress: () => send({ t: 'addBot', style, seat }),
    })),
    { text: 'Cancel', style: 'cancel' as const },
  ]);

  const b = room.blinds;
  const tourney = room.settings.mode === 'tournament';
  const msLeft = b.msLeftInLevel === null ? null : room.status === 'running' ? b.msLeftInLevel - (now - receivedAt) : b.msLeftInLevel;
  const clock = tourney && msLeft !== null
    ? ` · Level ${b.level} · ${fmt(msLeft)}${b.next ? ` → ${chips(b.next.smallBlind)}/${chips(b.next.bigBlind)}` : ''}`
    : '';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      {/* Top bar: game and code, then blinds (tap for the schedule) */}
      <View style={st.top}>
        <View style={st.topRow}>
          <Pressable onPress={() => setMenu(true)} style={st.iconBtn} accessibilityLabel="Game menu"><Text style={st.icon}>☰</Text></Pressable>
          <Text style={st.title} numberOfLines={1}>{room.settings.name} · {room.code}</Text>
          {room.lastHand && <Pressable onPress={() => setLastOpen(true)} style={[st.iconBtn, { width: 'auto', paddingHorizontal: 10 }]} accessibilityLabel="Last hand"><Text style={[st.icon, { fontSize: 13, fontWeight: '800' }]}>↺ Last hand</Text></Pressable>}
          <Pressable onPress={snap} style={st.iconBtn} accessibilityLabel="Take a screenshot"><Text style={st.icon}>📸</Text></Pressable>
          {video.status && <Text style={st.videoStatus}>{video.status}</Text>}
          {video.available && me && (
            <>
              <Pressable onPress={video.toggleMic} style={[st.iconBtn, !video.micOn && st.off]} accessibilityLabel={video.micOn ? 'Mute' : 'Unmute'}>
                <Text style={st.icon}>{video.micOn ? '🎙' : '🔇'}</Text>
              </Pressable>
              <Pressable onPress={video.toggleCam} style={[st.iconBtn, !video.camOn && st.off]} accessibilityLabel={video.camOn ? 'Camera off' : 'Camera on'}>
                <Text style={st.icon}>{video.camOn ? '📷' : '🚫'}</Text>
              </Pressable>
            </>
          )}
        </View>
        <Pressable onPress={() => setBlindsOpen(true)} accessibilityRole="button" accessibilityLabel="Blind schedule" hitSlop={6}>
          <Text style={st.blinds} numberOfLines={1}>{GAME_NAMES[room.settings.gameType]} · Blinds {chips(b.smallBlind)}/{chips(b.bigBlind)}{clock}{tourney ? '  ⓘ' : ''}</Text>
        </Pressable>
      </View>

      <TableView
        room={room} width={W} height={H} now={now} blocked={blocked} moveFrom={moveFrom}
        onSeatPress={onSeatPress}
        onDiscard={(card) => send({ t: 'discard', card })}
        cheerOn={prefs.cheer}
      />

      {/* Cards that float just above your actions: Practice hint, Did you know */}
      <View style={[st.floatCards, { bottom: DOCK_H + insets.bottom + 4 }]} pointerEvents="box-none">
        {room.hint && legal && <HintCard key={`${hand?.handNo}-${hand?.street}`} hint={room.hint} />}
        {foldSnap && !legal && <DidYouKnow snap={foldSnap} onClose={() => setFoldSnap(null)} />}
      </View>

      {/* Dock at the bottom: your actions, or the lobby controls */}
      <View style={[st.dock, { height: DOCK_H }]} pointerEvents="box-none">
        {legal && hand && <ActionPanel key={`${hand.handNo}-${hand.street}-${legal.minTo}-${legal.callAmount}`} hand={hand} legal={legal} onAct={(action) => send({ t: 'act', action })} onFold={onFold} />}

        {room.status === 'lobby' && (
          <View style={st.lobbyBox}>
            <Text style={st.lobbyText}>
              {room.seats.length} of {room.settings.maxSeats} seated · {room.you.seat === null ? 'tap a seat to sit' : isHost ? 'tap an empty seat to add a bot' : 'waiting for the host to deal'}
            </Text>
            {tourney && (
              <Pressable onPress={() => setBlindsOpen(true)} accessibilityRole="button">
                <Text style={[st.lobbyText, { color: C.gold }]}>Blinds up every {room.settings.levelMinutes} min · see schedule</Text>
              </Pressable>
            )}
            <View style={st.dockRow}>
              <Button small title="Invite friends" kind="secondary" onPress={invite} style={st.flex} />
              {canAddBot && <Button small title="Add a bot" kind="secondary" onPress={() => pickBot()} style={st.flex} />}
            </View>
            {isHost && (
              <View style={st.dockRow}>
                <Button small title="Draw seats" kind="ghost" onPress={() => send({ t: 'shuffleSeats' })} style={st.flex} />
                <Button small title={`Deal (${room.seats.length})`} onPress={() => send({ t: 'start' })} disabled={room.seats.length < 2} style={st.flex} />
              </View>
            )}
          </View>
        )}
        {canShow && hand ? <ShowMuck onShow={() => send({ t: 'show' })} onMuck={() => setMucked(hand.handNo)} /> : null}
        {room.status === 'running' && room.waitingForHost && hand?.phase === 'complete' && (isHost || !canShow) && (
          <View style={[st.dockRow, { alignItems: 'center' }]}>
            {isHost ? (
              <Button title="Next hand ▶" onPress={() => send({ t: 'deal' })} style={st.flex} />
            ) : (
              <Text style={[st.lobbyText, { flex: 1 }]}>Take a look. The host deals the next hand.</Text>
            )}
          </View>
        )}
        {room.status === 'running' && room.nextHandAt && hand?.phase === 'complete' && me && !canShow && (
          <View style={[st.dockRow, { alignItems: 'center' }]}>
            <Text style={[st.lobbyText, { flex: 1, textAlign: 'left' }]}>
              Next hand in {Math.max(0, Math.ceil((room.nextHandAt - now) / 1000))}s{room.heldBy ? ` · held by ${room.heldBy}` : ''}
            </Text>
            {isHost
              ? <Button small title="Next hand ▶" onPress={() => send({ t: 'deal' })} />
              : <Button small title="Hold, I'm looking" kind="secondary" onPress={() => send({ t: 'hold' })} />}
          </View>
        )}
        <View style={st.dockRow}>
          {room.status === 'running' && isHost && !room.settings.autoDeal && (!hand || hand.phase === 'complete') && (
            <Button small title="Deal next hand" onPress={() => send({ t: 'deal' })} style={st.flex} />
          )}
          {me && me.stack === 0 && room.settings.mode === 'points' && room.settings.allowRebuys && (!hand || hand.phase === 'complete' || !hand.players.some((p) => p.playerId === me.userId)) && (
            <Button small title={`Rebuy ${chips(room.settings.startingStack)}`} onPress={() => send({ t: 'rebuy' })} style={st.flex} />
          )}
          {me?.sittingOut && room.status !== 'finished' && <Button small title="I'm back" onPress={() => send({ t: 'sitIn' })} style={st.flex} />}
        </View>
      </View>

      {moveFrom && (
        <View style={st.toast}><Text style={st.toastText}>Tap a seat to move {room.seats.find((s) => s.userId === moveFrom)?.name}. </Text>
          <Pressable onPress={() => setMoveFrom(null)}><Text style={[st.toastText, { color: C.gold }]}>Cancel</Text></Pressable></View>
      )}
      {room.pausePending && <View style={st.toast}><Text style={st.toastText}>Game will pause after this hand</Text></View>}
      {reconnecting && <View style={st.toast}><Text style={st.toastText}>Reconnecting… your seat is held</Text></View>}
      {error && <View style={[st.toast, { backgroundColor: '#7a1c17' }]}><Text style={st.toastText}>{error}</Text></View>}

      {room.status === 'paused' && <PausedOverlay room={room} onResume={() => send({ t: 'resume' })} onHome={() => router.replace('/')} onEnd={() => confirmEnd(() => send({ t: 'end' }))} />}
      {room.status === 'finished' && <FinishedOverlay room={room} onHome={() => router.replace('/')} />}

      <LastHandSheet hand={room.lastHand} visible={lastOpen} onClose={() => setLastOpen(false)} />
      <MyStatsSheet code={room.code} visible={statsOpen} onClose={() => setStatsOpen(false)} />
      <BlindsSheet visible={blindsOpen} room={room} msLeft={msLeft} onClose={() => setBlindsOpen(false)} />
      <GameMenu
        visible={menu} room={room} onClose={() => setMenu(false)} send={send} invite={invite} onBlinds={() => setBlindsOpen(true)}
        onStats={() => setStatsOpen(true)}
        onAddBot={canAddBot && room.status !== 'lobby' ? () => pickBot() : undefined}
        onLeave={() => { setMenu(false); router.replace('/'); }}
      />
      <PlayerMenu
        player={player} room={room} blocked={blocked} setBlocked={setBlocked} onClose={() => setPlayer(null)} send={send}
        onMove={(id) => { setPlayer(null); setMoveFrom(id); }}
      />
    </View>
  );
}

const TOP_H = 70;
const DOCK_H = 168;
const fmt = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const confirmEnd = (go: () => void) => Alert.alert('End the game?', 'Final results and the leaderboard are saved. This cannot be undone.', [
  { text: 'Keep playing', style: 'cancel' }, { text: 'End game', style: 'destructive', onPress: go },
]);

/** Blind structure: how often blinds go up, the current level and what comes next. */
function BlindsSheet({ visible, room, msLeft, onClose }: { visible: boolean; room: RoomView; msLeft: number | null; onClose(): void }) {
  const s = room.settings;
  const b = room.blinds;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']}>
      <Pressable style={st.scrim} onPress={onClose}>
        <View style={st.sheet}>
          <Text style={st.sheetTitle}>Blind schedule</Text>
          {s.mode === 'tournament' ? (
            <>
              <Text style={st.sheetSub}>
                Blinds go up every {s.levelMinutes} minutes. Now on level {b.level} ({chips(b.smallBlind)}/{chips(b.bigBlind)})
                {msLeft !== null && b.next ? `; ${chips(b.next.smallBlind)}/${chips(b.next.bigBlind)} in ${fmt(msLeft)}` : ''}
                {room.status === 'paused' ? '. The clock is stopped while the game is paused.' : '.'}
                {' '}A new level starts with the next hand dealt.
              </Text>
              <ScrollView style={{ maxHeight: 260 }}>
                <BlindSchedule smallBlind={s.smallBlind} bigBlind={s.bigBlind} levelMinutes={s.levelMinutes} currentLevel={room.status === 'lobby' ? undefined : b.level} />
              </ScrollView>
            </>
          ) : (
            <Text style={st.sheetSub}>This is a points game, so the blinds stay at {chips(b.smallBlind)}/{chips(b.bigBlind)} all game. Rising blinds are for tournaments.</Text>
          )}
          <Button small title="Close" kind="secondary" onPress={onClose} />
        </View>
      </Pressable>
    </Modal>
  );
}

function GameMenu({ visible, room, onClose, send, invite, onLeave, onBlinds, onAddBot, onStats }: {
  visible: boolean; room: RoomView; onClose(): void; send: ReturnType<typeof useTable>['send']; invite(): void; onLeave(): void; onBlinds(): void;
  onAddBot?(): void; onStats(): void;
}) {
  const prefs = usePrefs();
  const router = useRouter();
  const isHost = room.you.isHost;
  const me = room.seats.find((s) => s.userId === room.you.userId);
  const s = room.settings;
  const item = (label: string, fn: () => void, danger = false) => (
    <Pressable key={label} onPress={() => { onClose(); fn(); }} style={st.menuItem}>
      <Text style={[st.menuText, danger && { color: '#ff8f87' }]}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']}>
      <Pressable style={st.scrim} onPress={onClose}>
        <View style={st.sheet}>
          <ScrollView>
            <Text style={st.sheetTitle}>{s.name}</Text>
            <Text style={st.sheetSub}>
              {GAME_NAMES[s.gameType]} · {s.mode === 'tournament' ? `Tournament, ${s.levelMinutes}-min levels` : `Points${s.allowRebuys ? ', rebuys on' : ''}`} · {s.actionSeconds}s timer · Absent on resume: {s.absentPolicy === 'freeze' ? 'freeze' : 'blind out'}
            </Text>
            {item('Invite friends', invite)}
            {item('My stats', onStats)}
            {item('Change my nickname', () => router.push('/settings'))}
            {onAddBot && item('Add a bot', onAddBot)}
            {item(s.mode === 'tournament' ? `Blind schedule (every ${s.levelMinutes} min)` : 'Blinds', onBlinds)}
            {me && !me.sittingOut && room.status !== 'finished' && item('Sit out', () => send({ t: 'sitOut' }))}
            {me?.sittingOut && item("I'm back", () => send({ t: 'sitIn' }))}
            {isHost && room.status === 'running' && item(room.pausePending ? 'Pausing after this hand…' : 'Pause and save game', () => send({ t: 'pause' }))}
            {isHost && room.status === 'paused' && item('Resume game', () => send({ t: 'resume' }))}
            {isHost && item(s.hostNextHand !== false ? 'After a showdown: deal on a timer' : 'After a showdown: wait for my Next hand', () => send({ t: 'settings', settings: { hostNextHand: s.hostNextHand === false } }))}
            {isHost && room.status !== 'lobby' && item(s.autoDeal ? 'Turn off auto-deal (I press Deal)' : 'Turn on auto-deal', () => send({ t: 'settings', settings: { autoDeal: !s.autoDeal } }))}
            {isHost && item(`Absent players on resume: ${s.absentPolicy === 'freeze' ? 'Freeze' : 'Blind out'} (change)`, () => send({ t: 'settings', settings: { absentPolicy: s.absentPolicy === 'freeze' ? 'blindOut' : 'freeze' } }))}
            {isHost && item(`Action timer: ${s.actionSeconds}s (change)`, () => send({ t: 'settings', settings: { actionSeconds: s.actionSeconds >= 60 ? 15 : s.actionSeconds + 15 } }))}
            {isHost && (room.status === 'paused' || room.status === 'lobby') && item('End game', () => confirmEnd(() => send({ t: 'end' })), true)}
            <Text style={st.menuHead}>On this phone</Text>
            {item(`Cheer when I win: ${prefs.cheer ? 'On' : 'Off'}`, () => setPref('cheer', !prefs.cheer))}
            {item(`Card sounds (flop, turn, river): ${prefs.cardSounds ? 'On' : 'Off'}`, () => setPref('cardSounds', !prefs.cardSounds))}
            {item(`Buzz on my turn and on the flop: ${prefs.buzz ? 'On' : 'Off'}`, () => setPref('buzz', !prefs.buzz))}
            {item(`Hand summary after each hand: ${prefs.summary ? 'On' : 'Off'}`, () => setPref('summary', !prefs.summary))}
            {item(`"Did you know" after I fold: ${prefs.didYouKnow ? 'On' : 'Off'}`, () => setPref('didYouKnow', !prefs.didYouKnow))}
            {isHost && item(`Practice mode (you alone with bots): ${s.practice !== false ? 'On' : 'Off'}`, () => send({ t: 'settings', settings: { practice: s.practice === false } }))}
            {item('Back to home (keep my seat)', onLeave)}
            {me && (room.status === 'lobby' || room.settings.mode === 'points' || me.busted) && item('Leave table', () => { send({ t: 'stand' }); onLeave(); }, true)}
            <Text style={st.fine}>Play chips only. Chips can't be bought or cashed out.</Text>
          </ScrollView>
        </View>
      </Pressable>
    </Modal>
  );
}

const REASONS = ['Harassment or hate', 'Sexual or explicit video', 'Cheating or collusion', 'Spam', 'Other'];

/** Tap a player: report, block, and host controls (move, remove). App Store guideline 1.2. */
function PlayerMenu({ player, room, blocked, setBlocked, onClose, send, onMove }: {
  player: SeatView | null; room: RoomView; blocked: string[]; setBlocked(b: string[]): void; onClose(): void;
  send: ReturnType<typeof useTable>['send']; onMove(id: string): void;
}) {
  const [reporting, setReporting] = useState(false);
  const [details, setDetails] = useState('');
  if (!player) return null;
  const isMe = player.userId === room.you.userId;
  const isBlocked = blocked.includes(player.userId);
  const handLive = !!room.hand && room.hand.phase !== 'complete';
  const close = () => { setReporting(false); setDetails(''); onClose(); };
  const toggleBlock = async () => {
    if (isBlocked) { await api(`/blocks/${player.userId}`, { method: 'DELETE' }); setBlocked(blocked.filter((x) => x !== player.userId)); }
    else { await api('/blocks', { method: 'POST', body: { userId: player.userId } }); setBlocked([...blocked, player.userId]); }
    close();
  };
  const report = async (reason: string) => {
    await api('/reports', { method: 'POST', body: { userId: player.userId, reason, details: details || null, gameId: room.id } });
    close();
    Alert.alert('Report sent', 'Thanks. You can also block this player so you no longer see or hear them.');
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} supportedOrientations={['portrait']}>
      <Pressable style={st.scrim} onPress={close}>
        <Pressable style={st.sheet} onPress={() => {}}>
          <Text style={st.sheetTitle}>{player.isBot ? '🤖 ' : ''}{player.name}</Text>
          {player.isBot && player.botStyle && <Text style={st.sheetSub}>Bot · {BOT_STYLES[player.botStyle].label}: {BOT_STYLES[player.botStyle].blurb}</Text>}
          <Text style={st.sheetSub}>{chips(player.stack)} chips{room.settings.mode === 'points' ? ` · ${player.buyIns} buy-in${player.buyIns > 1 ? 's' : ''}` : ''}</Text>
          {reporting ? (
            <>
              <TextInput value={details} onChangeText={setDetails} placeholder="What happened? (optional)" placeholderTextColor={C.mute} style={st.input} multiline />
              {REASONS.map((r) => <Pressable key={r} onPress={() => report(r)} style={st.menuItem}><Text style={st.menuText}>{r}</Text></Pressable>)}
            </>
          ) : (
            <>
              {room.you.isHost && !handLive && room.status !== 'running' && <Pressable onPress={() => onMove(player.userId)} style={st.menuItem}><Text style={st.menuText}>Move to another seat</Text></Pressable>}
              {room.you.isHost && !handLive && room.status === 'running' && <Text style={st.fine}>Pause the game to rearrange seats.</Text>}
              {player.isBot && room.you.isHost && (
                <Pressable onPress={() => { send({ t: 'removeBot', userId: player.userId }); close(); }} style={st.menuItem}>
                  <Text style={[st.menuText, { color: '#ff8f87' }]}>{handLive ? 'Remove bot after this hand' : 'Remove bot'}</Text>
                </Pressable>
              )}
              {!isMe && !player.isBot && <Pressable onPress={() => setReporting(true)} style={st.menuItem}><Text style={st.menuText}>Report player</Text></Pressable>}
              {!isMe && !player.isBot && <Pressable onPress={toggleBlock} style={st.menuItem}><Text style={st.menuText}>{isBlocked ? 'Unblock' : 'Block (hide video and audio)'}</Text></Pressable>}
              {room.you.isHost && !isMe && !player.isBot && (
                <Pressable onPress={() => Alert.alert(`Remove ${player.name}?`, 'They will be folded if in a hand and cannot rejoin this game.', [
                  { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { send({ t: 'kick', userId: player.userId }); close(); } }])} style={st.menuItem}>
                  <Text style={[st.menuText, { color: '#ff8f87' }]}>Remove from game</Text>
                </Pressable>
              )}
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function PausedOverlay({ room, onResume, onHome, onEnd }: { room: RoomView; onResume(): void; onHome(): void; onEnd(): void }) {
  return (
    <View style={st.overlay}>
      <View style={st.card}>
        <Text style={st.sheetTitle}>Game paused and saved</Text>
        <Text style={st.sheetSub}>Stacks and seats are saved{room.settings.mode === 'tournament' ? ' and the blind clock is stopped' : ''}. Come back any time with code {room.code}.</Text>
        {room.you.isHost ? <Button title="Resume game" onPress={onResume} /> : <Text style={st.sheetSub}>Waiting for the host to resume.</Text>}
        <Button title="Back to home" kind="ghost" onPress={onHome} />
        {room.you.isHost && <Button small title="End game" kind="danger" onPress={onEnd} />}
      </View>
    </View>
  );
}

function FinishedOverlay({ room, onHome }: { room: RoomView; onHome(): void }) {
  return (
    <View style={st.overlay}>
      <View style={st.card}>
        <Text style={st.sheetTitle}>Final results</Text>
        {(room.standings ?? []).map((s) => <Text key={s.userId} style={st.menuText}>{s.place}. {s.name}</Text>)}
        <Button title="Back to home" onPress={onHome} />
      </View>
    </View>
  );
}

function Gone({ text, onBack }: { text: string; onBack(): void }) {
  return (
    <View style={[st.overlay, { position: 'relative', flex: 1 }]}>
      <View style={st.card}><Text style={st.sheetTitle}>{text}</Text><Button title="Back to home" onPress={onBack} /></View>
    </View>
  );
}

const st = StyleSheet.create({
  top: { height: TOP_H, paddingHorizontal: 10, justifyContent: 'center', gap: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: C.ink, fontWeight: '800', fontSize: 16, flex: 1 },
  blinds: { color: C.mute, fontWeight: '600', fontSize: 13 },
  videoStatus: { color: C.mute, fontSize: 12 },
  iconBtn: { width: 38, height: 34, borderRadius: 10, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center' },
  off: { backgroundColor: '#5a1d19' },
  icon: { fontSize: 17, color: C.ink },
  dock: { paddingHorizontal: 10, paddingBottom: 6, justifyContent: 'flex-end', gap: 6, overflow: 'hidden' },
  dockRow: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  lobbyBox: { backgroundColor: 'rgba(5,25,16,0.88)', borderRadius: 16, padding: 10, borderWidth: 1, borderColor: C.line, gap: 6 },
  lobbyText: { color: C.mute, fontSize: 13, marginVertical: 4, textAlign: 'center' },
  toast: { position: 'absolute', top: TOP_H + 56, alignSelf: 'center', flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.8)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  toastText: { color: C.ink, fontWeight: '700' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  sheet: { width: 420, maxWidth: '92%', maxHeight: '90%', backgroundColor: C.bg2, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.line },
  sheetTitle: { color: C.ink, fontSize: 20, fontWeight: '800', marginBottom: 4 },
  sheetSub: { color: C.mute, fontSize: 14, marginBottom: 10, lineHeight: 19 },
  floatCards: { position: 'absolute', left: 10, right: 10 },
  menuHead: { color: C.mute, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 12, marginBottom: 2 },
  menuItem: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  menuText: { color: C.ink, fontSize: 16, fontWeight: '600', paddingVertical: 2 },
  fine: { color: C.mute, fontSize: 12, marginTop: 10 },
  input: { backgroundColor: C.panel, color: C.ink, borderRadius: 10, padding: 10, minHeight: 60, marginBottom: 8 },
  overlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  card: { width: 380, maxWidth: '90%', backgroundColor: C.bg2, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: C.line },
});
