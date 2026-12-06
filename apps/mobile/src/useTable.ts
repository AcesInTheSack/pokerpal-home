import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { ClientMessage, RoomView, ServerMessage } from '@pokerpal/engine';
import { WS_URL } from './config';
import { getToken } from './api';

export type TableStatus = 'connecting' | 'open' | 'reconnecting' | 'kicked' | 'gone';

/**
 * Live connection to one table. Reconnects on its own (the server holds the seat), and
 * keeps a clock offset so countdowns match the server.
 */
export function useTable(code: string) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<TableStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const ws = useRef<WebSocket | null>(null);
  const retry = useRef(0);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (stopped.current) return;
    const sock = new WebSocket(`${WS_URL}?code=${encodeURIComponent(code)}&token=${encodeURIComponent(getToken() ?? '')}`);
    ws.current = sock;
    sock.onopen = () => { retry.current = 0; setStatus('open'); };
    sock.onmessage = (e) => {
      let m: ServerMessage;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'state') { setRoom(m.room); setReceivedAt(Date.now()); }
      else if (m.t === 'error') setError(m.message);
      else if (m.t === 'kicked') { stopped.current = true; setStatus('kicked'); }
    };
    sock.onclose = (e) => {
      if (ws.current !== sock) return;
      if (e.code === 4404) { stopped.current = true; setStatus('gone'); return; }
      if (e.code === 4403 || stopped.current) { stopped.current = true; setStatus((s) => (s === 'kicked' ? s : 'gone')); return; }
      setStatus('reconnecting');
      const wait = Math.min(8000, 500 * 2 ** retry.current++);
      timer.current = setTimeout(connect, wait);
    };
  }, [code]);

  useEffect(() => {
    stopped.current = false;
    connect();
    // Coming back from the background: reconnect right away instead of waiting for the backoff.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && ws.current?.readyState !== WebSocket.OPEN && !stopped.current) {
        if (timer.current) clearTimeout(timer.current);
        retry.current = 0;
        connect();
      }
    });
    return () => {
      stopped.current = true;
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
      ws.current?.close();
    };
  }, [connect]);

  const send = useCallback((m: ClientMessage) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
    else setError('Reconnecting… try again in a moment.');
  }, []);

  return { room, receivedAt, status, error, clearError: () => setError(null), send };
}

/** Re-renders every `ms` so countdowns tick. */
export function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
