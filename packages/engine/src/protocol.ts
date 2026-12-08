import type { Hint } from './advice';
/** Types shared by the game server and the iOS app. */
import type { Card } from './cards';
import type { Action, GameType, HandEvent, HandView } from './hand';

export type GameMode = 'points' | 'tournament';
/** What happens to a player who is missing when a saved game resumes. */
export type AbsentPolicy = 'blindOut' | 'freeze';

export interface RoomSettings {
  name: string;
  gameType: GameType;
  mode: GameMode;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  maxSeats: number; // 2-9
  actionSeconds: number;
  absentPolicy: AbsentPolicy;
  /** Points mode: allow rebuys when a stack runs out. */
  allowRebuys: boolean;
  /** Tournament: minutes per blind level. */
  levelMinutes: number;
  /** Deal the next hand automatically. When false, the host presses Deal each hand. */
  autoDeal: boolean;
  /** After a showdown, wait for the host to press Next hand, so everyone can see what was played. */
  hostNextHand: boolean;
  /** Practice hints and a full card reveal, only while you are the one person at a table of bots. */
  practice: boolean;
}

export const DEFAULT_SETTINGS: RoomSettings = {
  name: 'Home Game',
  gameType: 'NLHE',
  mode: 'points',
  smallBlind: 5,
  bigBlind: 10,
  startingStack: 1000,
  maxSeats: 9,
  actionSeconds: 30,
  absentPolicy: 'blindOut',
  allowRebuys: true,
  levelMinutes: 15,
  autoDeal: true,
  hostNextHand: true,
  practice: true,
};

export const GAME_NAMES: Record<GameType, string> = {
  NLHE: "No-Limit Hold'em",
  LHE: "Limit Hold'em",
  PINEAPPLE: 'No-Limit Pineapple',
  CRAZY_PINEAPPLE: 'Crazy Pineapple',
};

export type RoomStatus = 'lobby' | 'running' | 'paused' | 'finished';

export interface SeatView {
  seat: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  stack: number;
  connected: boolean;
  /** A computer player the host added, and its playing style. */
  isBot: boolean;
  botStyle: 'aggressive' | 'cautious' | 'loose' | null;
  sittingOut: boolean;
  /** Absent at resume under the freeze policy: not dealt in, no blinds. */
  frozen: boolean;
  busted: boolean;
  buyIns: number;
  finishPlace: number | null;
}

/** The hand that just finished, as everyone at the table may see it: the board, the actions,
 *  and only the cards that were shown at showdown (never folded or mucked cards). */
export interface LastHandView {
  handNo: number;
  gameType: GameType;
  smallBlind: number;
  bigBlind: number;
  buttonSeat: number;
  board: Card[];
  players: { seat: number; playerId: string; name: string; startStack: number; net: number; shown: Card[] | null; handName: string | null }[];
  pots: { amount: number; winners: string[]; hand?: string; returned?: boolean }[];
  log: HandEvent[];
  showdown: boolean;
  /** Your own cards in that hand (only ever yours), for the after-hand summary. */
  mine?: Card[] | null;
  /** Practice mode: every hand is turned up afterwards. */
  revealed?: boolean;
}

export interface BlindLevel { level: number; smallBlind: number; bigBlind: number }

export interface RoomView {
  id: string;
  code: string;
  hostId: string;
  settings: RoomSettings;
  status: RoomStatus;
  pausePending: boolean;
  seats: SeatView[];
  /** Signed-in users here without a seat (watching). */
  watchers: { userId: string; name: string }[];
  hand: HandView | null;
  handNo: number;
  /** Epoch ms when the current player's clock runs out. */
  actionDeadline: number | null;
  discardDeadline: number | null;
  /** Epoch ms when the next hand deals (auto-deal). */
  nextHandAt: number | null;
  /** Name of the player who held the deal to look at the last hand. */
  heldBy: string | null;
  /** The last hand went to showdown and the next deal waits for the host's Next hand button. */
  waitingForHost: boolean;
  /** Practice mode is on: you are the only person at the table and every other seat is a bot. */
  practiceActive: boolean;
  /** Practice mode only: the suggested action when it is your turn. Never sent when another person is seated. */
  hint: Hint | null;
  blinds: { smallBlind: number; bigBlind: number; level: number; msLeftInLevel: number | null; next: BlindLevel | null };
  standings: { userId: string; name: string; place: number }[] | null;
  lastHand: LastHandView | null;
  you: { userId: string; seat: number | null; isHost: boolean };
  crewId: string | null;
}

export type ClientMessage =
  | { t: 'sit'; seat?: number }
  | { t: 'stand' }
  | { t: 'start' }
  | { t: 'deal' }
  | { t: 'act'; action: Action }
  | { t: 'discard'; card: Card }
  | { t: 'pause' }
  | { t: 'resume' }
  | { t: 'end' }
  | { t: 'rebuy' }
  | { t: 'sitOut' }
  | { t: 'sitIn' }
  | { t: 'kick'; userId: string }
  | { t: 'moveSeat'; userId: string; seat: number }
  | { t: 'shuffleSeats' }
  | { t: 'addBot'; style: 'aggressive' | 'cautious' | 'loose'; seat?: number }
  | { t: 'removeBot'; userId: string }
  | { t: 'hold' }
  | { t: 'show' }
  | { t: 'settings'; settings: Partial<RoomSettings> }
  | { t: 'ping' };

export type ServerMessage =
  | { t: 'state'; room: RoomView }
  | { t: 'error'; message: string }
  | { t: 'kicked' }
  | { t: 'pong' };

export interface PlayerStatsSummary {
  hands: number;
  vpip: number; // %
  pfr: number; // % (raise %)
  fold: number; // % of hands folded
  sawFlop: number; // %
  showdown: number; // % of hands reaching showdown
  showdownWon: number; // % of showdowns won
  won: number; // hands won
  netPoints: number;
  games: number;
}
