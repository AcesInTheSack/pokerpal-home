import { useCallback, useRef, useState } from 'react';
import { Alert, Animated, Image, PanResponder, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Dealer } from '../src/components/Dealer';
import { GAME_NAMES, type RoomSettings } from '@pokerpal/engine';
import { api } from '../src/api';
import { useAuth } from '../src/auth';
import { Button } from '../src/components/ui';
import { C } from '../src/theme';

interface MyGame { id: string; code: string; status: string; settings: RoomSettings; updatedAt: number; isHost: boolean }

export default function Home() {
  const router = useRouter();
  const { user } = useAuth();
  const [games, setGames] = useState<MyGame[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api<MyGame[]>('/games').then(setGames).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useFocusEffect(load);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={st.wrap} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.ink} />}>
        <View style={st.head}>
          <View>
            <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Change your nickname">
              <Text style={st.hello}>Hi {user?.name || 'there'} <Text style={{ color: C.gold, fontSize: 13 }}>✎ nickname</Text></Text>
            </Pressable>
          </View>
          <Pressable onPress={() => router.push('/settings')} style={st.avatar} accessibilityLabel="Account">
            <Text style={st.avatarText}>{(user?.name || '?')[0]?.toUpperCase()}</Text>
          </Pressable>
        </View>

        <LinearGradient colors={[C.felt, C.feltDark]} style={st.hero}>
          <View style={st.heroPin} pointerEvents="none" />
          <Image source={require('../assets/icon.png')} style={st.logo} accessibilityIgnoresInvertColors />
          <Text style={st.wordmark}>Pokerpal</Text>
          <Text style={st.wordmarkSub}>HOME GAME</Text>
          <Text style={st.credit}>Brought to you by the Oregon Critter and Travel Co.</Text>
          <Dealer pose="deal" height={92} style={st.heroDealer} />
        </LinearGradient>

        <Button title="Host a game" onPress={() => router.push('/host')} style={{ paddingVertical: 20 }} />
        <Button title="Join a game" kind="secondary" onPress={() => router.push('/join')} style={{ paddingVertical: 20 }} />

        {games.length > 0 && <Text style={st.h2}>Your games</Text>}
        {games.length > 0 && <Text style={st.swipeHint}>Swipe a game left to delete it.</Text>}
        {games.map((g) => (
          <SwipeRow key={g.id} label={g.isHost ? 'Delete' : 'Remove'} onDelete={() => confirmDelete(g, () => setGames((all) => all.filter((x) => x.id !== g.id)))}>
            <Pressable onPress={() => router.push(`/table/${g.code}`)} style={st.game}>
              <View style={{ flex: 1 }}>
                <Text style={st.gameName}>{g.settings.name}{g.isHost ? '  ★' : ''}</Text>
                <Text style={st.gameSub}>{GAME_NAMES[g.settings.gameType]} · {g.settings.mode === 'tournament' ? 'Tournament' : 'Points'} · {g.code}</Text>
              </View>
              <Text style={[st.badge, g.status === 'paused' && { backgroundColor: C.gold, color: C.bg }]}>
                {g.status === 'paused' ? 'Paused' : g.status === 'lobby' ? 'Lobby' : 'Live'}
              </Text>
            </Pressable>
          </SwipeRow>
        ))}

        <View style={st.grid}>
          <Tile label="My stats" onPress={() => router.push('/stats')} />
          <Tile label="Crews" onPress={() => router.push('/crews')} />
          <Tile label="Hand history" onPress={() => router.push('/history')} />
        </View>
        <Text style={st.fine}>Play chips only. Nothing to buy, nothing to cash out.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Host: delete the game for everyone. Anyone else: take it off their own list. */
function confirmDelete(g: MyGame, done: () => void) {
  const go = () => api(`/games/${g.code}`, { method: 'DELETE' }).then(done).catch((e) => Alert.alert("Couldn't delete the game", e.message));
  if (!g.isHost) {
    return Alert.alert(`Remove "${g.settings.name}"?`, "It comes off your list. The game itself carries on for the host.", [
      { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go },
    ]);
  }
  const msg = g.settings.mode === 'tournament'
    ? "The game ends for everyone and this tournament's results are wiped from the Tournament leaderboard. This can't be undone."
    : "The game ends for everyone. Everyone's chips won and lost stay on the Points leaderboard, and the hand history is kept. This can't be undone.";
  Alert.alert(`Delete "${g.settings.name}"?`, msg, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: go }]);
}

/** Swipe left to reveal a Delete button. */
function SwipeRow({ children, label, onDelete }: { children: React.ReactNode; label: string; onDelete(): void }) {
  const x = useRef(new Animated.Value(0)).current;
  const open = useRef(false);
  const W = 96;
  const snap = (to: number) => { open.current = to !== 0; Animated.spring(x, { toValue: to, useNativeDriver: true, bounciness: 4 }).start(); };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_, g) => x.setValue(Math.min(0, Math.max(-W * 1.4, (open.current ? -W : 0) + g.dx))),
    onPanResponderRelease: (_, g) => snap((open.current ? -W : 0) + g.dx < -W / 2 ? -W : 0),
    onPanResponderTerminate: () => snap(open.current ? -W : 0),
  })).current;
  return (
    <View style={{ marginBottom: 8 }}>
      <Pressable onPress={() => { snap(0); onDelete(); }} style={st.swipeDelete} accessibilityRole="button" accessibilityLabel={label}>
        <Text style={st.swipeDeleteText}>{label}</Text>
      </Pressable>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}
        accessibilityActions={[{ name: 'delete', label }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'delete') onDelete(); }}>
        {children}
      </Animated.View>
    </View>
  );
}

const Tile = ({ label, onPress }: { label: string; onPress(): void }) => (
  <Pressable onPress={onPress} style={st.tile}><Text style={st.tileText}>{label}</Text></Pressable>
);

const st = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 40 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, marginTop: 8 },
  hello: { color: C.mute, fontSize: 16 },
  hero: { borderRadius: 20, paddingVertical: 24, paddingHorizontal: 16, alignItems: 'center', marginBottom: 20, borderWidth: 3, borderColor: '#5a3a1c', overflow: 'hidden' },
  heroPin: { position: 'absolute', top: 6, left: 6, right: 6, bottom: 6, borderRadius: 14, borderWidth: 1, borderColor: C.gold, opacity: 0.5 },
  logo: { width: 88, height: 88, borderRadius: 20, marginBottom: 10 },
  wordmark: { color: C.ink, fontSize: 34, fontWeight: '900', letterSpacing: -0.5 },
  wordmarkSub: { color: C.gold, fontSize: 15, fontWeight: '800', letterSpacing: 6, marginTop: 2 },
  heroDealer: { position: 'absolute', right: 6, bottom: -6 },
  credit: { color: C.ink, opacity: 0.85, fontSize: 13, fontStyle: 'italic', textAlign: 'center', marginTop: 12, marginBottom: 54, paddingHorizontal: 20 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  h2: { color: C.ink, fontSize: 20, fontWeight: '800', marginTop: 24, marginBottom: 8 },
  game: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel, borderRadius: 14, padding: 14 },
  swipeHint: { color: C.mute, fontSize: 12, marginBottom: 6 },
  swipeDelete: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 96, borderRadius: 14, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' },
  swipeDeleteText: { color: '#fff', fontWeight: '800' },
  gameName: { color: C.ink, fontSize: 17, fontWeight: '700' },
  gameSub: { color: C.mute, fontSize: 13, marginTop: 2 },
  badge: { color: '#fff', backgroundColor: C.felt, overflow: 'hidden', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontWeight: '700', fontSize: 12 },
  grid: { flexDirection: 'row', gap: 8, marginTop: 24 },
  tile: { flex: 1, backgroundColor: C.panel, borderRadius: 14, paddingVertical: 18, alignItems: 'center' },
  tileText: { color: C.ink, fontWeight: '700' },
  fine: { color: C.mute, textAlign: 'center', marginTop: 28, fontSize: 13 },
});
