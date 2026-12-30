/** Viewing preferences and live status of the lighting. Not part of the project document. */
import { create } from 'zustand';
import type { CameraSetting } from './exposure';

/** 0 = best. The frame loop steps down on its own when walking gets slow. */
export type QualityTier = 0 | 1 | 2 | 3;

interface LightingStore {
  /** Photographer's correction on top of the automatic exposure, in stops. */
  exposure: number;
  setExposure: (stops: number) => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
}

export const useLightingStore = create<LightingStore>()((set) => ({
  exposure: 0,
  setExposure: (exposure) => set({ exposure }),
  panelOpen: false,
  setPanelOpen: (panelOpen) => set({ panelOpen }),
}));

/** Per-frame state shared between the lighting parts, kept out of React. */
export const lightingState = {
  /** What the metering asks for where the camera is, before the user's correction. */
  target: { exposure: 1, balance: [1, 1, 1] } as CameraSetting,
  outdoors: { exposure: 1, balance: [1, 1, 1] } as CameraSetting,
  /** room id -> setting, filled by the probe bake */
  rooms: new Map<number, CameraSetting>(),
  /** What the picture uses now, including the user's correction. */
  current: { exposure: 1, balance: [1, 1, 1] } as CameraSetting,
  /** Jump to the target instead of easing (after a camera cut). */
  snapExposure: true,
  skyReady: false,
  /** A sky for the current hour is being made. */
  skyPending: false,
  /** A film is playing. */
  filming: false,
  /** Keep the light bake as it is, whatever changes: a film shows the building half built, or lets the sun run. */
  hold: false,
  /** Draw at this many pixels high at the best moving quality, for saving a film. */
  outputHeight: null as number | null,
  /** Shaders are compiled for the final set of lights. Nothing is drawn before, to compile each only once. */
  compiled: false,
  /** The view is worth looking at: materials are in and at least direct light is baked. */
  firstLight: false,
  /** Probes and reflections match what is on screen. */
  baked: false,
  tier: 0 as QualityTier,
  /** The camera is on the move: heavy work that can wait does. */
  moving: false,
  /** Milliseconds per frame while moving, smoothed. For measuring. */
  frameTime: 0,
  /** Set to force a redraw of a scene that looks unchanged, e.g. an animated shader. */
  dirty: true,
};
