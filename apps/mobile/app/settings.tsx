import { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { api } from '../src/api';
import { useAuth } from '../src/auth';
import { Button, ErrorText, Field, H2, P } from '../src/components/ui';
import { C } from '../src/theme';
import { setPref, usePrefs, type Prefs } from '../src/prefs';

export default function Settings() {
  const { user, rename, signOut, deleteAccount } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [blocked, setBlocked] = useState<{ userId: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const prefs = usePrefs();
  useEffect(() => { api('/blocks').then(setBlocked).catch(() => {}); }, []);
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <Field label="Nickname (what everyone sees at the table, on leaderboards and in stats)" value={name} onChangeText={(v) => { setName(v); setSaved(false); }} maxLength={24} />
      <Button small title={saved ? 'Saved' : 'Save nickname'} kind="secondary" disabled={!name.trim() || name === user?.name}
        onPress={async () => { try { await rename(name.trim()); setSaved(true); } catch (e: any) { setError(e.message); } }} />
      <ErrorText>{error}</ErrorText>
      <H2>At the table</H2>
      {([['cheer', 'Cheer when I win a hand'], ['cardSounds', 'Card sounds (flop, turn, river)'], ['buzz', 'Buzz on my turn and on the flop'], ['summary', 'Hand summary after each hand'], ['didYouKnow', '"Did you know" after I fold']] as [keyof Prefs, string][]).map(([k, label]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ color: C.ink, fontSize: 16, flex: 1 }}>{label}</Text>
          <Switch value={prefs[k]} onValueChange={(v) => setPref(k, v)} trackColor={{ true: C.felt }} />
        </View>
      ))}
      <H2>Blocked players</H2>
      {blocked.length === 0 && <P mute>Nobody. Tap a player at the table to block them.</P>}
      {blocked.map((b) => (
        <View key={b.userId} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: C.ink, fontSize: 16 }}>{b.name}</Text>
          <Button small kind="ghost" title="Unblock" onPress={async () => { await api(`/blocks/${b.userId}`, { method: 'DELETE' }); setBlocked(blocked.filter((x) => x.userId !== b.userId)); }} />
        </View>
      ))}
      <H2>About</H2>
      <P mute>Pokerpal Home Game is for private games among friends, with play chips only. Chips have no cash value and can't be bought, sold or cashed out. 18+.</P>
      <Button title="Sign out" kind="ghost" onPress={signOut} />
      <Button title="Delete my account" kind="danger" onPress={() => Alert.alert('Delete your account?', 'This removes your profile, stats, hand history and crews for good.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteAccount().catch((e) => setError(e.message)) },
      ])} />
    </ScrollView>
  );
}
