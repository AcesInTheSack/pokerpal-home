import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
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
            <Text style={st.hello}>Hi {user?.name || 'there'}</Text>
            <Text style={st.brand}>Pokerpal Home Game</Text>
          </View>
          <Pressable onPress={() => router.push('/settings')} style={st.avatar} accessibilityLabel="Account">
            <Text style={st.avatarText}>{(user?.name || '?')[0]?.toUpperCase()}</Text>
          </Pressable>
        </View>

        <Button title="Host a game" onPress={() => router.push('/host')} style={{ paddingVertical: 20 }} />
        <Button title="Join a game" kind="secondary" onPress={() => router.push('/join')} style={{ paddingVertical: 20 }} />

        {games.length > 0 && <Text style={st.h2}>Your games</Text>}
        {games.map((g) => (
          <Pressable key={g.id} onPress={() => router.push(`/table/${g.code}`)} style={st.game}>
            <View style={{ flex: 1 }}>
              <Text style={st.gameName}>{g.settings.name}{g.isHost ? '  ★' : ''}</Text>
              <Text style={st.gameSub}>{GAME_NAMES[g.settings.gameType]} · {g.settings.mode === 'tournament' ? 'Tournament' : 'Points'} · {g.code}</Text>
            </View>
            <Text style={[st.badge, g.status === 'paused' && { backgroundColor: C.gold, color: C.bg }]}>
              {g.status === 'paused' ? 'Paused' : g.status === 'lobby' ? 'Lobby' : 'Live'}
            </Text>
          </Pressable>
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

const Tile = ({ label, onPress }: { label: string; onPress(): void }) => (
  <Pressable onPress={onPress} style={st.tile}><Text style={st.tileText}>{label}</Text></Pressable>
);

const st = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 40 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, marginTop: 8 },
  hello: { color: C.mute, fontSize: 16 },
  brand: { color: C.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  h2: { color: C.ink, fontSize: 20, fontWeight: '800', marginTop: 24, marginBottom: 8 },
  game: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel, borderRadius: 14, padding: 14, marginBottom: 8 },
  gameName: { color: C.ink, fontSize: 17, fontWeight: '700' },
  gameSub: { color: C.mute, fontSize: 13, marginTop: 2 },
  badge: { color: '#fff', backgroundColor: C.felt, overflow: 'hidden', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontWeight: '700', fontSize: 12 },
  grid: { flexDirection: 'row', gap: 8, marginTop: 24 },
  tile: { flex: 1, backgroundColor: C.panel, borderRadius: 14, paddingVertical: 18, alignItems: 'center' },
  tileText: { color: C.ink, fontWeight: '700' },
  fine: { color: C.mute, textAlign: 'center', marginTop: 28, fontSize: 13 },
});
