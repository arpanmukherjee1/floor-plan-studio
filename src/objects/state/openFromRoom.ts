import { useViewStore } from '../../state/viewStore';
import type { Id } from '../../types/model';
import { useStudioStore } from './studioStore';

/** "Edit in Object Studio" on a placed item: opens that object and comes back here when it is saved. Free of three.js. */
export function openFromRoom(id: Id): void {
  const { mode, setMode } = useViewStore.getState();
  useStudioStore.getState().open(id, mode === 'objects' ? null : mode);
  setMode('objects');
}
