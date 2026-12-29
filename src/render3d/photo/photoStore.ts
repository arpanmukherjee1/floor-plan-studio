/** Settings and live progress of the photo render. */
import { create } from 'zustand';

export type Resolution = 'view' | 'hd' | '2k' | '4k';
export const RESOLUTIONS: Record<Resolution, { label: string; size: [number, number] | null }> = {
  view: { label: 'Screen', size: null },
  hd: { label: 'HD', size: [1920, 1080] },
  '2k': { label: '2K', size: [2560, 1440] },
  '4k': { label: '4K', size: [3840, 2160] },
};
export const SAMPLE_STEPS = [64, 200, 500, 1500];

/** Aperture for each depth-of-field strength; null = everything sharp. */
export type Blur = 'off' | 'soft' | 'strong';
export const F_STOPS: Record<Blur, number | null> = { off: null, soft: 4, strong: 1.4 };

export type PhotoStage = 'starting' | 'building' | 'compiling' | 'rendering' | 'cleaning' | 'done' | 'unsupported' | 'failed';

interface PhotoStore {
  resolution: Resolution;
  samples: number;
  blur: Blur;
  denoise: boolean;
  stage: PhotoStage;
  done: number; // samples per pixel so far
  message: string;
  set: (patch: Partial<Omit<PhotoStore, 'set'>>) => void;
}

export const usePhotoStore = create<PhotoStore>()((set) => ({
  resolution: 'view',
  samples: 200,
  blur: 'off',
  denoise: true,
  stage: 'starting',
  done: 0,
  message: '',
  set: (patch) => set(patch),
}));
