import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { GAME_NAMES, type HandHistory } from '@pokerpal/engine';
import { api } from '../src/api';
import { useAuth } from '../src/auth';
import { Card } from '../src/components/Card';
import { P } from '../src/components/ui';
import { C, chips } from '../src/theme';

interface Row { id: string; handNo: number; createdAt: number; net: number; history: HandHistory }

export default function History() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { api<Row[]>('/hands?limit=100').then(setRows).catch(() => setRows([])); }, []);
  return (
    <FlatList
      data={rows ?? []}
      keyExtractor={(r) => r.id}
      contentContainerStyle={{ padding: 16 }}
      ListEmptyComponent={rows ? <P mute>No hands yet. Your last 100 hands show up here.</P> : undefined}
      renderItem={({ item }) => {
        const h = item.history;
        const me = h.players.find((p) => p.playerId === user?.id);
        const names: Record<string, string> = {};
        return (
          <Pressable onPress={() => setOpen(open === item.id ? null : item.id)} style={{ backgroundColor: C.panel, borderRadius: 12, padding: 12, marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', marginRight: 10 }}>{(me?.kept ?? []).map((c) => <Card key={c} card={c} w={26} style={{ marginRight: 2 }} />)}</View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontWeight: '700' }}>Hand #{h.handNo} · {GAME_NAMES[h.gameType]}</Text>
                <Text style={{ color: C.mute, fontSize: 12 }}>{new Date(item.createdAt).toLocaleString()} · blinds {h.smallBlind}/{h.bigBlind}</Text>
              </View>
              <Text style={{ color: item.net > 0 ? '#7be3a3' : item.net < 0 ? '#ff8f87' : C.mute, fontWeight: '800' }}>{item.net > 0 ? '+' : ''}{chips(item.net)}</Text>
            </View>
            {open === item.id && (
              <View style={{ marginTop: 10 }}>
                <View style={{ flexDirection: 'row', marginBottom: 6 }}>{h.board.map((c) => <Card key={c} card={c} w={26} style={{ marginRight: 2 }} />)}</View>
                {h.log.map((e, i) => <Text key={i} style={{ color: C.mute, fontSize: 12 }}>{describeEvent(e, h, user?.id ?? '', names)}</Text>)}
              </View>
            )}
          </Pressable>
        );
      }}
    />
  );
}

function describeEvent(e: HandHistory['log'][number], h: HandHistory, me: string, _n: Record<string, string>) {
  const who = (id: string) => (id === me ? 'You' : `Seat ${(h.players.find((p) => p.playerId === id)?.seat ?? 0) + 1}`);
  switch (e.t) {
    case 'post': return `${who(e.playerId)} post ${e.blind} ${e.amount}`;
    case 'deal': return e.street === 'hole' ? 'Cards dealt' : `${e.street[0].toUpperCase() + e.street.slice(1)}: ${(e.cards ?? []).join(' ')}`;
    case 'action': return `${who(e.playerId)} ${e.type}${e.amount ? ` ${e.amount}` : ''}`;
    case 'discard': return `${who(e.playerId)} discard`;
    case 'show': return `${who(e.playerId)} show ${e.cards.join(' ')} (${e.hand})`;
    case 'award': return e.returned ? `${e.amount} returned to ${e.playerIds.map(who).join(', ')}` : `${e.playerIds.map(who).join(' & ')} win ${e.amount}${e.hand ? ` with ${e.hand}` : ''}`;
  }
}
