import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Circle, Layer, Line, Rect, Stage } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { DEFAULT_ZOOM, useViewStore } from '../state/viewStore';
import { snapPoint, type SnapContext } from '../geometry/snapping';
import { endpointKey, uniqueEndpoints, wallLength, wallMid } from '../geometry/walls';
import { clampOffset, DEFAULT_DIMS, nearestWall } from '../geometry/openings';
import { dist } from '../geometry/vec';
import { formatLength } from '../geometry/units';
import { openSampleProject } from '../lib/sample';
import { DEFAULT_CEILING_MATERIAL_ID, DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import type { Id, OpeningKind, Vec2, Wall } from '../types/model';
import { SiteLayer2D } from '../site/SiteLayer2D';
import { addDraftPoint, finishDraft } from '../site/siteTools';
import { ScanLayer2D } from '../scan/ScanLayer2D';
import { GridLayer } from './layers/GridLayer';
import { RoomsLayer } from './layers/RoomsLayer';
import { WallsLayer } from './layers/WallsLayer';
import { OpeningsLayer } from './layers/OpeningsLayer';
import { ItemsLayer } from './layers/ItemsLayer';
import { NotesLayer } from './layers/NotesLayer';
import { DimensionsLayer } from './layers/DimensionsLayer';
import { RoomLabels } from './layers/RoomLabels';
import { Button } from '../components/ui';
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

const MIN_ZOOM = 4;
const MAX_ZOOM = 400;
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
  const dragKeyRef = useRef<string | null>(null);
  const fittedRef = useRef<string>('');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const [marquee, setMarquee] = useState<Marquee | null>(null);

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
    if (s.doc.site.zones.length || s.doc.site.fences.length) return false;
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

  // Fit the view to the active floor's content whenever a different project loads.
  useEffect(() => {
    if (size.w <= 0 || size.h <= 0) return;
    if (fittedRef.current === projectId) return;
    fittedRef.current = projectId;

    const f = getFloor(useProjectStore.getState().doc, useViewStore.getState().activeFloorId);
    const pts: Vec2[] = [];
    if (f) {
      for (const w of f.walls) pts.push(w.start, w.end);
      for (const it of f.items) pts.push({ x: it.transform.position.x, y: it.transform.position.z });
      for (const n of f.notes) pts.push(n.position);
    }
    if (pts.length === 0) {
      setView2D({ panX: size.w / 2, panY: size.h / 2, zoom: DEFAULT_ZOOM });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const bw = Math.max(maxX - minX, 1);
    const bh = Math.max(maxY - minY, 1);
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min(size.w / bw, size.h / bh) * 0.82));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setView2D({ zoom, panX: size.w / 2 - cx * zoom, panY: size.h / 2 - cy * zoom });
  }, [size, projectId, setView2D]);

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
    st.addOpening(activeFloorId, {
      kind,
      hostWallId: hit.wallId,
      offset: clampOffset(hit.offset, d.width, wallLength(hit.wall)),
      width: d.width,
      height: d.height,
      sillHeight: d.sillHeight,
    });
  };

  const placeItem = () => {
    const world = getWorld();
    const sel = useSelectionStore.getState();
    const source = sel.placingCatalogId
      ? ({ kind: 'catalog', catalogItemId: sel.placingCatalogId } as const)
      : sel.placingAssetId
        ? ({ kind: 'uploaded', assetId: sel.placingAssetId } as const)
        : sel.placingCustomId
          ? ({ kind: 'custom', customObjectId: sel.placingCustomId } as const)
          : null;
    if (!world || !activeFloorId || !source) return;
    const st = useProjectStore.getState();
    const g = st.settings.snap.grid ? st.settings.gridSize : 0;
    const s = (v: number) => (g ? Math.round(v / g) * g : v);
    st.addItem(activeFloorId, {
      source,
      transform: { position: { x: s(world.x), y: 0, z: s(world.y) }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } },
    });
  };

  // ---- stage events ---------------------------------------------------------------
  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const old = useViewStore.getState().twoD;
    const worldBefore = { x: (pointer.x - old.panX) / old.zoom, y: (pointer.y - old.panY) / old.zoom };
    const factor = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, old.zoom * factor));
    setView2D({
      zoom,
      panX: pointer.x - worldBefore.x * zoom,
      panY: pointer.y - worldBefore.y * zoom,
    });
  };

  const onMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (tool === 'select' && e.target === stageRef.current) {
      const w = getWorld();
      if (!w) return;
      if (!e.evt.shiftKey) useSelectionStore.getState().clearSelection();
      setMarquee({ x0: w.x, y0: w.y, x1: w.x, y1: w.y });
    }
  };

  const onMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const w = getWorld();
    if (!w) return;
    if (drawing) {
      const draft = useSelectionStore.getState().draftWall;
      const last = draft && draft.length ? draft[draft.length - 1] : null;
      setCursor(snap(w, { lastPoint: last, ortho: e.evt.shiftKey }).point);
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
      const hits = walls
        .filter((wl) => inRect(wallMid(wl), r) || inRect(wl.start, r) || inRect(wl.end, r))
        .map((wl) => ({ type: 'wall' as const, id: wl.id }));
      useSelectionStore.getState().select(hits);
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
    if (tool === 'wall') placeWallPoint(e.evt.shiftKey);
    else if (tool === 'room') roomPoint(e.evt.shiftKey);
    else if (tool === 'zone' || tool === 'fence') sitePoint(tool, e.evt.shiftKey);
    else if (tool === 'door' || tool === 'window') placeOpening(tool);
    else if (tool === 'place') placeItem();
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

  // ---- endpoint-handle dragging (joints hold together) ----------------------------
  const onHandleDragStart = (point: Vec2) => {
    useProjectStore.getState().beginHistoryGroup();
    dragKeyRef.current = endpointKey(point);
  };
  const onHandleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
    const stage = stageRef.current;
    const ptr = stage?.getRelativePointerPosition();
    const curKey = dragKeyRef.current;
    if (!ptr || !curKey || !activeFloorId) return;
    const floor = getFloor(useProjectStore.getState().doc, activeFloorId);
    const attached = new Set(
      (floor?.walls ?? [])
        .filter((w) => endpointKey(w.start) === curKey || endpointKey(w.end) === curKey)
        .map((w) => w.id),
    );
    const snapped = snap({ x: ptr.x, y: ptr.y }, { exclude: attached });
    e.target.position(snapped.point);
    const ps = useProjectStore.getState();
    for (const w of floor?.walls ?? []) {
      if (endpointKey(w.start) === curKey) ps.updateWall(activeFloorId, w.id, { start: snapped.point });
      if (endpointKey(w.end) === curKey) ps.updateWall(activeFloorId, w.id, { end: snapped.point });
    }
    dragKeyRef.current = endpointKey(snapped.point);
  };
  const onHandleDragEnd = () => {
    useProjectStore.getState().endHistoryGroup();
    dragKeyRef.current = null;
  };

  // (Keyboard shortcuts are handled globally by useKeyboardShortcuts.)

  // ---- derived overlay data -------------------------------------------------------
  const selectedWallIds = new Set(selection.filter((r) => r.type === 'wall').map((r) => r.id));
  const selectedWalls = walls.filter((w) => selectedWallIds.has(w.id));
  const handlePoints = uniqueEndpoints(selectedWalls);
  const draftLast = draftWall && draftWall.length ? draftWall[draftWall.length - 1] : null;
  const handleR = 6 / view.zoom;

  const cursorClass =
    tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : drawing ? 'cursor-crosshair' : 'cursor-default';

  return (
    <div
      ref={containerRef}
      data-testid="canvas-2d"
      style={{ background: colors.bg }}
      className={`relative h-full w-full ${cursorClass}`}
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
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onClick={onClick}
        onDblClick={onDblClick}
        onDragEnd={onDragEnd}
      >
        <Layer listening={false}>
          <GridLayer width={size.w} height={size.h} />
        </Layer>

        <Layer>
          <SiteLayer2D />
          <ScanLayer2D />
          <RoomsLayer />
          <WallsLayer />
          <OpeningsLayer />
          <ItemsLayer />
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
                onDragStart={() => onHandleDragStart(p)}
                onDragMove={onHandleDragMove}
                onDragEnd={onHandleDragEnd}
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

      {/* empty state (only in idle select mode so it never blocks drawing/placing) */}
      {floorEmpty && tool === 'select' && (
        <div data-testid="empty-state" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="pointer-events-auto w-80 rounded-xl border border-line bg-panel p-6 text-center shadow-lg">
            <h2 className="text-base font-semibold">Start your floor plan</h2>
            <p className="mt-1.5 text-muted">Draw walls and rooms are found for you, or look around a finished home first.</p>
            <div className="mt-4 flex justify-center gap-2">
              <Button variant="primary" data-testid="start-drawing-btn" onClick={() => useSelectionStore.getState().setTool('wall')}>
                Draw walls
              </Button>
              <Button data-testid="open-sample-btn" onClick={openSampleProject}>
                Open sample home
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
