import { X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { LengthField } from '../components/panels/properties/LengthField';
import { Button, IconButton, NumberField, Segmented, SelectField, ToggleField } from '../components/ui';
import { formatLength } from '../geometry/units';
import { openProject } from '../lib/openProject';
import { useProjectStore } from '../state/projectStore';
import { DEFAULT_ZOOM, useViewStore } from '../state/viewStore';
import { addLayout, layoutExtent, projectFrom } from './place';
import { PlanPreview } from './PlanPreview';
import { buildTemplate, defaultsOf, TEMPLATES, type Params, type Template, type TemplateField } from './templates';

const GROUPS = [...new Set(TEMPLATES.map((t) => t.group))];
const TURNS = ['0', '90', '180', '270'].map((value) => ({ value, label: `${value}°` }));

export default function TemplatePicker({ onClose }: { onClose: () => void }) {
  const [template, setTemplate] = useState<Template>(TEMPLATES[0]);
  const [given, setGiven] = useState<Record<string, Params>>({}); // by template, so trying another loses nothing
  const units = useProjectStore((s) => s.settings.units);
  const hasContent = useProjectStore((s) => s.doc.building.floors.some((f) => f.walls.length || f.items.length || f.structure?.length) || s.doc.site.zones.length > 0 || !!s.doc.site.markings?.length);
  const [where, setWhere] = useState<'new' | 'add'>('new');
  const [turn, setTurn] = useState('0');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const params = useMemo(() => ({ ...defaultsOf(template), ...given[template.id] }), [template, given]);
  const settled = useDeferredValue(useMemo(() => ({ template, params }), [template, params]));
  const layout = useMemo(() => buildTemplate(settled.template, settled.params), [settled]);
  const extent = useMemo(() => layoutExtent(layout), [layout]);
  const set = (key: string, value: Params[string]) => setGiven((g) => ({ ...g, [template.id]: { ...g[template.id], [key]: value } }));

  const create = () => {
    const made = buildTemplate(template, params);
    if (where === 'new' || !hasContent) openProject(projectFrom(made, template.name));
    else {
      const { beginHistoryGroup, endHistoryGroup } = useProjectStore.getState();
      beginHistoryGroup();
      try {
        addLayout(made, template.name, { turnDeg: Number(turn) });
      } finally {
        endHistoryGroup();
      }
    }
    useViewStore.getState().setView2D({ panX: 0, panY: 0, zoom: DEFAULT_ZOOM }); // the plan fits itself again
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div role="dialog" aria-label="New building" data-testid="template-dialog" onClick={(e) => e.stopPropagation()} className="flex h-[min(46rem,90vh)] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-panel shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-base font-semibold">New building</h2>
          <IconButton label="Close" data-testid="template-close" onClick={onClose}><X size={18} /></IconButton>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="fp-scroll min-h-0 flex-1 overflow-y-auto p-5">
            {GROUPS.map((g) => (
              <section key={g} className="mb-5">
                <h3 className="mb-2 font-semibold text-muted">{g}</h3>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                  {TEMPLATES.filter((t) => t.group === g).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`template-${t.id}`}
                      aria-pressed={t === template}
                      title={t.hint}
                      onClick={() => setTemplate(t)}
                      className={`overflow-hidden rounded-lg border text-left ${t === template ? 'border-accent ring-2 ring-accent' : 'border-line hover:bg-hover'}`}
                    >
                      <img src={`${import.meta.env.BASE_URL}assets/templates/${t.id}.webp`} alt="" loading="lazy" className="aspect-[16/10] w-full bg-field object-cover" />
                      <span className="block px-2.5 py-1.5 font-medium">{t.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <div className="flex max-h-[55%] w-full flex-col border-t border-line md:max-h-none md:w-80 md:border-l md:border-t-0">
            <div className="fp-scroll min-h-0 flex-1 overflow-y-auto p-4">
              <h3 className="font-semibold">{template.name}</h3>
              <p className="mt-1 text-muted">{template.hint}</p>
              <PlanPreview layout={layout} className="my-3 h-40 w-full rounded-lg bg-field md:h-48" />
              <p className="mb-3 text-center text-xs tabular-nums text-muted" data-testid="template-size">
                {formatLength(extent.maxX - extent.minX, units)} × {formatLength(extent.maxY - extent.minY, units)} of ground
              </p>
              <div className="flex flex-col gap-1.5">
                {template.fields.map((f) => <TemplateInput key={`${template.id}.${f.key}`} field={f} value={params[f.key]} onChange={(v) => set(f.key, v)} />)}
              </div>
            </div>
            <div className="flex flex-col gap-3 border-t border-line p-4">
              {hasContent && (
                <Segmented
                  value={where}
                  onChange={setWhere}
                  options={[
                    { value: 'new', label: 'New project', testid: 'template-new' },
                    { value: 'add', label: 'Add to this one', testid: 'template-add' },
                  ]}
                />
              )}
              {hasContent && where === 'add' && (
                <>
                  <SelectField label="Turned by" testid="template-turn" value={turn} options={TURNS} onChange={setTurn} />
                  <p className="text-xs text-muted">It goes on free ground beside what is there.</p>
                </>
              )}
              <Button variant="primary" className="w-full" data-testid="template-create" onClick={create}>
                {hasContent && where === 'add' ? 'Add' : 'Create'} {template.name.toLowerCase()}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TemplateInput({ field: f, value, onChange }: { field: TemplateField; value: Params[string]; onChange: (v: Params[string]) => void }) {
  const testid = `template-field-${f.key}`;
  switch (f.type) {
    case 'length':
      return <LengthField label={f.label} testid={testid} value={value as number} min={f.min} max={f.max} step={f.step} onChange={onChange} />;
    case 'count':
      return <NumberField label={f.label} testid={testid} value={value as number} min={f.min} max={f.max} step={1} onChange={(v) => onChange(Math.round(v))} />;
    case 'choice':
      return <SelectField label={f.label} testid={testid} value={value as string} options={f.options} onChange={onChange} />;
    case 'toggle':
      return <ToggleField label={f.label} testid={testid} checked={value as boolean} onChange={onChange} />;
  }
}
