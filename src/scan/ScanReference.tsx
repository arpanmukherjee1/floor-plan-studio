import { Eye, EyeOff } from 'lucide-react';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { ScanRef } from '../types/model';

/** Show/hide switch and opacity for the scan a floor was made from. Sits over the 2D plan and the 3D view. */
export function ScanReference() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const scan = floor?.scan;
  if (!floor || !scan) return null;
  const { setFloorScan, beginHistoryGroup, endHistoryGroup } = useProjectStore.getState();
  const set = (patch: Partial<ScanRef>) => setFloorScan(floor.id, { ...scan, ...patch });

  return (
    <div
      data-ui-overlay
      data-testid="scan-reference"
      className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-lg border border-neutral-300 bg-white/95 text-sm shadow-sm dark:border-neutral-600 dark:bg-neutral-800/95"
    >
      <button
        type="button"
        data-testid="scan-toggle"
        aria-pressed={scan.visible}
        onClick={() => set({ visible: !scan.visible })}
        className="flex min-h-9 items-center gap-1.5 rounded-lg px-3 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-700"
      >
        {scan.visible ? <Eye size={16} /> : <EyeOff size={16} />} {scan.visible ? 'Hide scan' : 'Show scan'}
      </button>
      {scan.visible && (
        <input
          type="range"
          aria-label="Scan opacity"
          min={0.1}
          max={1}
          step={0.05}
          value={scan.opacity}
          onPointerDown={beginHistoryGroup}
          onPointerUp={endHistoryGroup}
          onChange={(e) => set({ opacity: Number(e.target.value) })}
          className="mr-3 w-24 accent-sky-600"
        />
      )}
    </div>
  );
}
