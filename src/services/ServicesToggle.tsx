import { Workflow } from 'lucide-react';
import { IconButton } from '../components/ui';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import { ALL_SYSTEMS } from './kinds';

/** One button over the plan and the 3D view: hides wiring and pipes, then brings back the same systems. Absent when nothing is planned. */
export function ServicesToggle() {
  const floors = useProjectStore((s) => s.doc.building.floors);
  const visible = useViewStore((s) => s.visibleSystems);
  const last = useViewStore((s) => s.lastSystems);
  const planned = ALL_SYSTEMS.filter((id) => floors.some((f) => f.services?.points.some((p) => p.system === id)));
  if (!planned.length) return null;
  const on = planned.some((id) => visible.includes(id));
  const toggle = () => {
    if (on) useViewStore.setState({ visibleSystems: [], lastSystems: visible });
    else useViewStore.setState({ visibleSystems: planned.some((id) => last.includes(id)) ? last : ALL_SYSTEMS });
  };
  return (
    <IconButton label={on ? 'Hide wiring and pipes' : 'Show wiring and pipes'} active={on} data-testid="services-toggle" onClick={toggle} className="!size-7">
      <Workflow size={15} />
    </IconButton>
  );
}
