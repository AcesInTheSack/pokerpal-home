import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as AppleAuthentication from 'expo-apple-authentication';
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { api, setToken } from './api';
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from './config';

export interface User { id: string; name: string; avatar_url: string | null }
interface AuthState {
  ready: boolean;
  user: User | null;
  signInApple(): Promise<void>;
  signInGoogle(): Promise<void>;
  signInDev(name: string): Promise<void>;
  signOut(): Promise<void>;
  rename(name: string): Promise<void>;
  deleteAccount(): Promise<void>;
}

const KEY = 'pokerpal.session';
const Ctx = createContext<AuthState>(null as any);
export const useAuth = () => useContext(Ctx);

if (GOOGLE_IOS_CLIENT_ID) {
  GoogleSignin.configure({ iosClientId: GOOGLE_IOS_CLIENT_ID, webClientId: GOOGLE_WEB_CLIENT_ID || undefined });
}

/**
 * No sign-up form: Sign in with Apple or Google once, and the server keeps the same player
 * (name, stats, crews) on every device signed in to that account.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    (async () => {
      // If the keychain can't be read (e.g. an unsigned simulator build), start signed out instead of hanging.
      const saved = await SecureStore.getItemAsync(KEY).catch(() => null);
      if (saved) {
        setToken(saved);
        try {
          const me = await api<{ user: User }>('/me');
          setUser(me.user);
        } catch (e: any) {
          if (e.status === 401) { await SecureStore.deleteItemAsync(KEY); setToken(null); }
          else setUser({ id: '', name: '', avatar_url: null }); // offline: keep the session, refresh later
        }
      }
      setReady(true);
    })();
  }, []);

  const finish = useCallback(async (r: { token: string; user: User }) => {
    await SecureStore.setItemAsync(KEY, r.token);
    setToken(r.token);
    setUser(r.user);
  }, []);

  const value = useMemo<AuthState>(() => ({
    ready, user,
    async signInApple() {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      const fullName = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ') || null;
      await finish(await api('/auth/apple', { method: 'POST', body: { identityToken: cred.identityToken, fullName } }));
    },
    async signInGoogle() {
      if (!GOOGLE_IOS_CLIENT_ID) throw new Error('Google sign-in is not set up in this build yet.');
      await GoogleSignin.hasPlayServices();
      const res = await GoogleSignin.signIn();
      if (!isSuccessResponse(res) || !res.data.idToken) return; // cancelled
      await finish(await api('/auth/google', { method: 'POST', body: { idToken: res.data.idToken } }));
    },
    async signInDev(name: string) {
      await finish(await api('/auth/dev', { method: 'POST', body: { name } }));
    },
    async signOut() {
      await SecureStore.deleteItemAsync(KEY);
      setToken(null);
      setUser(null);
      if (GOOGLE_IOS_CLIENT_ID) GoogleSignin.signOut().catch(() => {});
    },
    async rename(name: string) {
      const r = await api<{ user: User }>('/me', { method: 'PATCH', body: { name } });
      setUser(r.user);
    },
    async deleteAccount() {
      await api('/me', { method: 'DELETE' });
      await SecureStore.deleteItemAsync(KEY);
      setToken(null);
      setUser(null);
    },
  }), [ready, user, finish]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
