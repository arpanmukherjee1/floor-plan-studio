import { useSettingsStore } from '../state/settingsStore';

/** Palette of the plan drawing: ink on paper in light mode, chalk on slate in dark mode. */
export interface CanvasColors {
  bg: string; // paper; also "cuts" openings out of walls
  grid: string;
  gridMajor: string;
  axis: string;
  wall: string;
  wallHover: string;
  wallSelected: string; // accent, used for every selected thing
  symbol: string; // furniture linework
  door: string;
  roomStroke: string;
  handle: string;
  handleStroke: string;
  draft: string;
  text: string;
  dimText: string;
  dimLine: string;
  dimBg: string;
  marqueeFill: string;
  marqueeStroke: string;
  noteFill: string;
  noteDone: string;
  noteStroke: string;
  /** How far room fills fade from their floor material towards the paper, 0..1. */
  roomFade: number;
}

const LIGHT: CanvasColors = {
  bg: '#f8f8f6',
  grid: 'rgba(40,44,52,0.055)',
  gridMajor: 'rgba(40,44,52,0.11)',
  axis: 'rgba(47,91,211,0.28)',
  wall: '#2b2d31',
  wallHover: '#50545c',
  wallSelected: '#2f5bd3',
  symbol: '#4a4d54',
  door: '#3d4046',
  roomStroke: 'rgba(40,44,52,0.2)',
  handle: '#2f5bd3',
  handleStroke: '#ffffff',
  draft: '#2f5bd3',
  text: '#26282c',
  dimText: '#5d6067',
  dimLine: '#a3a6ad',
  dimBg: '#f8f8f6',
  marqueeFill: 'rgba(47,91,211,0.10)',
  marqueeStroke: '#2f5bd3',
  noteFill: '#e0912f',
  noteDone: '#4c9a6a',
  noteStroke: '#ffffff',
  roomFade: 0.74,
};

const DARK: CanvasColors = {
  ...LIGHT,
  bg: '#1a1b1e',
  grid: 'rgba(220,224,232,0.045)',
  gridMajor: 'rgba(220,224,232,0.09)',
  axis: 'rgba(125,159,245,0.3)',
  wall: '#c6c8cc',
  wallHover: '#e4e5e8',
  wallSelected: '#6f96f6',
  symbol: '#c3c5ca',
  door: '#b5b8be',
  roomStroke: 'rgba(220,224,232,0.2)',
  handle: '#6f96f6',
  handleStroke: '#16171a',
  draft: '#6f96f6',
  text: '#f0f0ee',
  dimText: '#a9acb3',
  dimLine: '#63666d',
  dimBg: '#1a1b1e',
  marqueeFill: 'rgba(111,150,246,0.14)',
  marqueeStroke: '#6f96f6',
  noteStroke: '#1a1b1e',
  roomFade: 0.88,
};

export const getColors = (dark: boolean): CanvasColors => (dark ? DARK : LIGHT);

/** Blend two #rrggbb colours; t = 0 gives a, 1 gives b. Keeps material tints quiet on the plan. */
export function mix(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - t) + ch(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
}

export function useIsDark(): boolean {
  const theme = useSettingsStore((s) => s.theme);
  if (theme === 'system') {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return theme === 'dark';
}

export function useCanvasColors(): CanvasColors {
  return getColors(useIsDark());
}
