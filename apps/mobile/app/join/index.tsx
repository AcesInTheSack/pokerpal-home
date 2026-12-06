import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/api';
import { Button, ErrorText, Field, P } from '../../src/components/ui';

export default function Join() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setError(null);
    const c = code.trim().toUpperCase();
    try { await api(`/games/${c}`); router.replace(`/table/${c}`); } catch (e: any) { setError(e.message); }
  };
  return (
    <View style={{ padding: 20 }}>
      <P mute>Enter the code your host sent you, or just tap their invite link.</P>
      <Field label="Game code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={8}
        placeholder="ABC123" style={{ fontSize: 28, letterSpacing: 6, textAlign: 'center' }} onSubmitEditing={go} />
      <ErrorText>{error}</ErrorText>
      <Button title="Join" onPress={go} disabled={code.trim().length < 4} />
    </View>
  );
}
