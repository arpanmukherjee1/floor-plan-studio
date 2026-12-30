import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Circle, Layer, Line, Rect, Stage } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { DEFAULT_ZOOM, useViewStore } from '../state/viewStore';
import { snapPoint, type SnapContext } from '../geometry/snapping';
import { endpointKey, uniqueEndpoints, wallLength } from '../geometry/walls';
import { clampOffset, DEFAULT_DIMS, nearestWall } from '../geometry/openings';
import { moveCorner } from '../geometry/moveWalls';
import { dist } from '../geometry/vec';
import { formatLength } from '../geometry/units';
import { openSampleProject } from '../lib/openProject';
import { DEFAULT_CEILING_MATERIAL_ID, DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import type { Floor, Id, OpeningKind, Vec2, Wall } from '../types/model';
import { SiteLayer2D } from '../site/SiteLayer2D';
import { addDraftPoint, finishDraft } from '../site/siteTools';
import { ScanLayer2D } from '../scan/ScanLayer2D';
import { ServicesLayer2D } from '../services/ServicesLayer2D';
import { ServicesToggle } from '../services/ServicesToggle';
import { StructureLayer2D } from '../structures/StructureLayer2D';
import { projectExtent } from '../structures/extent';
import { useTemplateDialog } from '../structures/TemplateDialog';
import { usePlanImport } from '../planImport/PlanImport';
import { GridLayer } from './layers/GridLayer';
import { RoomsLayer } from './layers/RoomsLayer';
import { StoreyBelowLayer } from './layers/StoreyBelowLayer';
import { WallsLayer } from './layers/WallsLayer';
import { OpeningsLayer } from './layers/OpeningsLayer';
import { ItemsLayer } from './layers/ItemsLayer';
import { NotesLayer } from './layers/NotesLayer';
import { DimensionsLayer } from './layers/DimensionsLayer';
import { RoomLabels } from './layers/RoomLabels';
import { Maximize, Minus, Plus, Sparkles } from 'lucide-react';
import { useAssistant } from '../assistant/assistantStore';
import { addItemTo } from '../components/panels/itemActions';
import { Button, IconButton } from '../components/ui';
import { useEditStore } from '../render3d/edit/editStore';
import { placingSource } from '../state/placingSource';
import { screenToWorld } from './coords';
import { PlacementPreview2D } from './PlacementPreview2D';
import { landing } from './planPlacement';
import { clampZoom, usePanZoom, zoomAt } from './usePanZoom';
import { useCanvasColors } from './colors';

const signedArea = (poly: Vec2[]): number => {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
};

const MARGIN = 56; // px
const EMPTY: Wall[] = [];

interface Marquee {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function normRect(m: Marquee) {
  return {
    x: Math.min(m.x0, m.x1),
    y: Math.min(m.y0, m.y1),
    w: Math.abs(m.x1 - m.x0),
    h: Math.abs(m.y1 - m.y0),
  };
}
function inRect(p: Vec2, r: { x: number; y: number; w: number; h: number }) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function Canvas2D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const cornerDrag = useRef<{ floor: Floor; corner: Vec2 } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const [altHeld, setAltHeld] = useState(false);

  const tool = useSelectionStore((s) => s.tool);
  const draftWall = useSelectionStore((s) => s.draftWall);
  const view = useViewStore((s) => s.twoD);
  const setView2D = useViewStore((s) => s.setView2D);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const projectId = useProjectStore((s) => s.meta.id);
  const units = useProjectStore((s) => s.settings.units);
  const walls = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.walls ?? EMPTY);
  const floorEmpty = useProjectStore((s) => {
    const f = getFloor(s.doc, activeFloorId);
    if (s.doc.site.zones.length || s.doc.site.fences.length || s.doc.site.markings?.length || f?.structure?.length) return false;
    return !f || (f.walls.length === 0 && f.items.length === 0 && f.notes.length === 0);
  });
  const selection = useSelectionStore((s) => s.selection);
  const colors = useCanvasColors();

  const drawing = tool === 'wall' || tool === 'room' || tool === 'zone' || tool === 'fence';
  const outlined = drawing && tool !== 'wall'; // shapes that only exist as a draft until finished

  // ---- sizing + initial centering ------------------------------------------------
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    if (size.w <= 0 || size.h <= 0) return;
    const { doc } = useProjectStore.getState();
    const f = getFloor(doc, useViewStore.getState().activeFloorId);
    const pts: Vec2[] = [];
    if (f) {
      for (const w of f.walls) pts.push(w.start, w.end);
      for (const it of f.items) pts.push({ x: it.transform.position.x, y: it.transform.position.z });
      for (const n of f.notes) pts.push(n.position);
    }
    if (f && (f.structure?.length || doc.site.markings?.length || !pts.length)) {
      const e = projectExtent([f], doc.site, 'all');
      if (e) pts.push({ x: e.minX, y: e.minY }, { x: e.maxX, y: e.maxY });
    }
    if (pts.length === 0) return setView2D({ panX: size.w / 2, panY: size.h / 2, zoom: DEFAULT_ZOOM });
    const [xs, ys] = [pts.map((p) => p.x), pts.map((p) => p.y)];
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // leave room for the dimension lines round the house
    const zoom = clampZoom(Math.min((size.w - 2 * MARGIN) / Math.max(maxX - minX, 1), (size.h - 2 * MARGIN) / Math.max(maxY - minY, 1)));
    setView2D({ zoom, panX: size.w / 2 - ((minX + maxX) / 2) * zoom, panY: size.h / 2 - ((minY + maxY) / 2) * zoom });
  }, [size, setView2D]);

  // Fit when a project opens. Coming back from 3D keeps the view as it was left.
  const untouched = view.panX === 0 && view.panY === 0 && view.zoom === DEFAULT_ZOOM;
  useEffect(() => {
    if (untouched) fit();
  }, [untouched, projectId, fit]);

  // ---- snapping helper (always reads fresh state) ---------------------------------
  const snap = useCallback(
    (world: Vec2, opts?: { lastPoint?: Vec2 | null; ortho?: boolean; exclude?: Set<Id> }) => {
      const st = useProjectStore.getState();
      const floor = getFloor(st.doc, useViewStore.getState().activeFloorId);
      const ctx: SnapContext = {
        walls: floor?.walls ?? [],
        gridSize: st.settings.gridSize,
        snap: st.settings.snap,
        zoom: useViewStore.getState().twoD.zoom,
        lastPoint: opts?.lastPoint ?? null,
        ortho: opts?.ortho,
        excludeWallIds: opts?.exclude,
      };
      return snapPoint(world, ctx);
    },
    [],
  );

  const getWorld = (): Vec2 | null => {
    const stage = stageRef.current;
    const p = stage?.getRelativePointerPosition();
    return p ? { x: p.x, y: p.y } : null;
  };

  // ---- wall tool ------------------------------------------------------------------
  const placeWallPoint = (shift: boolean) => {
    const world = getWorld();
    if (!world || !activeFloorId) return;
    const ps = useProjectStore.getState();
    const sel = useSelectionStore.getState();
    const draft = sel.draftWall;
    const last = draft && draft.length ? draft[draft.length - 1] : null;
    const snapped = snap(world, { lastPoint: last, ortho: shift });

    if (!draft || draft.length === 0) {
      ps.beginHistoryGroup();
      sel.setDraftWall([snapped.point]);
      return;
    }
    if (last && dist(last, snapped.point) < 1e-4) return;
    ps.addWall(activeFloorId, { start: last!, end: snapped.point });
    if (draft.length >= 2 && dist(snapped.point, draft[0]) < 1e-4) {
      finishWall(); // closed the loop
    } else {
      sel.setDraftWall([...draft, snapped.point]);
    }
  };

  const finishWall = () => {
    useProjectStore.getState().endHistoryGroup();
    useSelectionStore.getState().setDraftWall(null);
  };

  // ---- manual room tool -----------------------------------------------------------
  const roomPoint = (shift: boolean) => {
    const world = getWorld();
    if (!world || !activeFloorId) return;
    const sel = useSelectionStore.getState();
    const draft = sel.draftWall;
    const last = draft && draft.length ? draft[draft.length - 1] : null;
    const snapped = snap(world, { lastPoint: last, ortho: shift });
    if (!draft || !draft.length) {
      sel.setDraftWall([snapped.point]);
      return;
    }
    if (last && dist(last, snapped.point) < 1e-4) return;
    if (draft.length >= 3 && dist(snapped.point, draft[0]) < 0.25) {
      finishRoom();
      return;
    }
    sel.setDraftWall([...draft, snapped.point]);
  };

  const finishRoom = () => {
    const sel = useSelectionStore.getState();
    const draft = sel.draftWall;
    if (draft && draft.length >= 3 && activeFloorId) {
      let poly = draft.slice();
      let area = signedArea(poly);
      if (area < 0) {
        poly = poly.reverse();
        area = -area;
      }
      useProjectStore.getState().addRoom(activeFloorId, {
        name: 'Room',
        boundary: poly,
        areaSqm: area,
        floorMaterialId: DEFAULT_FLOOR_MATERIAL_ID,
        ceilingMaterialId: DEFAULT_CEILING_MATERIAL_ID,
        auto: false,
      });
    }
    sel.setDraftWall(null);
  };

  // ---- site zones and fences (shapes are committed by site/siteTools) ---------------
  const sitePoint = (kind: 'zone' | 'fence', shift: boolean) => {
    const world = getWorld();
    const last = useSelectionStore.getState().draftWall?.at(-1) ?? null;
    if (!world || (last && dist(last, world) * view.zoom < 8)) return; // second half of a double click
    addDraftPoint(kind, snap(world, { lastPoint: last, ortho: shift }).point);
  };

  // ---- opening + item placement ---------------------------------------------------
  const placeOpening = (kind: OpeningKind) => {
    const world = getWorld();
    if (!world || !activeFloorId) return;
    const st = useProjectStore.getState();
    const floor = getFloor(st.doc, activeFloorId);
    if (!floor) return;
    const hit = nearestWall(world, floor.walls);
    if (!hit) return;
    const d = DEFAULT_DIMS[kind];
    const id = st.addOpening(activeFloorId, {
      kind,
      hostWallId: hit.wallId,
      offset: clampOffset(hit.offset, d.width, wallLength(hit.wall)),
      width: d.width,
      height: d.height,
      sillHeight: d.sillHeight,
    });
    return id;
  };

  const placeItem = (at: Vec2 | null, { altKey, shiftKey }: { altKey: boolean; shiftKey: boolean }) => {
    const sel = useSelectionStore.getState();
    const source = placingSource(sel);
    const { doc } = useProjectStore.getState();
    const floor = getFloor(doc, activeFloorId);
    if (!at || !floor || !source) return;
    const id = addItemTo(floor, source, landing(source, at, useEditStore.getState().placingRotation, floor, doc, altKey));
    if (shiftKey) return; // keep placing
    sel.stopPlacing();
    sel.select([{ type: 'item', id }]);
  };

  // catalog cards dragged onto the plan
  const dropPoint = (e: React.DragEvent): Vec2 => {
    const r = containerRef.current!.getBoundingClientRect();
    return screenToWorld({ x: e.clientX - r.left, y: e.clientY - r.top }, useViewStore.getState().twoD);
  };

  // ---- stage events ---------------------------------------------------------------
  usePanZoom(containerRef, () => !!stageRef.current?.isDragging() || !!stageRef.current?.find((n: Konva.Node) => n.isDragging()).length);

  const onMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    // Furniture, doors and garden areas are dragged; everywhere else a drag draws a selection frame.
    if (tool !== 'select' || e.evt.button !== 0 || e.target.findAncestor((n: Konva.Node) => n.draggable() && n !== stageRef.current, true)) return;
    const w = getWorld();
    if (!w) return;
    if (e.target === stageRef.current && !e.evt.shiftKey) useSelectionStore.getState().clearSelection();
    setMarquee({ x0: w.x, y0: w.y, x1: w.x, y1: w.y });
  };

  const onMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const w = getWorld();
    if (!w) return;
    if (drawing) {
      const draft = useSelectionStore.getState().draftWall;
      const last = draft && draft.length ? draft[draft.length - 1] : null;
      setCursor(snap(w, { lastPoint: last, ortho: e.evt.shiftKey }).point);
    } else if (tool === 'place' || tool === 'door' || tool === 'window') {
      setCursor(w);
      setAltHeld(e.evt.altKey);
    } else if (cursor) {
      setCursor(null);
    }
    if (marquee) setMarquee((m) => (m ? { ...m, x1: w.x, y1: w.y } : m));
  };

  const onMouseUp = () => {
    if (!marquee) return;
    const r = normRect(marquee);
    const movedPx = (r.w + r.h) * view.zoom;
    if (movedPx >= 4) {
      const f = getFloor(useProjectStore.getState().doc, activeFloorId);
      const furniture = (f?.items ?? []).filter((it) => inRect({ x: it.transform.position.x, y: it.transform.position.z }, r)).map((it) => ({ type: 'item' as const, id: it.id }));
      const hits = walls.filter((wl) => inRect(wl.start, r) && inRect(wl.end, r)).map((wl) => ({ type: 'wall' as const, id: wl.id }));
      const members = (f?.structure ?? []).filter((m) => inRect({ x: m.from.x, y: m.from.z }, r) && inRect({ x: m.to.x, y: m.to.z }, r)).map((m) => ({ type: 'member' as const, id: m.id }));
      // after the click on the room underneath, which ends this same gesture
      setTimeout(() => useSelectionStore.getState().select([...furniture, ...hits, ...members]));
    }
    setMarquee(null);
  };

  const placeNote = () => {
    const world = getWorld();
    if (!world || !activeFloorId) return;
    const id = useProjectStore.getState().addNote(activeFloorId, {
      position: { x: world.x, y: world.y },
      title: 'Note',
      body: '',
    });
    useSelectionStore.getState().setTool('select');
    useSelectionStore.getState().select([{ type: 'note', id }]);
  };

  const onClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.evt.button) return; // middle button pans
    if (tool === 'wall') placeWallPoint(e.evt.shiftKey);
    else if (tool === 'room') roomPoint(e.evt.shiftKey);
    else if (tool === 'zone' || tool === 'fence') sitePoint(tool, e.evt.shiftKey);
    else if (tool === 'door' || tool === 'window') {
      const id = placeOpening(tool);
      if (!id || e.evt.shiftKey) return;
      useSelectionStore.getState().setTool('select');
      useSelectionStore.getState().select([{ type: 'opening', id }]);
    } else if (tool === 'place') placeItem(getWorld(), e.evt);
    else if (tool === 'note') placeNote();
  };

  const onDblClick = () => {
    const drafting = useSelectionStore.getState().draftWall;
    if (tool === 'wall' && drafting) finishWall();
    else if (tool === 'room' && drafting) finishRoom();
    else if ((tool === 'zone' || tool === 'fence') && drafting) finishDraft(tool);
  };

  const onDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    if (e.target === stageRef.current) {
      setView2D({ panX: e.target.x(), panY: e.target.y() });
    }
  };

  // ---- corner dragging: every wall that ends there follows -------------------------
  const onCornerDragStart = (corner: Vec2) => {
    const floor = getFloor(useProjectStore.getState().doc, activeFloorId);
    if (floor) cornerDrag.current = { floor, corner };
    useProjectStore.getState().beginHistoryGroup();
  };
  const onCornerDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
    const ptr = getWorld();
    if (!ptr || !cornerDrag.current) return;
    const { floor, corner } = cornerDrag.current;
    const key = endpointKey(corner);
    const attached = floor.walls.filter((w) => endpointKey(w.start) === key || endpointKey(w.end) === key);
    const { point } = snap(ptr, { exclude: new Set(attached.map((w) => w.id)) });
    e.target.position(point);
    const next = moveCorner(floor, corner, point);
    useProjectStore.getState().setWalls(floor.id, next.walls, next.openings);
  };
  const onCornerDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true;
    useProjectStore.getState().endHistoryGroup();
    cornerDrag.current = null;
  };

  // (Keyboard shortcuts are handled globally by useKeyboardShortcuts.)

  // ---- derived overlay data -------------------------------------------------------
  const selectedWallIds = new Set(selection.filter((r) => r.type === 'wall').map((r) => r.id));
  const selectedWalls = walls.filter((w) => selectedWallIds.has(w.id));
  const handlePoints = uniqueEndpoints(selectedWalls);
  const draftLast = draftWall && draftWall.length ? draftWall[draftWall.length - 1] : null;
  const handleR = 6 / view.zoom;


  const cursorClass =
    tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : drawing || tool === 'door' || tool === 'window' ? 'cursor-crosshair' : tool === 'place' ? 'cursor-copy' : 'cursor-default';

  return (
    <div
      ref={containerRef}
      data-testid="canvas-2d"
      style={{ background: colors.bg }}
      className={`relative h-full w-full touch-none ${cursorClass}`}
      onMouseLeave={() => setCursor(null)}
      onDragOver={(e) => {
        if (!placingSource(useSelectionStore.getState())) return;
        e.preventDefault();
        setCursor(dropPoint(e));
      }}
      onDrop={(e) => {
        e.preventDefault();
        placeItem(dropPoint(e), e);
        setCursor(null);
      }}
    >
      <Stage
        ref={stageRef}
        width={size.w}
        height={size.h}
        scaleX={view.zoom}
        scaleY={view.zoom}
        x={view.panX}
        y={view.panY}
        draggable={tool === 'pan'}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onClick={onClick}
        onTap={(e) => onClick(e as unknown as Konva.KonvaEventObject<MouseEvent>)}
        onDblClick={onDblClick}
        onDblTap={onDblClick}
        onDragEnd={onDragEnd}
      >
        <Layer listening={false}>
          <GridLayer width={size.w} height={size.h} />
        </Layer>

        <Layer>
          <SiteLayer2D />
          <ScanLayer2D />
          <RoomsLayer />
          <StoreyBelowLayer />
          <WallsLayer />
          <OpeningsLayer />
          <StructureLayer2D />
          <ItemsLayer />
          <ServicesLayer2D />
          <NotesLayer />
        </Layer>

        <Layer listening={false}>
          <DimensionsLayer />
          <RoomLabels />
        </Layer>

        <Layer>
          {/* marquee */}
          {marquee &&
            (() => {
              const r = normRect(marquee);
              return (
                <Rect
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  fill={colors.marqueeFill}
                  stroke={colors.marqueeStroke}
                  strokeWidth={1 / view.zoom}
                  listening={false}
                />
              );
            })()}

          {cursor && !drawing && <PlacementPreview2D cursor={cursor} free={altHeld} />}

          {/* room, zone or fence outline so far */}
          {outlined && draftWall && draftWall.length > 1 && (
            <Line
              points={draftWall.flatMap((p) => [p.x, p.y])}
              stroke={colors.draft}
              strokeWidth={2 / view.zoom}
              listening={false}
            />
          )}
          {/* rubber band to cursor */}
          {drawing && draftLast && cursor && (
            <Line
              points={[draftLast.x, draftLast.y, cursor.x, cursor.y]}
              stroke={colors.draft}
              strokeWidth={2 / view.zoom}
              dash={[8 / view.zoom, 6 / view.zoom]}
              listening={false}
            />
          )}
          {/* closing hint */}
          {outlined && tool !== 'fence' && draftWall && draftWall.length >= 2 && cursor && (
            <Line
              points={[cursor.x, cursor.y, draftWall[0].x, draftWall[0].y]}
              stroke={colors.draft}
              strokeWidth={1 / view.zoom}
              dash={[4 / view.zoom, 6 / view.zoom]}
              opacity={0.5}
              listening={false}
            />
          )}
          {drawing &&
            draftWall?.map((p, i) => (
              <Circle key={i} x={p.x} y={p.y} radius={handleR * 0.8} fill={colors.draft} listening={false} />
            ))}
          {drawing && cursor && (
            <Circle
              x={cursor.x}
              y={cursor.y}
              radius={handleR}
              stroke={colors.draft}
              strokeWidth={1.5 / view.zoom}
              listening={false}
            />
          )}

          {/* endpoint handles for selected walls */}
          {tool === 'select' &&
            handlePoints.map((p, i) => (
              <Circle
                key={i}
                x={p.x}
                y={p.y}
                radius={handleR}
                fill={colors.handle}
                stroke={colors.handleStroke}
                strokeWidth={1.5 / view.zoom}
                draggable
                onDragStart={() => onCornerDragStart(p)}
                onDragMove={onCornerDragMove}
                onDragEnd={onCornerDragEnd}
              />
            ))}
        </Layer>
      </Stage>

      {/* live length readout while drawing */}
      {drawing && draftLast && cursor && (
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-neutral-900/80 px-2 py-1 text-xs tabular-nums text-white">
          {formatLength(dist(draftLast, cursor), units)}
        </div>
      )}

      <div data-ui-overlay className="absolute bottom-3 right-3 flex rounded-lg border border-line bg-panel p-0.5 shadow-md">
        <ServicesToggle />
        <IconButton label="Zoom out" data-testid="zoom-out" onClick={() => zoomAt({ x: size.w / 2, y: size.h / 2 }, 1 / 1.25)} className="!size-7">
          <Minus size={15} />
        </IconButton>
        <IconButton label="Show the whole plan" data-testid="zoom-fit" onClick={fit} className="!size-7">
          <Maximize size={14} />
        </IconButton>
        <IconButton label="Zoom in" data-testid="zoom-in" onClick={() => zoomAt({ x: size.w / 2, y: size.h / 2 }, 1.25)} className="!size-7">
          <Plus size={15} />
        </IconButton>
      </div>

      {/* empty state (only in idle select mode so it never blocks drawing/placing) */}
      {floorEmpty && tool === 'select' && (
        <div data-testid="empty-state" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="pointer-events-auto w-80 rounded-xl border border-line bg-panel p-6 text-center shadow-lg">
            <h2 className="text-base font-semibold">Start your floor plan</h2>
            <p className="mt-1.5 text-muted">Draw it, start from a ready-made building, upload a plan you already have, or say what you want.</p>
            <div className="mt-4 grid grid-cols-2 gap-2 *:justify-center">
              <Button variant="primary" data-testid="start-drawing-btn" onClick={() => useSelectionStore.getState().setTool('wall')}>
                Draw walls
              </Button>
              <Button data-testid="open-sample-btn" onClick={openSampleProject}>
                Open sample home
              </Button>
              <Button data-testid="start-import-btn" onClick={() => usePlanImport.getState().start()}>
                Upload a plan
              </Button>
              <Button data-testid="start-template-btn" onClick={() => useTemplateDialog.getState().setOpen(true)}>
                Ready-made
              </Button>
              <Button className="col-span-2" data-testid="start-claude-btn" onClick={() => useAssistant.getState().setOpen(true)}>
                <Sparkles size={15} className="text-accent" /> Tell Claude what to build
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
