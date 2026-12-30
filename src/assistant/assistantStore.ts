import { create } from 'zustand';
import type { AssistantError, AssistantErrorCode } from './types';

/** What the assistant panel shows. The conversation itself, as Claude sees it, is in conversation.ts. */

export interface Attachment {
  name: string;
  /** PNG, JPEG, WebP or PDF. */
  blob: Blob;
}

export interface Entry {
  id: number;
  from: 'you' | 'claude' | 'error';
  text: string;
  /** Passing remarks while it works. */
  aside?: boolean;
  files?: string[];
  code?: AssistantErrorCode;
  /** The project changed in this request, so it can be undone. */
  changed?: boolean;
}

interface AssistantStore {
  open: boolean;
  entries: Entry[];
  /** null = idle, otherwise what it is busy with. */
  busy: string | null;
  /** US dollars, this conversation. */
  spent: number;
  draft: string;
  setOpen: (open: boolean) => void;
  setDraft: (draft: string) => void;
  begin: (text: string, files: string[]) => void;
  /** `next` starts a new paragraph of its own. */
  say: (words: string, next: boolean, aside: boolean) => void;
  doing: (tool: string) => void;
  spend: (dollars: number) => void;
  finish: (changed: boolean) => void;
  fail: (error: AssistantError, changed: boolean) => void;
  clear: () => void;
}

const DOING: Record<string, string> = {
  read_project: 'Reading the project', find_catalog: 'Looking through the catalog', new_project: 'Starting a new project', edit_walls: 'Drawing walls',
  edit_rooms: 'Choosing finishes', edit_storeys: 'Changing storeys', place_items: 'Placing furniture', edit_outdoors: 'Working outdoors',
  make_object: 'Building an object', make_material: 'Mixing a material', show_view: 'Having a look',
  plan_services: 'Planning wiring and pipes', edit_services: 'Changing wiring and pipes', services_report: 'Checking wiring and pipes',
  animate_object: 'Making it move', make_film: 'Making a film', play_film: 'Playing the film',
  list_structures: 'Looking through the structures', create_structure: 'Building the structure', edit_structure: 'Changing the structure',
};

let nextId = 1;
const add = (entries: Entry[], entry: Omit<Entry, 'id'>): Entry[] => [...entries, { ...entry, id: nextId++ }];

export const useAssistant = create<AssistantStore>()((set) => ({
  open: false,
  entries: [],
  busy: null,
  spent: 0,
  draft: '',
  setOpen: (open) => set({ open }),
  setDraft: (draft) => set({ draft }),
  begin: (text, files) => set((s) => ({ entries: add(s.entries, { from: 'you', text, ...(files.length && { files }) }), busy: 'Thinking', draft: '' })),
  say: (words, next, aside) =>
    set((s) => {
      const last = s.entries.at(-1);
      if (next || last?.from !== 'claude') return { entries: add(s.entries, { from: 'claude', text: words, aside }) };
      return { entries: [...s.entries.slice(0, -1), { ...last, text: last.text + words }] };
    }),
  doing: (tool) => set({ busy: DOING[tool] ?? tool.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()) }),
  spend: (dollars) => set((s) => ({ spent: s.spent + dollars, busy: 'Thinking' })),
  finish: (changed) =>
    set((s) => {
      const last = s.entries.at(-1);
      if (last?.from !== 'claude') return { busy: null, entries: add(s.entries, { from: 'claude', text: 'Done.', changed }) };
      return { busy: null, entries: [...s.entries.slice(0, -1), { ...last, changed }] };
    }),
  fail: ({ message, code }, changed) => set((s) => ({ busy: null, entries: add(s.entries, { from: 'error', text: message, code, changed }) })),
  clear: () => set({ entries: [], spent: 0, busy: null }),
}));
