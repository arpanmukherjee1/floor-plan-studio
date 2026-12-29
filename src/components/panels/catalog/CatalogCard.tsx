// One placeable thing: picture and name. Click to pick it up, or drag it into the 3D view.
import type { ReactNode } from 'react';
import type { ItemSource } from '../../../types/model';
import { startPlacingSource } from '../itemActions';

interface Props {
  testid: string;
  name: string;
  active: boolean;
  source: ItemSource;
  onPick: (source: ItemSource) => void;
  children: ReactNode;
}

export function CatalogCard({ testid, name, active, source, onPick, children }: Props) {
  return (
    <button
      type="button"
      data-testid={testid}
      title={name}
      aria-pressed={active}
      draggable
      onClick={() => onPick(source)}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', name);
        e.dataTransfer.effectAllowed = 'copy';
        startPlacingSource(source);
      }}
      className={`group min-w-0 overflow-hidden rounded-lg border text-left transition-colors ${
        active ? 'border-accent bg-accent-soft' : 'border-line hover:border-muted/60'
      }`}
    >
      <div className={`h-20 p-1.5 ${active ? '' : 'bg-field'}`}>{children}</div>
      <div className={`truncate px-2 py-1.5 text-xs ${active ? 'text-accent-ink' : ''}`}>{name}</div>
    </button>
  );
}
