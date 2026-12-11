/**
 * The House Dealer: the company squirrel in a felt-green vest, gold bow tie and dealer eyeshade.
 * Each pose peeks over a drawn table rail at the bottom of the picture, so the picture's bottom edge
 * lines up with the top of the felt.
 */
import { Image, View, type ImageStyle } from 'react-native';
import type { RoomView } from '@pokerpal/engine';

export type DealerPose = 'idle' | 'shuffle' | 'deal' | 'push' | 'cheer' | 'wince' | 'hint' | 'think';

const POSES: Record<DealerPose | 'badge', number> = {
  idle: require('../../assets/dealer/idle.png'),
  shuffle: require('../../assets/dealer/shuffle.png'),
  deal: require('../../assets/dealer/deal.png'),
  push: require('../../assets/dealer/push.png'),
  cheer: require('../../assets/dealer/cheer.png'),
  wince: require('../../assets/dealer/wince.png'),
  hint: require('../../assets/dealer/hint.png'),
  think: require('../../assets/dealer/think.png'),
  badge: require('../../assets/dealer/badge.png'),
};

/** Pose width : height (viewBox 216 x 228). */
export const DEALER_RATIO = 216 / 228;

const ALL: DealerPose[] = ['idle', 'shuffle', 'deal', 'push', 'cheer', 'wince', 'hint', 'think'];

/**
 * Every pose is loaded once and stacked; changing pose only changes which one is visible.
 * (Swapping an Image's source makes it blank for a frame, which shows as a flash.)
 */
export function Dealer({ pose, height, style }: { pose: DealerPose; height: number; style?: ImageStyle }) {
  const size = { height, width: height * DEALER_RATIO };
  return (
    <View style={[size, style]} accessible accessibilityLabel="The House Dealer">
      {ALL.map((p) => (
        <Image key={p} source={POSES[p]} fadeDuration={0} style={[size, { position: 'absolute', opacity: p === pose ? 1 : 0 }]} resizeMode="contain" accessibilityIgnoresInvertColors />
      ))}
    </View>
  );
}

/** The round head, for small spots (hint and "Did you know" cards). */
export function DealerBadge({ size = 36, style }: { size?: number; style?: ImageStyle }) {
  return <Image source={POSES.badge} style={[{ width: size, height: size }, style]} resizeMode="contain" accessibilityIgnoresInvertColors />;
}

/** What the dealer is doing for this viewer right now. */
export function dealerPose(room: RoomView, cheerOn: boolean): DealerPose {
  const h = room.hand;
  if (room.hint) return 'hint';
  if (!h) return room.nextHandAt ? 'shuffle' : 'idle';
  if (h.phase === 'complete' && h.result) {
    const mine = h.result.net[room.you.userId] ?? 0;
    if (h.result.showdown && mine <= -20 * h.bigBlind) return 'wince';
    if (cheerOn && h.totalPot >= 20 * h.bigBlind) return 'cheer';
    return 'push';
  }
  if (h.street === 'preflop' && !h.lastAction) return 'deal';
  if (h.phase === 'discard') return 'think';
  return h.toAct && h.toAct !== room.you.userId ? 'think' : 'idle';
}
