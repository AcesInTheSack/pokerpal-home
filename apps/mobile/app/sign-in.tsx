import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../src/auth';
import { Button, ErrorText } from '../src/components/ui';
import { DEV_AUTH, GOOGLE_IOS_CLIENT_ID } from '../src/config';
import { C } from '../src/theme';

export default function SignIn() {
  const { signInApple, signInGoogle, signInDev, user } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [appleOk, setAppleOk] = useState(false);
  const [devName, setDevName] = useState('');

  useEffect(() => { AppleAuthentication.isAvailableAsync().then(setAppleOk).catch(() => {}); }, []);
  useEffect(() => { if (user) router.replace((next as any) || '/'); }, [user, next, router]);

  const run = (fn: () => Promise<void>) => async () => {
    setError(null);
    try { await fn(); } catch (e: any) {
      if (e?.code === 'ERR_REQUEST_CANCELED' || e?.code === 'ERR_CANCELED') return;
      setError(e?.message ?? 'Sign-in failed');
    }
  };

  return (
    <SafeAreaView style={st.wrap}>
      <View style={st.hero}>
        <Text style={st.suits}>♠ ♥ ♦ ♣</Text>
        <Text style={st.title}>Pokerpal{'\n'}Home Game</Text>
        <Text style={st.sub}>Private poker with your friends, face to face on video. Play chips only.</Text>
      </View>
      <View style={st.buttons}>
        {Platform.OS === 'ios' && appleOk && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={14}
            style={{ height: 54, marginBottom: 10 }}
            onPress={run(signInApple)}
          />
        )}
        {!!GOOGLE_IOS_CLIENT_ID && (
          <Pressable onPress={run(signInGoogle)} style={st.google}><Text style={st.googleText}>G  Sign in with Google</Text></Pressable>
        )}
        {DEV_AUTH && (
          <View style={{ marginTop: 16 }}>
            <TextInput value={devName} onChangeText={setDevName} placeholder="Test name (dev only)" placeholderTextColor={C.mute} style={st.input} />
            <Button small kind="ghost" title="Dev sign-in" disabled={!devName.trim()} onPress={run(() => signInDev(devName.trim()))} />
          </View>
        )}
        <ErrorText>{error}</ErrorText>
        <Text style={st.fine}>No sign-up form. Your name, stats and crews follow your Apple or Google account. 18+ only.</Text>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'space-between' },
  hero: { marginTop: 40 },
  suits: { color: C.red, fontSize: 28, letterSpacing: 6, marginBottom: 12 },
  title: { color: C.ink, fontSize: 44, fontWeight: '900', letterSpacing: -1, lineHeight: 46 },
  sub: { color: C.mute, fontSize: 17, marginTop: 14, lineHeight: 23, maxWidth: 320 },
  buttons: { marginBottom: 20 },
  google: { height: 54, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  googleText: { color: '#1f1f1f', fontSize: 18, fontWeight: '600' },
  input: { backgroundColor: C.panel, color: C.ink, borderRadius: 12, padding: 12, fontSize: 16 },
  fine: { color: C.mute, fontSize: 13, textAlign: 'center', marginTop: 14, lineHeight: 18 },
});
