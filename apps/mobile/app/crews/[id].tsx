import { useEffect, useState } from 'react';
import { ScrollView, Share, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../src/api';
import { Button, H1, H2, Loading, P } from '../../src/components/ui';
import { st } from '../stats';
import { chips } from '../../src/theme';

export default function Crew() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [crew, setCrew] = useState<any>(null);
  useEffect(() => { api(`/crews/${id}`).then(setCrew).catch(() => {}); }, [id]);
  if (!crew) return <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <H1>{crew.name}</H1>
      <P mute>Invite code {crew.inviteCode}</P>
      <Button title="Invite to crew" kind="secondary" onPress={() => Share.share({ message: `Join my Pokerpal crew "${crew.name}": ${crew.inviteLink} (code ${crew.inviteCode})` })} />
      <Button title="Host a game" onPress={() => router.push('/host')} />
      <H2>Leaderboard</H2>
      {crew.leaderboard.length === 0 && <P mute>No finished Points games yet.</P>}
      {crew.leaderboard.map((r: any, i: number) => (
        <View key={r.userId} style={st.row}>
          <Text style={st.k}>{i + 1}. {r.name} <Text style={st.hint}>({r.games} games)</Text></Text>
          <Text style={st.v}>{r.net >= 0 ? '+' : ''}{chips(r.net)}</Text>
        </View>
      ))}
      <H2>Members</H2>
      {crew.members.map((m: any) => <Text key={m.userId} style={[st.k, { paddingVertical: 6 }]}>{m.name}</Text>)}
      <Button title="Leave crew" kind="ghost" onPress={async () => { await api(`/crews/${id}/members/me`, { method: 'DELETE' }); router.back(); }} />
    </ScrollView>
  );
}
