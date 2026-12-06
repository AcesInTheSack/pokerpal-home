import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { api } from '../../src/api';
import { Button, ErrorText, Field, H2, P } from '../../src/components/ui';
import { C } from '../../src/theme';

/** Crews: saved groups of regulars with their own Points leaderboard. */
export default function Crews() {
  const router = useRouter();
  const [crews, setCrews] = useState<{ id: string; name: string; members: number }[]>([]);
  const [name, setName] = useState('');
  const [invite, setInvite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { api('/crews').then(setCrews).catch(() => {}); }, []);
  useFocusEffect(load);
  const create = async () => {
    setError(null);
    try { const r = await api<{ id: string }>('/crews', { method: 'POST', body: { name } }); setName(''); router.push(`/crews/${r.id}`); } catch (e: any) { setError(e.message); }
  };
  const join = async () => {
    setError(null);
    try { const r = await api<{ id: string }>('/crews/join', { method: 'POST', body: { inviteCode: invite.trim() } }); setInvite(''); router.push(`/crews/${r.id}`); } catch (e: any) { setError(e.message); }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <P mute>Save your regular group. Host games for the crew and keep a running leaderboard.</P>
      {crews.map((c) => (
        <Pressable key={c.id} onPress={() => router.push(`/crews/${c.id}`)} style={{ backgroundColor: C.panel, borderRadius: 14, padding: 14, marginBottom: 8 }}>
          <Text style={{ color: C.ink, fontWeight: '700', fontSize: 17 }}>{c.name}</Text>
          <Text style={{ color: C.mute }}>{c.members} member{c.members === 1 ? '' : 's'}</Text>
        </Pressable>
      ))}
      <H2>New crew</H2>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Tuesday night" maxLength={40} />
      <Button title="Create crew" onPress={create} disabled={!name.trim()} />
      <H2>Join a crew</H2>
      <Field label="Crew invite code" value={invite} onChangeText={setInvite} autoCapitalize="characters" autoCorrect={false} />
      <Button title="Join crew" kind="secondary" onPress={join} disabled={invite.trim().length < 4} />
      <ErrorText>{error}</ErrorText>
    </ScrollView>
  );
}
