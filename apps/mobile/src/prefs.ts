/**
 * This phone's own preferences (not shared with the table): cheer sound, turn buzz,
 * after-hand summary and "Did you know" cards. Saved on the device.
 */
import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

export interface Prefs {
  /** Cheer when a hand is won. */
  cheer: boolean;
  /** Card sounds: a snap when the flop comes out, a beep on the turn and on the river. */
  cardSounds: boolean;
  /** One light buzz when it becomes your turn. */
  buzz: boolean;
  /** Open a summary of each hand when it ends: cards, odds street by street, who won. */
  summary: boolean;
  /** After you fold: a "Did you know" card about the hand you threw away. */
  didYouKnow: boolean;
}

const DEFAULTS: Prefs = { cheer: true, cardSounds: true, buzz: true, summary: false, didYouKnow: true };
const KEY = 'pokerpal.prefs';
let current: Prefs = { ...DEFAULTS };
let loaded = false;
const listeners = new Set<(p: Prefs) => void>();

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (raw) current = { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* first run, or storage unavailable: defaults */ }
  for (const l of listeners) l(current);
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  current = { ...current, [key]: value };
  for (const l of listeners) l(current);
  SecureStore.setItemAsync(KEY, JSON.stringify(current)).catch(() => {});
}

export function usePrefs(): Prefs {
  const [p, setP] = useState(current);
  useEffect(() => {
    listeners.add(setP);
    load();
    setP(current);
    return () => { listeners.delete(setP); };
  }, []);
  return p;
}
