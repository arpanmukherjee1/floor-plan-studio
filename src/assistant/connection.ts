import { create } from 'zustand';

/** The user's own Claude API key and model. The key stays in this browser and is sent to Anthropic only. */

export const MODELS = [
  { id: 'claude-opus-5-6', name: 'Opus 5.6', note: 'Best results' },
  { id: 'claude-sonnet-5-6', name: 'Sonnet 5.6', note: 'Half the price' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', note: 'Small tweaks, cheapest' },
] as const;
export type ModelId = (typeof MODELS)[number]['id'];

const KEY = 'floorplan-claude-key';
const MODEL = 'floorplan-claude-model';

interface Connection {
  key: string | null;
  model: ModelId;
  /** `remember` false: forgotten when the tab closes. */
  setKey: (key: string | null, remember?: boolean) => void;
  setModel: (model: ModelId) => void;
}

function read(name: string): string | null {
  try {
    return sessionStorage.getItem(name) ?? localStorage.getItem(name);
  } catch {
    return null;
  }
}

function write(name: string, value: string | null, remember: boolean) {
  try {
    sessionStorage.removeItem(name);
    localStorage.removeItem(name);
    if (value) (remember ? localStorage : sessionStorage).setItem(name, value);
  } catch {
    // private window: it lasts until the tab closes
  }
}

const savedModel = read(MODEL);

export const useConnection = create<Connection>()((set) => ({
  key: read(KEY),
  model: MODELS.find((m) => m.id === savedModel)?.id ?? 'claude-opus-5-6',
  setKey: (key, remember = false) => {
    write(KEY, key, remember);
    set({ key });
  },
  setModel: (model) => {
    write(MODEL, model, true);
    set({ model });
  },
}));

export const isConnected = () => !!useConnection.getState().key;
