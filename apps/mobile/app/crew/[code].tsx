import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../src/api';
import { Button, ErrorText, Loading } from '../../src/components/ui';

/** Where crew invite links land. */
export default function CrewLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ id: string }>('/crews/join', { method: 'POST', body: { inviteCode: code } })
      .then((c) => router.replace(`/crews/${c.id}`)).catch((e) => setError(e.message));
  }, [code, router]);
  if (!error) return <Loading />;
  return <View style={{ padding: 20 }}><ErrorText>{error}</ErrorText><Button title="Home" onPress={() => router.replace('/')} /></View>;
}
