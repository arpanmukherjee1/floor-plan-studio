import { useSettingsStore } from '../state/settingsStore';

export interface CanvasColors {
  bg: string;
  grid: string;
  gridMajor: string;
  axisX: string;
  axisY: string;
  wall: string;
  wallStroke: string;
  wallSelected: string;
  wallHover: string;
  room: string;
  roomStroke: string;
  handle: string;
  handleStroke: string;
  draft: string;
  dimText: string;
  dimBg: string;
  marqueeFill: string;
  marqueeStroke: string;
  opening: string;
  noteFill: string;
  noteStroke: string;
}

export function getColors(dark: boolean): CanvasColors {
  return {
    bg: dark ? '#0b0f15' : '#f5f5f5',
    grid: dark ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.16)',
    gridMajor: dark ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.30)',
    axisX: 'rgba(239,68,68,0.55)',
    axisY: 'rgba(34,197,94,0.55)',
    wall: dark ? '#6b7280' : '#475569',
    wallStroke: dark ? '#0f172a' : '#1e293b',
    wallSelected: '#0ea5e9',
    wallHover: dark ? '#9ca3af' : '#334155',
    room: dark ? 'rgba(56,189,248,0.07)' : 'rgba(14,165,233,0.07)',
    roomStroke: dark ? 'rgba(56,189,248,0.25)' : 'rgba(14,165,233,0.25)',
    handle: '#0ea5e9',
    handleStroke: '#ffffff',
    draft: '#0ea5e9',
    dimText: dark ? '#cbd5e1' : '#475569',
    dimBg: dark ? 'rgba(15,23,42,0.72)' : 'rgba(255,255,255,0.78)',
    marqueeFill: 'rgba(14,165,233,0.12)',
    marqueeStroke: '#0ea5e9',
    opening: dark ? '#fbbf24' : '#d97706',
    noteFill: '#f59e0b',
    noteStroke: '#ffffff',
  };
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
