import type { ExpoConfig } from 'expo/config';

// Everything account-specific comes from environment variables (see .env.example), so nothing secret is committed.
const env = process.env;
const bundleId = env.IOS_BUNDLE_ID ?? 'com.acesinthesack.pokerpalhomegame';
const linkHost = env.LINK_HOST ?? 'play.pokerpal.app';
const googleIosClientId = env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
// Google sign-in on iOS needs the reversed iOS client ID as a URL scheme.
const googleScheme = googleIosClientId
  ? googleIosClientId.split('.').reverse().join('.')
  : 'com.googleusercontent.apps.replace-me';

const config: ExpoConfig = {
  name: 'Pokerpal Home Game',
  slug: 'pokerpal-home-game',
  scheme: 'pokerpal',
  version: '1.0.0',
  // Upright only: the table is laid out for a phone held in portrait.
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  ios: {
    bundleIdentifier: bundleId,
    // CI passes the workflow run number so every TestFlight upload gets a new build number.
    buildNumber: env.BUILD_NUMBER ?? '1',
    supportsTablet: true,
    // Portrait-only on iPad needs full screen (no Split View).
    requireFullScreen: true,
    usesAppleSignIn: true,
    associatedDomains: [`applinks:${linkHost}`],
    infoPlist: {
      NSCameraUsageDescription: 'Your camera shows your face to the friends at your table.',
      NSMicrophoneUsageDescription: 'Your microphone lets you talk with the friends at your table.',
      UIBackgroundModes: ['audio', 'voip'],
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    // iOS ships first; this keeps the codebase ready for Google Play later.
    package: bundleId,
    adaptiveIcon: {
      backgroundColor: '#1E5B3A',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    permissions: ['CAMERA', 'RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS'],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-apple-authentication',
    ['@react-native-google-signin/google-signin', { iosUrlScheme: googleScheme }],
    '@livekit/react-native-expo-plugin',
    '@config-plugins/react-native-webrtc',
  ],
  experiments: { typedRoutes: false },
  extra: {
    apiUrl: env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080',
    linkHost,
    googleIosClientId,
    googleWebClientId: env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
    devAuth: env.EXPO_PUBLIC_DEV_AUTH === '1',
    demo: env.EXPO_PUBLIC_DEMO === '1',
    // Live video is paused while the core game is polished; set EXPO_PUBLIC_VIDEO=1 to turn it back on.
    video: env.EXPO_PUBLIC_VIDEO === '1',
    eas: env.EAS_PROJECT_ID ? { projectId: env.EAS_PROJECT_ID } : undefined,
  },
};

export default config;
