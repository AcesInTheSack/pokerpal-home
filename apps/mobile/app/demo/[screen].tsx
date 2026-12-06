import { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Table } from '../table/[code]';
import { demoRoom } from '../../src/demo';
import { DEMO } from '../../src/config';
import { Loading } from '../../src/components/ui';

/** Screenshot-only table with sample data (no server, no video). */
export default function Demo() {
  const { screen } = useLocalSearchParams<{ screen: string }>();
  useEffect(() => { ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {}); }, []);
  if (!DEMO) return <Loading />;
  return <Table room={demoRoom(String(screen))} receivedAt={Date.now()} send={() => {}} error={null} reconnecting={false} blocked={[]} setBlocked={() => {}} />;
}
