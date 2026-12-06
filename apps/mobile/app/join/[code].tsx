import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GAME_NAMES } from '@pokerpal/engine';
import { api } from '../../src/api';
import { Button, ErrorText, H1, Loading, P } from '../../src/components/ui';
import { chips } from '../../src/theme';

/** Where invite links land (pokerpal://join/CODE or https://<host>/join/CODE). */
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const [game, setGame] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api(`/games/${String(code).toUpperCase()}`).then(setGame).catch((e) => setError(e.message)); }, [code]);
  if (error) return <View style={{ padding: 20 }}><ErrorText>{error}</ErrorText><Button title="Home" onPress={() => router.replace('/')} /></View>;
  if (!game) return <Loading />;
  const s = game.settings;
  return (
    <View style={{ padding: 20 }}>
      <H1>{s.name}</H1>
      <P>{game.host} invited you.</P>
      <P mute>{GAME_NAMES[s.gameType as keyof typeof GAME_NAMES]} · {s.mode === 'tournament' ? 'Tournament' : 'Points'} · blinds {s.smallBlind}/{s.bigBlind} · {chips(s.startingStack)} chips · {game.seated}/{s.maxSeats} seated</P>
      <Button title="Take me to the table" onPress={() => router.replace(`/table/${game.code}`)} />
    </View>
  );
}
