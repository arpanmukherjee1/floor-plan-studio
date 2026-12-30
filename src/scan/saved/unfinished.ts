import { create } from 'zustand';
import { getRepository } from '../../persistence/repo';
import type { RecorderState } from '../capture/recorder';
import type { ScanReview } from '../scanStore';
import type { CaptureMode, PlanDraft } from '../types';
import type { PhotoState } from './photoArchive';

/**
 * A scan that has not become a plan yet, kept in IndexedDB so that a closed tab, a phone call or a flat battery
 * does not cost the walk. There is at most one: `walk` is what was captured, `review` the plan being checked.
 */

const WALK = 'scan:walk';
const REVIEW = 'scan:review';
const DRAFT = 'scan:draft';
const INFO = 'scan:unfinished';

export interface SavedWalk {
  source: 'phone' | 'demo';
  recorder: RecorderState;
  photos: PhotoState | null;
}

export interface WalkInfo {
  source: 'phone' | 'demo';
  mode: CaptureMode;
  /** Floor seen, m². */
  area: number;
}

/** Small enough to read whenever the scan screen opens. */
export interface UnfinishedInfo {
  savedAt: string;
  walk?: WalkInfo;
  /** Set once there is a plan to check; `open` = it was on screen. */
  review?: { open: boolean };
}

export interface SavedDraft {
  draft: PlanDraft;
  history: PlanDraft[];
}

interface UnfinishedStore {
  /** null = nothing unfinished, undefined = not looked yet. */
  info: UnfinishedInfo | null | undefined;
}
export const useUnfinished = create<UnfinishedStore>()(() => ({ info: undefined }));

const read = <T>(key: string) => getRepository().getSetting<T>(key);
const write = (key: string, value: unknown) => getRepository().setSetting(key, value);

// One after the other: "discard" must not be overtaken by a save that is still being written.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

async function note(change: Partial<UnfinishedInfo>): Promise<void> {
  const info = { ...useUnfinished.getState().info, savedAt: new Date().toISOString(), ...change };
  await write(INFO, info);
  useUnfinished.setState({ info });
}

export async function loadUnfinished(): Promise<UnfinishedInfo | null> {
  return inTurn(async () => {
    const info = (await read<UnfinishedInfo>(INFO).catch(() => undefined)) ?? null;
    useUnfinished.setState({ info });
    return info;
  });
}

/** The first save of a new walk replaces whatever was unfinished before it. */
export const saveWalk = (walk: SavedWalk, info: WalkInfo): Promise<void> =>
  inTurn(async () => {
    await write(WALK, walk);
    if (useUnfinished.getState().info?.review) await Promise.all([write(REVIEW, undefined), write(DRAFT, undefined)]);
    await note({ walk: info, review: undefined });
  });

export const loadWalk = (): Promise<SavedWalk | undefined> => inTurn(() => read<SavedWalk>(WALK));

/** `keepWalk`: the review comes from the saved walk, which can still be continued. */
export const saveReview = ({ scan, file, notes, draft }: ScanReview, keepWalk: boolean): Promise<void> =>
  inTurn(async () => {
    await write(REVIEW, { scan, file, notes });
    await write(DRAFT, { draft, history: [] } satisfies SavedDraft);
    if (!keepWalk) await write(WALK, undefined);
    await note({ review: { open: true }, ...(keepWalk ? {} : { walk: undefined }) });
  });

export const saveDraft = (draft: SavedDraft, open: boolean): Promise<void> =>
  inTurn(async () => {
    if (!useUnfinished.getState().info?.review) return; // discarded meanwhile
    await write(DRAFT, draft);
    await note({ review: { open } });
  });

export const loadReview = (): Promise<{ review: ScanReview; history: PlanDraft[] } | undefined> =>
  inTurn(async () => {
    const [scan, saved] = await Promise.all([read<Omit<ScanReview, 'draft'>>(REVIEW), read<SavedDraft>(DRAFT)]);
    return scan && saved && { review: { ...scan, draft: saved.draft }, history: saved.history };
  });

/** The plan was created, or the scan thrown away. */
export const clearUnfinished = (): Promise<void> =>
  inTurn(async () => {
    useUnfinished.setState({ info: null });
    await Promise.all([WALK, REVIEW, DRAFT, INFO].map((key) => write(key, undefined)));
  });
