/**
 * In-app video for the table (LiveKit). Each seat shows that player's camera; nothing goes
 * through FaceTime. Players you blocked are hidden and silenced on your phone.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import {
  AudioSession, LiveKitRoom, VideoTrack, isTrackReference, useLocalParticipant, useRemoteParticipants, useSpeakingParticipants, useTracks,
  type TrackReference,
} from '@livekit/react-native';
import { Track } from 'livekit-client';
import { api } from './api';
import { C } from './theme';
import { VIDEO } from './config';

interface VideoState {
  available: boolean;
  status: string | null;
  tracks: Map<string, TrackReference>;
  speaking: Set<string>;
  micOn: boolean;
  camOn: boolean;
  toggleMic(): void;
  toggleCam(): void;
}

const empty: VideoState = {
  available: false, status: null, tracks: new Map(), speaking: new Set(), micOn: false, camOn: false, toggleMic() {}, toggleCam() {},
};
const Ctx = createContext<VideoState>(empty);
export const useVideo = () => useContext(Ctx);

export function VideoProvider(props: { code: string; seated: boolean; blocked: string[]; children: ReactNode }) {
  // Video paused: seats show placeholder tiles, and no camera or mic is used.
  if (!VIDEO) return <Ctx.Provider value={empty}>{props.children}</Ctx.Provider>;
  return <LiveVideo {...props} />;
}

function LiveVideo({ code, seated, blocked, children }: { code: string; seated: boolean; blocked: string[]; children: ReactNode }) {
  const [conn, setConn] = useState<{ url: string; token: string } | null>(null);
  const [status, setStatus] = useState<string | null>('Connecting video…');

  // Re-fetch when sitting down or standing up: only seated players may publish camera and mic.
  useEffect(() => {
    let live = true;
    setConn(null);
    api<{ url: string; token: string }>('/video/token', { method: 'POST', body: { code } })
      .then((r) => { if (live) { setConn(r); setStatus(null); } })
      .catch((e) => { if (live) setStatus(e.status === 503 ? 'Video is not set up on the server yet' : 'Video unavailable'); });
    return () => { live = false; };
  }, [code, seated]);

  useEffect(() => {
    AudioSession.startAudioSession();
    return () => { AudioSession.stopAudioSession(); };
  }, []);

  if (!conn) return <Ctx.Provider value={{ ...empty, status }}>{children}</Ctx.Provider>;
  return (
    <LiveKitRoom
      serverUrl={conn.url}
      token={conn.token}
      connect
      audio={seated}
      video={seated ? { facingMode: 'user', resolution: { width: 320, height: 240, frameRate: 15 } } : false}
      options={{ adaptiveStream: true, dynacast: true }}
      onDisconnected={() => setStatus('Video reconnecting…')}
      onConnected={() => setStatus(null)}
    >
      <Inner status={status} blocked={blocked}>{children}</Inner>
    </LiveKitRoom>
  );
}

function Inner({ children, status, blocked }: { children: ReactNode; status: string | null; blocked: string[] }) {
  const cams = useTracks([Track.Source.Camera]);
  const remotes = useRemoteParticipants();
  const speakingList = useSpeakingParticipants();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();

  useEffect(() => {
    for (const p of remotes) p.setVolume(blocked.includes(p.identity) ? 0 : 1);
  }, [remotes, blocked]);

  const value = useMemo<VideoState>(() => {
    const tracks = new Map<string, TrackReference>();
    for (const t of cams) {
      if (isTrackReference(t) && !t.publication.isMuted && !blocked.includes(t.participant.identity)) tracks.set(t.participant.identity, t);
    }
    return {
      available: true, status, tracks,
      speaking: new Set(speakingList.map((p) => p.identity)),
      micOn: isMicrophoneEnabled, camOn: isCameraEnabled,
      toggleMic: () => { localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled).catch(() => {}); },
      toggleCam: () => { localParticipant.setCameraEnabled(!isCameraEnabled).catch(() => {}); },
    };
  }, [cams, speakingList, isMicrophoneEnabled, isCameraEnabled, localParticipant, status, blocked]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** A player's camera, or their initials when the camera is off. `still` never shows the camera. */
export function SeatVideo({ userId, name, isMe, isBot, style, still }: { userId: string; name: string; isMe: boolean; isBot?: boolean; style: ViewStyle; still?: boolean }) {
  const { tracks } = useVideo();
  const ref = still ? undefined : tracks.get(userId);
  if (ref) return <VideoTrack trackRef={ref} style={style} objectFit="cover" mirror={isMe} />;
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <View style={[style, { backgroundColor: isBot ? '#23384a' : '#1d4a37', alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: C.ink, fontWeight: '800', fontSize: isBot ? 24 : 20 }}>{isBot ? '🤖' : initials || '?'}</Text>
    </View>
  );
}

/** Height of the camera strip along the bottom of the table screen. */
export const VIDEO_STRIP_H = VIDEO ? 104 : 0;

/**
 * Everyone's camera in a row along the bottom of the screen, you first. People with their camera
 * off show initials; bots aren't here (they have no camera). Blocked players are left out.
 */
export function VideoStrip({ people, me, blocked }: { people: { userId: string; name: string }[]; me: string; blocked: string[] }) {
  const { speaking, status } = useVideo();
  if (!VIDEO) return null;
  const list = [...people.filter((p) => p.userId === me), ...people.filter((p) => p.userId !== me && !blocked.includes(p.userId))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ height: VIDEO_STRIP_H, flexGrow: 0 }} contentContainerStyle={vs.row}>
      {list.length === 0 && <Text style={vs.note}>{status ?? 'Cameras show here'}</Text>}
      {list.map((p) => (
        <View key={p.userId} style={[vs.tile, speaking.has(p.userId) && vs.speaking]}>
          <SeatVideo userId={p.userId} name={p.name} isMe={p.userId === me} style={StyleSheet.absoluteFill as ViewStyle} />
          <Text style={vs.name} numberOfLines={1}>{p.userId === me ? 'You' : p.name}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const vs = StyleSheet.create({
  row: { paddingHorizontal: 8, gap: 6, alignItems: 'center' },
  tile: { width: 72, height: 96, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: '#1d4a37' },
  speaking: { borderColor: '#e8b931' },
  name: { position: 'absolute', left: 0, right: 0, bottom: 0, color: '#fff', fontSize: 11, fontWeight: '800', textAlign: 'center', backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 2 },
  note: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontStyle: 'italic' },
});
