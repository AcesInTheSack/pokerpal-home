export const C = {
  bg: '#0b2e1f',
  bg2: '#0f3d29',
  panel: '#12382a',
  felt: '#127046',
  feltDark: '#0b5233',
  rail: '#3b2414',
  ink: '#f2f7f3',
  mute: '#a9c2b2',
  red: '#d6332b',
  gold: '#e8b931',
  card: '#fbfbf8',
  line: 'rgba(255,255,255,0.14)',
};
export const suitColor = (s: string) => (s === 'h' || s === 'd' ? '#d6332b' : '#151a17');
export const SUIT_GLYPH: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const rankLabel = (r: string) => (r === 'T' ? '10' : r);
export const chips = (n: number) => n.toLocaleString('en-US');
