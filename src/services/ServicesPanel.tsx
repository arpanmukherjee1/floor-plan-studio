import { useMemo, useState } from 'react';
import { CircleAlert, Eye, EyeOff, Info, Plus, RefreshCw, Route, Trash2, TriangleAlert, Zap } from 'lucide-react';
import { Button, Field, IconButton, NumberField, Section, SelectField, TextField } from '../components/ui';
import { proposeStructure } from '../construction/structure';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { BuildingCode, Id, Project, ServicePoint, ServiceSystem, Vec2 } from '../types/model';
import { cableName, CODES, pipeName, rulesFor } from './codes';
import { editServices, generateServices } from './edit';
import { readHouse } from './house';
import { ALL_SYSTEMS, kindOf, kindsOf, SYSTEMS, systemInfo } from './kinds';
import { checkServices, circuitLines, demandOf, runTotals, type Warning } from './report';

/** Side-panel tab: wiring, water, drainage and air of the building. Everything it says is worked out from the project. */
export function ServicesPanel() {
  const doc = useProjectStore((s) => s.doc);
  const settings = useProjectStore((s) => s.settings);
  const activeId = useViewStore((s) => s.activeFloorId);
  const project = useMemo(() => ({ ...doc, settings }) as Project, [doc, settings]);
  const floor = doc.building.floors.find((f) => f.id === activeId) ?? doc.building.floors[0];
  const planned = doc.building.floors.some((f) => f.services?.points.length);
  const selectedId = useSelectionStore((s) => (s.selection.length === 1 && s.selection[0].type === 'servicePoint' ? s.selection[0].id : null));
  const point = floor?.services?.points.find((p) => p.id === selectedId);

  return (
    <div data-testid="services-panel">
      {point && <PointForm key={point.id} floorId={floor.id} point={point} project={project} />}
      <Section title="Building services">
        <SelectField
          label="Rules"
          testid="building-code"
          value={settings.buildingCode ?? 'eu'}
          options={Object.values(CODES).map((c) => ({ value: c.id, label: c.name }))}
          onChange={(v) => useProjectStore.getState().setBuildingCode(v as BuildingCode)}
        />
        <Button variant={planned ? 'secondary' : 'primary'} data-testid="services-generate" onClick={() => generateServices()}>
          <Zap size={14} /> {planned ? 'Plan everything again' : 'Plan wiring, water and air'}
        </Button>
        <p className="text-2xs text-muted">
          {planned ? 'Points you added or moved stay. Circuits and routes are worked out anew.' : 'Proposes sockets, switches, circuits, pipes, drains, ventilation and heating for all storeys. A qualified person must check them.'}
        </p>
      </Section>
      {planned && <Systems project={project} />}
      <Warnings project={project} />
      {floor && planned && <AddPoint floorId={floor.id} />}
      {planned && <Circuits project={project} />}
      {planned && <Pipes project={project} />}
      {floor && <StructureSection project={project} floorId={floor.id} />}
    </div>
  );
}

function Systems({ project }: { project: Project }) {
  const visible = useViewStore((s) => s.visibleSystems);
  const show = useViewStore((s) => s.setVisibleSystems);
  const count = (id: ServiceSystem) => project.building.floors.reduce((n, f) => n + (f.services?.points.filter((p) => p.system === id).length ?? 0), 0);
  const all = visible.length === ALL_SYSTEMS.length;
  return (
    <Section
      title="Systems"
      aside={
        <button type="button" data-testid="systems-all" className="text-2xs text-accent-ink hover:underline" onClick={() => show(all || visible.length ? [] : ALL_SYSTEMS)}>
          {visible.length ? 'Hide all' : 'Show all'}
        </button>
      }
    >
      <ul className="-mx-1">
        {SYSTEMS.map((s) => {
          const on = visible.includes(s.id);
          return (
            <li key={s.id} className="flex items-center gap-1">
              <button
                type="button"
                data-testid={`system-${s.id}`}
                aria-pressed={on}
                onClick={() => show(ALL_SYSTEMS.filter((x) => (x === s.id ? !on : visible.includes(x))))}
                className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left hover:bg-hover"
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.color, opacity: on ? 1 : 0.3 }} />
                <span className={`flex-1 truncate ${on ? '' : 'text-muted'}`}>{s.name}</span>
                <span className="text-2xs tabular-nums text-muted">{count(s.id)}</span>
                {on ? <Eye size={14} className="text-muted" /> : <EyeOff size={14} className="text-muted opacity-50" />}
              </button>
              <IconButton label={`Plan ${s.name.toLowerCase()} again`} className="!size-7" onClick={() => generateServices([s.id])}>
                <RefreshCw size={13} />
              </IconButton>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

const ICONS = { error: <CircleAlert size={14} className="text-red-600 dark:text-red-400" />, warning: <TriangleAlert size={14} className="text-amber-600 dark:text-amber-400" />, info: <Info size={14} className="text-muted" /> };

function Warnings({ project }: { project: Project }) {
  const list = useMemo(() => checkServices(project), [project]);
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const go = (w: Warning) => {
    const view = useViewStore.getState();
    if (w.floorId) view.setActiveFloor(w.floorId);
    const point = w.pointId ?? project.building.floors.flatMap((f) => f.services?.points ?? []).find((p) => w.circuitId && p.circuitId === w.circuitId)?.id;
    if (point) useSelectionStore.getState().select([{ type: 'servicePoint', id: point }]);
  };
  return (
    <Section title="Checks">
      <ul data-testid="service-warnings" className="flex flex-col gap-1.5">
        {(all ? list : list.slice(0, 5)).map((w, i) => (
          <li key={i}>
            <button type="button" disabled={!w.pointId && !w.circuitId} onClick={() => go(w)} className="flex w-full gap-2 rounded text-left text-xs enabled:hover:bg-hover">
              <span className="mt-px shrink-0">{ICONS[w.level]}</span>
              <span>{w.text}</span>
            </button>
          </li>
        ))}
      </ul>
      {list.length > 5 && (
        <button type="button" className="self-start text-2xs text-accent-ink hover:underline" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </Section>
  );
}

function PointForm({ floorId, point, project }: { floorId: Id; point: ServicePoint; project: Project }) {
  const kind = kindOf(point.kind);
  const services = project.building.floors.find((f) => f.id === floorId)!.services!;
  const change = (to: Parameters<typeof editServices>[1][0] & { do: 'change' }) => editServices(floorId, [to]);
  const electric = ['power', 'lighting', 'fire', 'heating', 'ventilation'].includes(point.system) || point.circuitId;
  const unit = ['power', 'lighting', 'fire', 'data', 'heating'].includes(point.system) ? 'W' : point.system === 'ventilation' ? 'l/s' : '';
  return (
    <Section
      title={kind.name}
      aside={
        <IconButton label="Delete this point" data-testid="point-delete" onClick={() => { editServices(floorId, [{ do: 'delete', id: point.id }]); useSelectionStore.getState().select([]); }}>
          <Trash2 size={14} />
        </IconButton>
      }
    >
      <Field label="System">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: systemInfo(point.system).color }} />
          {systemInfo(point.system).name}
        </span>
      </Field>
      <TextField label="Label" testid="point-label" value={point.label ?? ''} onChange={(label) => change({ do: 'change', id: point.id, to: { label: label || undefined } })} />
      <NumberField label="Height above floor" testid="point-height" value={point.position.y} suffix="m" step={0.05} onChange={(height) => change({ do: 'change', id: point.id, to: { height } })} />
      {point.load !== undefined && <NumberField label={unit === 'l/s' ? 'Air flow' : unit ? 'Load' : 'Flow units'} testid="point-load" value={point.load} suffix={unit} min={0} step={10} onChange={(load) => change({ do: 'change', id: point.id, to: { load } })} />}
      {electric && services.circuits.length > 0 && (
        <SelectField
          label="Circuit"
          testid="point-circuit"
          value={point.circuitId ?? ''}
          options={[{ value: '', label: 'None' }, ...services.circuits.map((c) => ({ value: c.id, label: `${c.name}, ${c.breaker} A` }))]}
          onChange={(circuitId) => change({ do: 'change', id: point.id, to: { circuitId: circuitId || undefined } })}
        />
      )}
      <p className="text-2xs text-muted">{kind.wall ? 'Drag it on the plan; it snaps to walls.' : 'Drag it on the plan.'}{point.auto ? '' : ' Placed by hand: planning again keeps it.'}</p>
    </Section>
  );
}

/** Middle of what the plan shows, else of the storey. */
function viewCentre(floorId: Id): Vec2 {
  const { twoD, mode } = useViewStore.getState();
  const canvas = document.querySelector('[data-testid="canvas-2d"]')?.getBoundingClientRect();
  if (mode === 'design' && canvas) return { x: (canvas.width / 2 - twoD.panX) / twoD.zoom, y: (canvas.height / 2 - twoD.panY) / twoD.zoom };
  const walls = useProjectStore.getState().doc.building.floors.find((f) => f.id === floorId)?.walls ?? [];
  const n = walls.length || 1;
  return { x: walls.reduce((s, w) => s + w.start.x, 0) / n, y: walls.reduce((s, w) => s + w.start.y, 0) / n };
}

function AddPoint({ floorId }: { floorId: Id }) {
  const [kind, setKind] = useState('socket2');
  const add = () => {
    const [id] = editServices(floorId, [{ do: 'add', kind, at: viewCentre(floorId) }]);
    const view = useViewStore.getState();
    const { system } = kindOf(kind);
    if (!view.visibleSystems.includes(system)) view.setVisibleSystems([...view.visibleSystems, system]);
    if (id) useSelectionStore.getState().select([{ type: 'servicePoint', id }]);
  };
  return (
    <Section title="Add a point" collapsible>
      <div className="flex gap-2">
        <select data-testid="add-kind" aria-label="Kind of point" value={kind} onChange={(e) => setKind(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md bg-field px-2 text-[13px] outline-none focus:ring-1 focus:ring-accent">
          {SYSTEMS.map((s) => (
            <optgroup key={s.id} label={s.name}>
              {kindsOf(s.id).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </optgroup>
          ))}
        </select>
        <Button data-testid="add-point" onClick={add}><Plus size={14} /> Add</Button>
      </div>
      <p className="text-2xs text-muted">Appears in the middle of the plan. Drag it into place.</p>
    </Section>
  );
}

function Circuits({ project }: { project: Project }) {
  const rules = rulesFor(project.settings.buildingCode);
  const lines = useMemo(() => circuitLines(project), [project]);
  if (!lines.length) return null;
  const demand = demandOf(lines, rules);
  return (
    <Section title={`Circuits (${lines.length})`} collapsible>
      <table data-testid="circuit-list" className="w-full text-xs tabular-nums">
        <thead className="text-2xs text-muted">
          <tr><th className="text-left font-normal">Circuit</th><th className="text-right font-normal">Load</th><th className="text-right font-normal">Breaker</th><th className="text-right font-normal">Cable</th></tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr
              key={l.circuit.id}
              className="cursor-pointer hover:bg-hover"
              onClick={() => { useViewStore.getState().setActiveFloor(l.floorId); if (l.points[0]) useSelectionStore.getState().select([{ type: 'servicePoint', id: l.points[0].id }]); }}
            >
              <td className="max-w-28 truncate py-1" title={l.circuit.name}>{l.circuit.name}</td>
              <td className={`text-right ${l.amps > l.circuit.breaker ? 'font-semibold text-red-600' : ''}`}>{l.amps.toFixed(1)} A</td>
              <td className="text-right">{l.circuit.breaker} A</td>
              <td className="text-right">{cableName(rules, l.circuit.cable)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-2xs text-muted">
        About {(demand.maximum / 1000).toFixed(1)} kW at once, {demand.amps} A{demand.phases === 3 ? ' on each of three phases' : ''}.
      </p>
    </Section>
  );
}

function Pipes({ project }: { project: Project }) {
  const rules = rulesFor(project.settings.buildingCode);
  const totals = useMemo(() => runTotals(project.building.floors).filter((t) => !['power', 'lighting', 'data', 'fire'].includes(t.system)), [project]);
  if (!totals.length) return null;
  return (
    <Section title="Pipes and ducts" collapsible>
      <ul data-testid="pipe-list" className="text-xs tabular-nums">
        {totals.map((t) => (
          <li key={`${t.system}${t.size}`} className="flex items-center gap-2 py-0.5">
            <span className="size-2 rounded-full" style={{ background: systemInfo(t.system).color }} />
            <span className="flex-1">{systemInfo(t.system).name}</span>
            <span className="text-muted">{pipeName(rules, t.size)}</span>
            <span className="w-14 text-right">{Math.ceil(t.length)} m</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function StructureSection({ project, floorId }: { project: Project; floorId: Id }) {
  const floor = project.building.floors.find((f) => f.id === floorId)!;
  const members = floor.structure ?? [];
  const own = members.some((m) => !m.auto);
  const propose = () => {
    const house = readHouse(project);
    const storey = house.storeys.find((s) => s.floor.id === floorId);
    if (storey) useProjectStore.getState().setStructure(floorId, proposeStructure(house, { ...storey, floor: { ...storey.floor, structure: undefined } }, rulesFor(project.settings.buildingCode)));
  };
  if (!floor.walls.length) return null;
  return (
    <Section title="Structure">
      {own ? (
        <p className="text-xs text-muted">This storey has its own frame ({members.length} members). The drawings use it.</p>
      ) : (
        <>
          <Button data-testid="propose-structure" onClick={propose}><Route size={14} /> {members.length ? 'Propose again' : 'Propose foundations and beams'}</Button>
          <p className="text-2xs text-muted">{members.length ? `${members.length} members on this storey: footings, lintels and beams by rules of thumb.` : 'The drawings contain a proposal even without this. An engineer must size it.'}</p>
        </>
      )}
    </Section>
  );
}
