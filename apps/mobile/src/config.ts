import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, any>;
export const API_URL: string = (extra.apiUrl ?? 'http://localhost:8080').replace(/\/$/, '');
export const WS_URL = API_URL.replace(/^http/, 'ws') + '/ws';
export const LINK_HOST: string = extra.linkHost ?? 'play.pokerpal.app';
export const GOOGLE_IOS_CLIENT_ID: string = extra.googleIosClientId ?? '';
export const GOOGLE_WEB_CLIENT_ID: string = extra.googleWebClientId ?? '';
export const DEV_AUTH: boolean = !!extra.devAuth;
/** Screenshot builds only: enables pokerpal://demo/<screen> with sample tables. */
export const DEMO: boolean = !!extra.demo;
/** Live video at the table. Off for now (placeholder tiles); the LiveKit code and server setup stay in place. */
export const VIDEO: boolean = !!extra.video;
