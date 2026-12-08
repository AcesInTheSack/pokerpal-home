import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { DEFAULT_SETTINGS, type GameMode, type GameType, type RoomSettings } from '@pokerpal/engine';
import { api } from '../src/api';
import { Button, ErrorText, Field, Segmented, s as ui } from '../src/components/ui';
import { C } from '../src/theme';
import { BlindSchedule, blindSummary } from '../src/components/BlindSchedule';
import { setPref, usePrefs } from '../src/prefs';

const BLINDS: [number, number][] = [[1, 2], [5, 10], [10, 20], [25, 50], [50, 100]];

export default function Host() {
  const router = useRouter();
  const [st, setSt] = useState<RoomSettings>({ ...DEFAULT_SETTINGS });
  const prefs = usePrefs();
  const [crews, setCrews] = useState<{ id: string; name: string }[]>([]);
  const [crewId, setCrewId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [showLevels, setShowLevels] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof RoomSettings>(k: K, v: RoomSettings[K]) => setSt((p) => ({ ...p, [k]: v }));

  useEffect(() => { api('/crews').then(setCrews).catch(() => {}); }, []);

  const create = async () => {
    setBusy(true); setError(null);
    try {
      const g = await api<{ code: string }>('/games', { method: 'POST', body: { settings: st, crewId: crewId || null } });
      router.replace(`/table/${g.code}`);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }}>
      <Field label="Game name" value={st.name} onChangeText={(v) => set('name', v)} maxLength={40} />
      <Segmented<GameType> label="Game" value={st.gameType} onChange={(v) => set('gameType', v)} options={[
        { value: 'NLHE', label: "No-Limit Hold'em" }, { value: 'LHE', label: "Limit Hold'em" },
        { value: 'PINEAPPLE', label: 'Pineapple' }, { value: 'CRAZY_PINEAPPLE', label: 'Crazy Pineapple' },
      ]} />
      {(st.gameType === 'PINEAPPLE' || st.gameType === 'CRAZY_PINEAPPLE') && (
        <Text style={{ color: C.mute, marginTop: -6, marginBottom: 12 }}>
          {st.gameType === 'PINEAPPLE' ? 'Three hole cards; everyone throws one away before the first betting round.' : 'Three hole cards; keep all three through the flop betting, then throw one away before the turn.'}
        </Text>
      )}
      <Segmented<GameMode> label="Mode" value={st.mode} onChange={(v) => set('mode', v)} options={[
        { value: 'points', label: 'Points (cash style)' }, { value: 'tournament', label: 'Tournament' },
      ]} />
      <Segmented<string> label={st.mode === 'tournament' ? 'Starting blinds' : 'Blinds'} value={`${st.smallBlind}/${st.bigBlind}`}
        onChange={(v) => { const [a, b] = v.split('/').map(Number); setSt((p) => ({ ...p, smallBlind: a, bigBlind: b })); }}
        options={BLINDS.map(([a, b]) => ({ value: `${a}/${b}`, label: `${a}/${b}` }))} />
      <Segmented<number> label="Starting chips" value={st.startingStack} onChange={(v) => set('startingStack', v)}
        options={[500, 1000, 2000, 5000, 10000].map((v) => ({ value: v, label: v.toLocaleString() }))} />
      <Segmented<number> label="Seats" value={st.maxSeats} onChange={(v) => set('maxSeats', v)}
        options={[2, 4, 6, 8, 9].map((v) => ({ value: v, label: String(v) }))} />
      {st.mode === 'tournament' ? (
        <>
        <Segmented<number> label="Blind level length" value={st.levelMinutes} onChange={(v) => set('levelMinutes', v)}
          options={[5, 10, 15, 20, 30].map((v) => ({ value: v, label: `${v} min` }))} />
        <Pressable onPress={() => setShowLevels((v) => !v)} style={{ marginTop: -6, marginBottom: 12 }} accessibilityRole="button">
          <Text style={{ color: C.mute }}>{blindSummary(st.smallBlind, st.bigBlind, st.levelMinutes)}</Text>
          <Text style={{ color: C.gold, fontWeight: '700', marginTop: 4 }}>{showLevels ? 'Hide blind schedule' : 'See full blind schedule'}</Text>
        </Pressable>
        {showLevels && <View style={{ marginBottom: 14 }}><BlindSchedule smallBlind={st.smallBlind} bigBlind={st.bigBlind} levelMinutes={st.levelMinutes} /></View>}
        </>
      ) : (
        <Row label="Allow rebuys" value={st.allowRebuys} onChange={(v) => set('allowRebuys', v)} />
      )}
      <Segmented<number> label="Action timer" value={st.actionSeconds} onChange={(v) => set('actionSeconds', v)}
        options={[15, 30, 45, 60].map((v) => ({ value: v, label: `${v}s` }))} />
      <Segmented<string> label="When a saved game resumes, absent players…" value={st.absentPolicy} onChange={(v) => set('absentPolicy', v as any)}
        options={[{ value: 'blindOut', label: 'Blind out (default)' }, { value: 'freeze', label: 'Freeze their stack' }]} />
      <Row label="Deal hands automatically" value={st.autoDeal} onChange={(v) => set('autoDeal', v)} />
      <Row label="After a showdown, wait for my Next hand" value={st.hostNextHand !== false} onChange={(v) => set('hostNextHand', v)} />
      <Row label="Practice mode: hints and every hand turned up, only when you play alone against bots" value={st.practice !== false} onChange={(v) => set('practice', v)} />
      <Row label="Cheer sound when I win a hand (this phone)" value={prefs.cheer} onChange={(v) => setPref('cheer', v)} />
      {crews.length > 0 && (
        <Segmented<string> label="Crew (for the leaderboard)" value={crewId} onChange={setCrewId}
          options={[{ value: '', label: 'None' }, ...crews.map((c) => ({ value: c.id, label: c.name }))]} />
      )}
      <ErrorText>{error}</ErrorText>
      <Button title={busy ? 'Creating…' : 'Create game'} onPress={create} disabled={busy} />
      <Text style={{ color: C.mute, fontSize: 13, textAlign: 'center' }}>You'll get a code and an invite link to text your friends.</Text>
    </ScrollView>
  );
}

const Row = ({ label, value, onChange }: { label: string; value: boolean; onChange(v: boolean): void }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
    <Text style={[ui.label, { marginBottom: 0 }]}>{label}</Text>
    <Switch value={value} onValueChange={onChange} trackColor={{ true: C.felt }} />
  </View>
);
