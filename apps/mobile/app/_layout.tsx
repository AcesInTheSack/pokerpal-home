import { registerGlobals, setupIOSAudioManagement } from '@livekit/react-native';
import { setAudioModeAsync } from 'expo-audio';
import { useEffect, useRef } from 'react';
import { Platform, Settings } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth';
import { Loading } from '../src/components/ui';
import { C } from '../src/theme';
import { DEMO } from '../src/config';

registerGlobals();
// Let Apple Music (or any app) keep playing in your headset: the video call and game sounds mix in
// and turn the music down a little while people talk, instead of stopping it.
if (Platform.OS === 'ios') {
  const mix = ['mixWithOthers', 'duckOthers', 'allowBluetooth', 'allowBluetoothA2DP', 'defaultToSpeaker'] as const;
  try {
    setupIOSAudioManagement(true, {
      recording: { audioCategory: 'playAndRecord', audioCategoryOptions: [...mix], audioMode: 'videoChat' },
      recordingWithoutVoiceProcessing: { audioCategory: 'playAndRecord', audioCategoryOptions: [...mix], audioMode: 'default' },
      playout: { audioCategory: 'playback', audioCategoryOptions: ['mixWithOthers', 'duckOthers'], audioMode: 'default' },
    });
  } catch { /* fall back to the default audio session */ }
}
setAudioModeAsync({ interruptionMode: 'duckOthers', playsInSilentMode: false }).catch(() => {});

function Gate() {
  const { ready, user } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  // Screenshot builds only: CI launches with `-demoScreen <name>`, which iOS puts in user defaults
  // (a deep link would stop at iOS's "Open in…?" prompt). Sample tables need no sign-in.
  const demoScreen = useRef<string | null>(DEMO && Platform.OS === 'ios' ? (Settings.get('demoScreen') as string | null) ?? null : null);
  const demoMode = useRef(demoScreen.current !== null).current;
  useEffect(() => {
    if (demoScreen.current) {
      const screen = demoScreen.current;
      demoScreen.current = null;
      router.replace(`/demo/${screen}`);
      return;
    }
    if (!ready) return;
    if (segments[0] === 'demo' || demoMode) return; // screenshot-only sample tables
    const onSignIn = segments[0] === 'sign-in';
    if (!user && !onSignIn) {
      // Keep where an invite link was heading, so signing in drops you straight into the game.
      const next = '/' + segments.join('/');
      router.replace({ pathname: '/sign-in', params: next !== '/' ? { next } : {} });
    } else if (user && onSignIn) router.replace('/');
  }, [ready, user, segments, router, demoMode]);
  if (!ready && !demoMode && !(DEMO && segments[0] === 'demo')) return <Loading />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: C.bg }, headerTintColor: C.ink, headerTitleStyle: { fontWeight: '800' },
        contentStyle: { backgroundColor: C.bg }, headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Pokerpal Home Game', headerShown: false }} />
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      <Stack.Screen name="table/[code]" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="host" options={{ title: 'Host a game' }} />
      <Stack.Screen name="join/index" options={{ title: 'Join a game' }} />
      <Stack.Screen name="join/[code]" options={{ title: 'Join' }} />
      <Stack.Screen name="stats" options={{ title: 'My stats' }} />
      <Stack.Screen name="history" options={{ title: 'Hand history' }} />
      <Stack.Screen name="crews/index" options={{ title: 'Crews' }} />
      <Stack.Screen name="crews/[id]" options={{ title: 'Crew' }} />
      <Stack.Screen name="crew/[code]" options={{ title: 'Join crew' }} />
      <Stack.Screen name="settings" options={{ title: 'Account' }} />
      <Stack.Screen name="demo/[screen]" options={{ headerShown: false, animation: 'none' }} />
    </Stack>
  );
}

export default function Root() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
