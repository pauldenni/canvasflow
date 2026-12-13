import { Menu, addIcon, setIcon, setTooltip } from "obsidian";
import {
  Box, Point, SIDE_DIR, Side, SideSlot, alignFacingEnds, alongSide, fitFacingLeads, pickLabelSpot, pointAlong, routeElbow, sideMiddle, spreadSide,
} from "./elbowRoute";
import { POINTED_SIDES, SHAPE_KEY } from "./shapeGeometry";
import { LABEL_POS_KEY, LineLabels } from "./lineLabels";
import { endKindOf } from "./mermaidExport";
import type { EndKind } from "./mermaidParse";
import type { CanvasDoc, LineData } from "./canvasData";
import type { Canvas, CanvasEdge, CanvasNode, PatchProto } from "./canvasInternals";

/**
 * Extra options for the lines (edges) between cards:
 *
 * - Style (solid, dashed, dotted) and thickness, per line. Stored on the edge
 *   as `canvasflowLine: { style?, width? }`. Obsidian keeps unknown keys on
 *   edges, so this survives reloads, copy/paste and undo/redo.
 * - Path (curved, straight, elbow), for the whole canvas. Stored at the top
 *   level of the .canvas file as `canvasflowLinePath`, which Obsidian also
 *   keeps. Changed from a button in the bar at the bottom of the canvas.
 * - Labels that can be moved, and more than one per line (see lineLabels.ts).
 * - Elbow lines whose middle stretch can be dragged to move the bend. Stored
 *   on the edge as `canvasflowBend`.
 *
 * Like the card tools, every hook is defensive: Obsidian's canvas internals
 * are not public API.
 */

export type LineStyle = "solid" | "dashed" | "dotted";
export type LinePath = "curved" | "straight" | "elbow";

export interface LineOptions {
  style?: Exclude<LineStyle, "solid">;
  width?: number;
}

const LINE_KEY = "canvasflowLine";
const PATH_KEY = "canvasflowLinePath";
const PATH_BUTTON_CLASS = "canvasflow-line-path";

/** Obsidian's default line is 2px. */
const DEFAULT_WIDTH = 2;
const WIDTHS: Array<[number, string]> = [[1, "Thin"], [2, "Medium"], [4, "Thick"], [6, "Extra thick"]];
const STYLES: Array<[LineStyle, string, string]> = [
  ["solid", "Solid", "canvasflow-line-solid"],
  ["dashed", "Dashed", "canvasflow-line-dashed"],
  ["dotted", "Dotted", "canvasflow-line-dotted"],
];

/** Small line icons for the menus (Obsidian icons use a 100x100 box). */
let iconsRegistered = false;
function registerIcons() {
  if (iconsRegistered) return;
  iconsRegistered = true;
  const line = (extra: string, width = 8) =>
    `<line x1="12" y1="50" x2="88" y2="50" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" ${extra}/>`;
  addIcon("canvasflow-line-solid", line(""));
  addIcon("canvasflow-line-dashed", line('stroke-dasharray="18 14" stroke-linecap="butt"'));
  addIcon("canvasflow-line-dotted", line('stroke-dasharray="0 16"', 10));
  for (const [width] of WIDTHS) addIcon(`canvasflow-width-${width}`, line("", width * 4));
  // A short line ending in each kind of end.
  const stem = '<line x1="12" y1="50" x2="66" y2="50" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>';
  addIcon("canvasflow-end-arrow", `${stem}<polygon points="90,50 62,34 62,66" fill="currentColor"/>`);
  addIcon("canvasflow-end-circle", `${stem}<circle cx="76" cy="50" r="14" fill="currentColor"/>`);
  addIcon("canvasflow-end-cross", `${stem}<path d="M64 38 L88 62 M88 38 L64 62" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>`);
}

const ENDS: Array<[EndKind | undefined, string]> = [
  [undefined, "Arrow"],
  ["circle", "Circle"],
  ["cross", "Cross"],
];
const END_KEY = "canvasflowEnd";
/** On Obsidian's arrowhead: its own points, kept while it's drawn as a circle or cross. */
const ARROW_POINTS_ATTR = "data-canvasflow-arrow-points";
const PATHS: Array<[LinePath, string, string]> = [
  ["curved", "Curved lines", "spline"],
  ["straight", "Straight lines", "slash"],
  ["elbow", "Elbow lines", "corner-down-right"],
];

/** Obsidian starts and ends lines this far out from the card (room for the arrowhead). */
const END_GAP = 7;
/** Elbow lines leave the card straight for at least this long before turning. */
const ELBOW_LEAD = 24;
/** Where an elbow line's middle stretch was dragged to: `canvasflowBend: { at? , out? }` on the edge. */
const BEND_KEY = "canvasflowBend";
const BEND_HANDLE_CLASS = "canvasflow-bend-handle";
const BEND_HANDLE = Symbol("canvasflowBendHandle");
/** Screen pixels: a press must move this far to count as a drag; the bend snaps to the middle within this. */
const BEND_DRAG_THRESHOLD = 4;
const BEND_SNAP = 6;
/** How far past the cards a U-shaped line's bend can be pulled. */
const BEND_MAX_OUT = 2000;
/** On an edge: where its ends were last spread along their sides (see `spreadEnds`). */
const SPREAD = Symbol("canvasflowSpread");
/** On an edge: the box its label was last put in by `reroute`, or null when it has none to place. */
const LABEL_BOX = Symbol("canvasflowLabelBox");
/** Shapes whose sides are flat all the way along, so lines can attach anywhere on them. */
const FLAT_SHAPES = new Set(["rectangle", "process"]);
/** On other shapes, lines sharing a side keep to this middle share of it, where the outline is close to the box. */
const ROUNDED_BAND = 0.3;

interface SpreadEnd {
  node: CanvasNode | undefined;
  side: Side;
  slot: SideSlot;
  /** Whether other lines share this side. */
  shared: boolean;
}

/**
 * The stretch of an elbow line that can be dragged: the one in the middle,
 * at right angles to both ends. `value` is where it sits on `axis`.
 */
interface Bend {
  axis: "x" | "y";
  min: number;
  max: number;
  /** Snap here when dragged close (the middle of a Z-shaped line). */
  snap?: number;
  /** The stored position as a coordinate, or null when there is none. */
  value: number | null;
  /** What to store for a coordinate. */
  store: (value: number) => { at: number } | { out: number };
}

/** Where a line's two ends were spread along their sides. */
interface SpreadEnds {
  from: SpreadEnd | null;
  to: SpreadEnd | null;
}

/** A line, with what LineTools remembers about it under its own symbols. */
interface LineEdge extends CanvasEdge {
  labelElement?: CanvasEdge["labelElement"] & { render?(): void };
  [SPREAD]?: SpreadEnds;
  [LABEL_BOX]?: Box | null;
  [BEND_HANDLE]?: BendHandleEl;
}

/** The grab strip over an elbow line's middle stretch, with the bend it moves. */
interface BendHandleEl extends SVGPathElement {
  canvasflowBend?: { bend: Bend; value: number };
}


export class LineTools {
  private labels: LineLabels;
  private bendHandles = new Set<SVGPathElement>();
  /** Edges being redrawn right now, so redrawing their neighbours doesn't come back round to them. */
  private busy = new Set<LineEdge>();

  constructor(private patchProto: PatchProto, private register: (cb: () => void) => void) {
    registerIcons();
    this.labels = new LineLabels(patchProto, register);
    register(() => {
      for (const handle of this.bendHandles) handle.remove();
      this.bendHandles.clear();
    });
  }

  /** Hook a canvas: edges added later (drawn, pasted, undo) and the bottom-bar button. */
  patchCanvas(canvas: Canvas) {
    const proto = Object.getPrototypeOf(canvas) as object;
    this.patchProto(proto, "addEdge", orig => {
      const watch = (edge: LineEdge | undefined) => this.watchEdge(edge);
      return function (this: Canvas, edge: LineEdge | undefined, ...rest: unknown[]) {
        const result: unknown = orig.call(this, edge, ...rest);
        watch(edge);
        return result;
      };
    });
    // Lines left behind on a side close up the gap.
    this.patchProto(proto, "removeEdge", orig => {
      const closeUp = (canvas: Canvas, edge: LineEdge | undefined) => {
        if (this.getPath(canvas) === "elbow") {
          this.redraw([...this.edgesOf(canvas, edge?.from?.node), ...this.edgesOf(canvas, edge?.to?.node)].filter(e => e !== edge));
        }
      };
      return function (this: Canvas, edge: LineEdge | undefined, ...rest: unknown[]) {
        const result: unknown = orig.call(this, edge, ...rest);
        try { closeUp(this, edge); } catch { /* ignore */ }
        return result;
      };
    });
    this.applyAll(canvas);
    this.addPathButton(canvas);
  }

  applyAll(canvas: Canvas | undefined) {
    for (const edge of this.getEdges(canvas)) this.watchEdge(edge);
  }

  // ---------- data ----------

  isEdge(item: unknown): item is LineEdge {
    if (!item || typeof item !== "object") return false;
    const edge = item as CanvasEdge;
    return !!edge.path?.display && !!edge.from?.node && !!edge.to?.node;
  }

  private getEdges(canvas: Canvas | undefined): LineEdge[] {
    return canvas?.edges instanceof Map ? Array.from(canvas.edges.values()) : [];
  }

  private getOptions(edge: LineEdge): LineOptions {
    try { return { ...(edge.getData?.()?.[LINE_KEY] ?? {}) }; } catch { return {}; }
  }

  private setOptions(edge: LineEdge, options: LineOptions) {
    const clean: LineOptions = {};
    if (options.style) clean.style = options.style;
    if (options.width && options.width !== DEFAULT_WIDTH) clean.width = options.width;

    // Obsidian's lines always have getData and setData; without them there's nothing to change.
    if (!edge.getData || !edge.setData) return;
    const next: LineData = { ...edge.getData() };
    if (Object.keys(clean).length) next[LINE_KEY] = clean;
    else delete next[LINE_KEY];
    edge.setData(next);
    this.applyStyle(edge);
  }

  private getPath(canvas: Canvas | undefined): LinePath {
    const value = canvas?.data?.[PATH_KEY];
    return value === "straight" || value === "elbow" ? value : "curved";
  }

  private setPath(canvas: Canvas | undefined, path: LinePath) {
    if (!canvas || this.getPath(canvas) === path) return;
    const data: CanvasDoc = { ...(canvas.data ?? {}) };
    if (path === "curved") delete data[PATH_KEY];
    else data[PATH_KEY] = path;
    canvas.data = data;

    for (const edge of this.getEdges(canvas)) {
      try { edge.render?.(); } catch { /* ignore */ }
    }
    this.updatePathButton(canvas);
    pushHistory(canvas);
    try { canvas.requestSave?.(); } catch { /* ignore */ }
  }

  // ---------- rendering ----------

  private watchEdge(edge: LineEdge | undefined) {
    if (!edge) return;
    const proto = Object.getPrototypeOf(edge) as object;

    // render() runs on data changes (color, ends, our options) and calls updatePath().
    this.patchProto(proto, "render", orig => {
      const afterRender = (edge: LineEdge) => {
        try { this.applyStyle(edge); } catch { /* ignore */ }
        try { this.updatePathButton(edge.canvas); } catch { /* ignore */ }
        try { this.labels.sync(edge); } catch (err) { console.error("[CanvasFlow] line labels", err); }
      };
      return function (this: LineEdge, ...args: unknown[]) {
        const result: unknown = orig.apply(this, args);
        afterRender(this);
        return result;
      };
    });

    // updatePath() runs on every card move; redraw the line as straight or elbow.
    this.patchProto(proto, "updatePath", orig => {
      const afterUpdate = (edge: LineEdge) => {
        if (this.busy.has(edge)) return;
        this.busy.add(edge);
        try {
          try { this.reroute(edge); } catch (err) { console.error("[CanvasFlow] line path", err); }
          try { this.labels.layout(edge); } catch { /* ignore */ }
        } finally {
          this.busy.delete(edge);
        }
        const after = this.pending.get(edge);
        this.pending.delete(edge);
        for (const fn of after ?? []) {
          try { fn(); } catch (err) { console.error("[CanvasFlow] line path", err); }
        }
      };
      return function (this: LineEdge, ...args: unknown[]) {
        const result: unknown = orig.apply(this, args);
        afterUpdate(this);
        return result;
      };
    });

    this.applyStyle(edge);
    try { if (edge.initialized) edge.updatePath?.(); } catch { /* ignore */ }
    try { this.labels.watchEdge(edge); } catch (err) { console.error("[CanvasFlow] line labels", err); }
  }

  /** Mirror the line's options onto its SVG groups for styles.css. */
  private applyStyle(edge: LineEdge) {
    const options = this.getOptions(edge);
    const width = options.width && options.width !== DEFAULT_WIDTH ? options.width : null;
    for (const el of [edge.lineGroupEl, edge.lineEndGroupEl]) {
      if (!el) continue;
      if (options.style) el.setAttribute("data-canvasflow-line-style", options.style);
      else el.removeAttribute("data-canvasflow-line-style");
      if (width) {
        el.setAttribute("data-canvasflow-line-width", String(width));
        el.style.setProperty("--canvasflow-line-width", `${width}px`);
        // Arrowheads grow with the line, but more slowly.
        el.style.setProperty("--canvasflow-arrow-scale", String(Math.max(0.75, 1 + (width - DEFAULT_WIDTH) * 0.25)));
      } else {
        el.removeAttribute("data-canvasflow-line-width");
        el.style.removeProperty("--canvasflow-line-width");
        el.style.removeProperty("--canvasflow-arrow-scale");
      }
    }
    this.applyEnds(edge);
  }

  /**
   * Draw circle or cross ends by reshaping Obsidian's own arrowheads, so they
   * keep its placement, color, hover and selection. Each takes the arrow's size.
   */
  private applyEnds(edge: LineEdge) {
    const kind = this.getEnd(edge);
    for (const end of [edge.fromLineEnd, edge.toLineEnd]) {
      const el = end?.el;
      const polygon = el?.instanceOf(SVGPolygonElement) ? el : el?.querySelector("polygon");
      if (!polygon) continue;
      if (!polygon.hasAttribute(ARROW_POINTS_ATTR)) {
        if (!kind) continue;
        polygon.setAttribute(ARROW_POINTS_ATTR, polygon.getAttribute("points") ?? "");
      }
      const arrow = polygon.getAttribute(ARROW_POINTS_ATTR) ?? "";
      const points = kind ? endPoints(kind, arrow) : arrow;
      if (points && polygon.getAttribute("points") !== points) polygon.setAttribute("points", points);
    }
  }

  private getEnd(edge: LineEdge): EndKind | undefined {
    try { return endKindOf(edge.getData?.() ?? { id: "", fromNode: "", toNode: "" }); } catch { return undefined; }
  }

  /** Give a line circle, cross or arrow ends. A line with no ends gets one at its end. */
  private setEnd(edge: LineEdge, kind: EndKind | undefined) {
    if (!edge.getData || !edge.setData) return;
    const next: LineData = { ...edge.getData() };
    if (kind) next[END_KEY] = kind;
    else delete next[END_KEY];
    if (kind && next.fromEnd !== "arrow" && next.toEnd === "none") delete next.toEnd;
    edge.setData(next);
    this.applyStyle(edge);
  }

  /**
   * Replace Obsidian's curve with a straight or elbow line. Obsidian has
   * already placed everything for the curve; we reuse its end points
   * (`bezier.from`/`to`, which sit END_GAP out from each card) and sides.
   */
  private reroute(edge: LineEdge) {
    const path = this.getPath(edge.canvas);
    const bezier = edge.bezier;
    const fromSide = edge.from?.side;
    const toSide = edge.to?.side;
    if (path === "curved" || !bezier || !fromSide || !toSide || !SIDE_DIR[fromSide] || !SIDE_DIR[toSide]) {
      this.placeBendHandle(edge, null);
      this.forgetLayout(edge);
      return;
    }

    const fromDir = SIDE_DIR[fromSide];
    const toDir = SIDE_DIR[toSide];
    const fromEnd = edge.fromLineEnd;
    const toEnd = edge.toLineEnd;
    // The points on the cards themselves.
    let a = add(bezier.from, fromDir, -END_GAP);
    let l = add(bezier.to, toDir, -END_GAP);

    // Elbow lines sharing a side of a card are spread out along it.
    const spread = path === "elbow" ? this.spreadEnds(edge, fromSide, toSide) : null;
    const fromSlot = spread?.from?.slot ?? { offset: 0, lane: 0 };
    const toSlot = spread?.to?.slot ?? { offset: 0, lane: 0 };
    if (path !== "elbow") this.forgetLayout(edge);
    a = add(a, alongSide(fromSide), fromSlot.offset);
    l = add(l, alongSide(toSide), toSlot.offset);

    // Facing ends that nearly line up are nudged along their sides until they do.
    // (Both ends have a side, so both are there.)
    const fromNode = edge.from?.node;
    const toNode = edge.to?.node;
    const fromBox: Box | undefined = fromNode?.getBBox?.();
    const toBox: Box | undefined = toNode?.getBBox?.();
    const aligned = alignFacingEnds(
      { point: a, side: fromSide, box: fromBox, fixed: isPointed(fromNode, fromSide) },
      { point: l, side: toSide, box: toBox, fixed: isPointed(toNode, toSide) },
      (fromEnd ? END_GAP : 0) + (toEnd ? END_GAP : 0),
    );
    if (aligned) {
      a = aligned.from;
      l = aligned.to;
    }
    // Where the line starts and ends when there's an arrowhead.
    const s = add(a, fromDir, END_GAP);
    const c = add(l, toDir, END_GAP);

    let points: Point[];
    // The stretch of an elbow line that can be dragged, if it has one.
    let handle: { bend: Bend; from: Point; to: Point } | null = null;
    if (aligned && path === "elbow") {
      if (fromEnd?.el) fromEnd.el.style.transform = arrowTransform(a, -fromDir.x, -fromDir.y);
      if (toEnd?.el) toEnd.el.style.transform = arrowTransform(l, -toDir.x, -toDir.y);
      points = [fromEnd ? s : a, toEnd ? c : l];
    } else if (path === "straight") {
      const toward = unit(l.x - a.x, l.y - a.y);
      // Leave room for arrowheads, and point them along the line.
      const start = fromEnd ? add(a, toward, END_GAP) : a;
      const end = toEnd ? add(l, toward, -END_GAP) : l;
      if (fromEnd?.el) fromEnd.el.style.transform = arrowTransform(a, -toward.x, -toward.y);
      if (toEnd?.el) toEnd.el.style.transform = arrowTransform(l, toward.x, toward.y);
      points = [start, end];
    } else {
      let p1 = add(s, fromDir, ELBOW_LEAD);
      let p2 = add(c, toDir, ELBOW_LEAD);
      const boxes = [fromBox, toBox].filter(Boolean) as Box[];
      // Arrowheads keep Obsidian's placement: they already face the card's side.
      const start = fromEnd ? s : a;
      const end = toEnd ? c : l;
      // Cards close together leave no room for two full leads: share what there is.
      const fitted = fitFacingLeads(start, p1, p2, end, fromSide, toSide);
      if (fitted) ({ p1, p2 } = fitted);
      // An end moved along its side takes its arrowhead with it.
      if (fromSlot.offset && fromEnd?.el) fromEnd.el.style.transform = arrowTransform(a, -fromDir.x, -fromDir.y);
      if (toSlot.offset && toEnd?.el) toEnd.el.style.transform = arrowTransform(l, -toDir.x, -toDir.y);
      // Each end's lane pushes the middle stretch away from its own card.
      const lane = spread?.from?.shared || spread?.to?.shared ? {
        x: fromDir.x * fromSlot.lane + toDir.x * toSlot.lane,
        y: fromDir.y * fromSlot.lane + toDir.y * toSlot.lane,
      } : undefined;
      points = routeElbow(start, p1, p2, end, boxes, lane);

      const bend = getBend(edge, fromDir, toDir, p1, p2);
      if (bend) {
        const { axis } = bend;
        const across = axis === "x" ? "y" : "x";
        if (bend.value !== null) {
          // Dragged: both ends stay put, only the middle stretch moves.
          const value = Math.min(bend.max, Math.max(bend.min, bend.value));
          const m1: Point = { ...start, [axis]: value };
          const m2: Point = { ...end, [axis]: value };
          points = [start, m1, m2, end];
          handle = { bend, from: m1, to: m2 };
        } else if (
          points.length === 4 &&
          Math.abs(points[1][axis] - points[2][axis]) < 0.01 &&
          Math.abs(points[1][across] - points[2][across]) > 0.5
        ) {
          handle = { bend, from: points[1], to: points[2] };
        }
      }
    }
    this.placeBendHandle(edge, handle);

    points = dedupe(points);
    const d = points.map((p, i) => `${i ? "L" : "M"}${round(p.x)} ${round(p.y)}`).join(" ");
    edge.path?.interaction?.setAttribute("d", d);
    edge.path?.display?.setAttribute("d", d);

    // Unless it's been moved, the label sits at bezier(0.5). Bend the control points so that lands on
    // the middle of our line (or wherever clears the labels next to it): B(0.5) = (from + 3·cp1 + 3·cp2 + to) / 8.
    const mid = path === "elbow" ? this.placeLabel(edge, points) : pointAlong(points, 0.5);
    const cp = { x: (8 * mid.x - bezier.from.x - bezier.to.x) / 6, y: (8 * mid.y - bezier.from.y - bezier.to.y) / 6 };
    edge.bezier = { ...bezier, cp1: cp, cp2: cp, path: d };
    try { edge.labelElement?.render?.(); } catch { /* ignore */ }
  }

  // ---------- lines sharing a side ----------

  /** The edges with an end on this card. */
  private edgesOf(canvas: Canvas | undefined, node: CanvasNode | undefined): LineEdge[] {
    if (!canvas || !node) return [];
    try {
      const found = canvas.getEdgesForNode?.(node);
      if (Array.isArray(found)) return found;
    } catch { /* ignore */ }
    return this.getEdges(canvas).filter(e => e?.from?.node === node || e?.to?.node === node);
  }

  /** Redraw these lines (not ones being redrawn already). */
  private redraw(edges: Iterable<LineEdge | undefined>) {
    for (const edge of new Set(edges)) {
      if (!edge || this.busy.has(edge)) continue;
      try { edge.updatePath?.(); } catch { /* ignore */ }
    }
  }

  /** How much of `side` of this card lines may spread over (see `spreadSide`'s band). */
  private spreadBand(node: CanvasNode | undefined, side: Side): number {
    if (isPointed(node, side)) return 0;
    let shape: unknown;
    try { shape = node?.getData?.()?.[SHAPE_KEY]; } catch { /* ignore */ }
    return typeof shape !== "string" || FLAT_SHAPES.has(shape) ? 1 : ROUNDED_BAND;
  }

  /** Where each line with an end on `side` of this card attaches, keyed `${edge.id}:${from|to}`. */
  private sideSlots(canvas: Canvas | undefined, node: CanvasNode | undefined, side: Side): Map<string, SideSlot> | null {
    const box: Box | undefined = node?.getBBox?.();
    if (!box) return null;
    const entries: Array<{ key: string; other: Point }> = [];
    for (const e of this.edgesOf(canvas, node)) {
      for (const [end, other] of [["from", "to"], ["to", "from"]] as const) {
        const here = e?.[end];
        const there = e?.[other];
        if (here?.node !== node || here?.side !== side || !there?.side || !SIDE_DIR[there.side]) continue;
        const otherBox: Box | undefined = there.node?.getBBox?.();
        if (!otherBox) continue;
        entries.push({ key: `${e.id}:${end}`, other: sideMiddle(otherBox, there.side) });
      }
    }
    if (entries.length < 2) return null;
    return spreadSide(box, side, entries, this.spreadBand(node, side));
  }

  /**
   * Where this line's ends go on their sides, when they share them with other
   * lines. Lines whose place has changed because of this one (it moved, was
   * added, or switched sides) are redrawn too.
   */
  private spreadEnds(edge: LineEdge, fromSide: Side, toSide: Side): SpreadEnds {
    const canvas = edge.canvas;
    const previous = edge[SPREAD];
    const result: SpreadEnds = { from: null, to: null };
    const stale: LineEdge[] = [];

    for (const [end, side] of [["from", fromSide], ["to", toSide]] as const) {
      const node = edge[end]?.node;
      const slots = this.sideSlots(canvas, node, side);
      const slot = slots?.get(`${edge.id}:${end}`) ?? { offset: 0, lane: 0 };
      result[end] = { node, side, slot, shared: !!slots };

      // Others on this side whose place doesn't match what they last drew.
      for (const other of this.edgesOf(canvas, node)) {
        if (other === edge) continue;
        for (const otherEnd of ["from", "to"] as const) {
          if (other[otherEnd]?.node !== node || other[otherEnd]?.side !== side) continue;
          const want = slots?.get(`${other.id}:${otherEnd}`) ?? { offset: 0, lane: 0 };
          const had = other[SPREAD]?.[otherEnd];
          const hadSlot = had && had.node === node && had.side === side ? had.slot : { offset: 0, lane: 0 };
          if (want.offset !== hadSlot.offset || want.lane !== hadSlot.lane) stale.push(other);
        }
      }
      // This end moved to another side or card: close up the gap it left.
      const before = previous?.[end];
      if (before && (before.node !== node || before.side !== side)) {
        stale.push(...this.edgesOf(canvas, before.node).filter(e => e !== edge));
      }
    }

    edge[SPREAD] = result;
    if (stale.length) this.afterReroute(edge, () => this.redraw(stale));
    return result;
  }

  /**
   * Put the line's label (if it's Obsidian's own, unmoved) where it doesn't
   * cover the labels of lines it shares a card with. Lines are placed in
   * order of id: each one keeps clear of the ones before it, and the ones
   * after it are redrawn when it moves into their way (or out of it).
   */
  private placeLabel(edge: LineEdge, points: Point[]): Point {
    const old = edge[LABEL_BOX];
    const text: unknown = edge.label;
    let moved = false;
    try { moved = !!(edge.unknownData ?? edge.getData?.())?.[LABEL_POS_KEY]; } catch { /* ignore */ }
    if (typeof text !== "string" || !text.trim() || moved) {
      edge[LABEL_BOX] = null;
      if (old) this.afterReroute(edge, () => this.redraw(this.laterNeighbours(edge)));
      return pointAlong(points, 0.5);
    }

    const el = edge.labelElement?.wrapperEl?.firstElementChild as HTMLElement | null | undefined;
    const size = {
      w: el?.offsetWidth || Math.min(240, text.length * 7 + 16),
      h: el?.offsetHeight || 24,
    };
    const id = String(edge.id ?? "");
    const taken: Box[] = [];
    for (const other of this.neighbours(edge)) {
      const box = other[LABEL_BOX];
      if (box && String(other.id ?? "") < id) taken.push(box);
    }
    const spot = pickLabelSpot(points, size, taken);
    const box: Box = {
      minX: spot.point.x - size.w / 2, maxX: spot.point.x + size.w / 2,
      minY: spot.point.y - size.h / 2, maxY: spot.point.y + size.h / 2,
    };
    edge[LABEL_BOX] = box;

    if (!old || Math.abs(old.minX - box.minX) > 0.5 || Math.abs(old.minY - box.minY) > 0.5) {
      const later = this.laterNeighbours(edge).filter(other => {
        const theirs = other[LABEL_BOX];
        if (!theirs) return false;
        const centre = { x: (theirs.minX + theirs.maxX) / 2, y: (theirs.minY + theirs.maxY) / 2 };
        // Theirs was pushed aside (maybe by this one), or this one now lands near it.
        return (other.path?.display && !nearMiddle(other, centre)) || boxesNear(theirs, box) || (old && boxesNear(theirs, old));
      });
      if (later.length) this.afterReroute(edge, () => this.redraw(later));
    }
    return spot.point;
  }

  /** Edges sharing a card with this one. */
  private neighbours(edge: LineEdge): LineEdge[] {
    const set = new Set([...this.edgesOf(edge.canvas, edge.from?.node), ...this.edgesOf(edge.canvas, edge.to?.node)]);
    set.delete(edge);
    return Array.from(set);
  }

  private laterNeighbours(edge: LineEdge): LineEdge[] {
    const id = String(edge.id ?? "");
    return this.neighbours(edge).filter(other => String(other.id ?? "") > id);
  }

  /** Drop what we remembered about this line's layout: it's no longer an elbow line. */
  private forgetLayout(edge: LineEdge) {
    delete edge[SPREAD];
    delete edge[LABEL_BOX];
  }

  /** Run `fn` once this line is drawn, so the lines it redraws see where it is now. */
  private pending = new Map<LineEdge, Array<() => void>>();
  private afterReroute(edge: LineEdge, fn: () => void) {
    const list = this.pending.get(edge);
    if (list) list.push(fn);
    else this.pending.set(edge, [fn]);
  }

  // ---------- dragging the bend ----------

  /** Put the invisible grab strip over the middle stretch of an elbow line, or take it away. */
  private placeBendHandle(edge: LineEdge, handle: { bend: Bend; from: Point; to: Point } | null) {
    let el = edge[BEND_HANDLE];
    if (!handle || !edge.lineGroupEl) {
      if (el) {
        el.remove();
        this.bendHandles.delete(el);
        delete edge[BEND_HANDLE];
      }
      return;
    }
    if (!el || !this.bendHandles.has(el)) {
      el = createSvg("path");
      el.classList.add(BEND_HANDLE_CLASS);
      edge[BEND_HANDLE] = el;
      this.bendHandles.add(el);
      this.wireBendDrag(edge, el);
    }
    if (el.parentNode !== edge.lineGroupEl) edge.lineGroupEl.appendChild(el);
    el.setAttribute("d", `M${round(handle.from.x)} ${round(handle.from.y)} L${round(handle.to.x)} ${round(handle.to.y)}`);
    el.dataset.axis = handle.bend.axis;
    el.canvasflowBend = { bend: handle.bend, value: handle.from[handle.bend.axis] };
  }

  /** Drag the middle stretch sideways. A press that doesn't move stays a click (which selects the line). */
  private wireBendDrag(edge: LineEdge, el: BendHandleEl) {
    let suppressClick = false;
    el.addEventListener("click", evt => {
      if (!suppressClick) return;
      suppressClick = false;
      evt.preventDefault();
      evt.stopImmediatePropagation();
    });

    el.addEventListener("pointerdown", (down: PointerEvent) => {
      const canvas = edge.canvas;
      const current = el.canvasflowBend;
      if (!down.isPrimary || down.button !== 0 || !canvas || canvas.readonly || !current) return;
      // Otherwise Obsidian would pull the nearer end off its card.
      down.stopPropagation();
      down.preventDefault();
      suppressClick = false;

      const doc = el.ownerDocument;
      const { bend, value: startValue } = current;
      const pointer = canvas.posFromEvt?.(down);
      if (!pointer) return;
      const before = JSON.stringify(edge.unknownData?.[BEND_KEY] ?? null);
      let dragging = false;

      const move = (evt: PointerEvent) => {
        if (!dragging) {
          if (Math.hypot(evt.clientX - down.clientX, evt.clientY - down.clientY) < BEND_DRAG_THRESHOLD) return;
          dragging = true;
          el.classList.add("is-dragging");
          try { if (!canvas.selection?.has(edge)) canvas.selectOnly?.(edge); } catch { /* ignore */ }
        }
        evt.preventDefault();
        const at = canvas.posFromEvt?.(evt);
        if (!at) return;
        let value = startValue + at[bend.axis] - pointer[bend.axis];
        value = Math.min(bend.max, Math.max(bend.min, value));
        const snap = BEND_SNAP / (canvas.scale || 1);
        if (bend.snap !== undefined && Math.abs(value - bend.snap) <= snap) value = bend.snap;
        edge.unknownData = { ...(edge.unknownData ?? {}), [BEND_KEY]: bend.store(value) };
        try { edge.updatePath?.(); } catch { /* ignore */ }
      };
      const end = () => {
        doc.removeEventListener("pointermove", move, true);
        doc.removeEventListener("pointerup", end, true);
        doc.removeEventListener("pointercancel", end, true);
        if (!dragging) return;
        el.classList.remove("is-dragging");
        suppressClick = true;
        doc.defaultView?.setTimeout(() => { suppressClick = false; }, 0);
        if (JSON.stringify(edge.unknownData?.[BEND_KEY] ?? null) !== before) {
          try { canvas.requestSave?.(); } catch { /* ignore */ }
        }
      };
      doc.addEventListener("pointermove", move, true);
      doc.addEventListener("pointerup", end, true);
      doc.addEventListener("pointercancel", end, true);
    });
  }

  // ---------- action bar ----------

  /** Add the "Line style" button when the selection includes lines. */
  renderButtons(canvas: Canvas | undefined, insert: (btn: HTMLElement) => void, makeButton: (icon: string, label: string, active?: boolean) => HTMLButtonElement) {
    if (!canvas) return;
    const selection = Array.from(canvas.selection ?? []);
    const edges = selection.filter(item => this.isEdge(item));
    if (!edges.length) return;

    const options = edges.map(e => this.getOptions(e));
    const styleOf = (o: LineOptions): LineStyle => o.style ?? "solid";
    const widthOf = (o: LineOptions) => o.width ?? DEFAULT_WIDTH;
    const customized = options.some(o => o.style || (o.width && o.width !== DEFAULT_WIDTH));

    const update = (change: (o: LineOptions) => LineOptions) => {
      for (const edge of edges) this.setOptions(edge, change(this.getOptions(edge)));
      pushHistory(canvas);
      try { canvas.requestSave?.(); } catch { /* ignore */ }
      try { canvas.menu?.render?.(); } catch { /* ignore */ }
    };

    const button = makeButton("pencil-line", edges.length > 1 ? "Line styles" : "Line style", customized);
    button.addEventListener("click", evt => {
      evt.preventDefault();
      evt.stopPropagation();
      showStrokeMenu(button, options.map(o => ({ style: styleOf(o), width: widthOf(o) })), choice =>
        update(o => ({
          ...o,
          ...(choice.style ? { style: choice.style === "solid" ? undefined : choice.style } : {}),
          ...(choice.width ? { width: choice.width } : {}),
        })));
    });
    insert(button);

    const ends = edges.map(e => this.getEnd(e));
    const shared = ends.every(k => k === ends[0]) ? ends[0] : undefined;
    const endButton = makeButton(`canvasflow-end-${shared ?? "arrow"}`, edges.length > 1 ? "Line ends" : "Line end", ends.some(Boolean));
    endButton.addEventListener("click", evt => {
      evt.preventDefault();
      evt.stopPropagation();
      // Obsidian's own menu, like the canvas's: native menus leave out the icons.
      const menu = new Menu().setUseNativeMenu(false);
      for (const [value, label] of ENDS) {
        menu.addItem(item => item
          .setTitle(label)
          .setIcon(`canvasflow-end-${value ?? "arrow"}`)
          .setChecked(ends.every(k => k === value))
          .onClick(() => {
            for (const edge of edges) this.setEnd(edge, value);
            pushHistory(canvas);
            try { canvas.requestSave?.(); } catch { /* ignore */ }
            try { canvas.menu?.render?.(); } catch { /* ignore */ }
          }));
      }
      const rect = endButton.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
    });
    insert(endButton);
  }

  // ---------- bottom bar ----------

  /** The curved / straight / elbow button in the bar at the bottom of the canvas. */
  private addPathButton(canvas: Canvas) {
    const bar = canvas.cardMenuEl ?? canvas.wrapperEl?.querySelector?.<HTMLElement>(".canvas-card-menu");
    if (!bar || bar.querySelector(`.${PATH_BUTTON_CLASS}`)) return;

    const button = createDiv();
    button.className = `canvas-card-menu-button ${PATH_BUTTON_CLASS}`;
    button.addEventListener("click", evt => {
      evt.preventDefault();
      evt.stopPropagation();
      const current = this.getPath(canvas);
      // Obsidian's own menu, like the canvas's: native menus leave out the icons.
      const menu = new Menu().setUseNativeMenu(false);
      for (const [value, label, icon] of PATHS) {
        menu.addItem(item => item
          .setTitle(label)
          .setIcon(icon)
          .setChecked(current === value)
          .onClick(() => this.setPath(canvas, value)));
      }
      const rect = button.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.top - 4 }, button.ownerDocument);
    });
    bar.appendChild(button);
    this.register(() => button.remove());
    this.updatePathButton(canvas);
  }

  /** Show the current path type on the bottom-bar button (also after undo). */
  updatePathButton(canvas: Canvas | undefined) {
    // Called with a line's canvas, which it may not have yet.
    if (!canvas) return;
    const bar = canvas.cardMenuEl ?? canvas.wrapperEl?.querySelector?.<HTMLElement>(".canvas-card-menu");
    const button = bar?.querySelector<HTMLElement>(`.${PATH_BUTTON_CLASS}`);
    if (!button) return;
    const path = this.getPath(canvas);
    if (button.dataset.path === path) return;
    const [, label, icon] = PATHS.find(([value]) => value === path) ?? PATHS[0];
    button.dataset.path = path;
    button.empty();
    setIcon(button, icon);
    button.setAttribute("aria-label", `Line shape: ${label.toLowerCase()}`);
    setTooltip(button, `Line shape: ${label.toLowerCase()}`, { placement: "top" });
  }
}

// ---------- shared menu ----------

/**
 * The style and thickness menu, shared by lines and shape outlines.
 * `current` holds each selected item's style and width; a choice reports
 * only what was picked.
 */
export function showStrokeMenu(
  anchor: HTMLElement,
  current: Array<{ style: LineStyle; width: number }>,
  onPick: (choice: { style?: LineStyle; width?: number }) => void,
) {
  registerIcons();
  // Obsidian's own menu, like the canvas's: native menus leave out the icons.
  const menu = new Menu().setUseNativeMenu(false);
  for (const [value, label, icon] of STYLES) {
    menu.addItem(item => item
      .setTitle(label)
      .setIcon(icon)
      .setChecked(current.every(c => c.style === value))
      .onClick(() => onPick({ style: value })));
  }
  menu.addSeparator();
  for (const [value, label] of WIDTHS) {
    menu.addItem(item => item
      .setTitle(label)
      .setIcon(`canvasflow-width-${value}`)
      .setChecked(current.every(c => c.width === value))
      .onClick(() => onPick({ width: value })));
  }
  const rect = anchor.getBoundingClientRect();
  menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
}

/** Add the canvas's current state to its undo history. */
function pushHistory(canvas: Canvas) {
  try {
    if (!canvas.pushHistory) return;
    const data = canvas.getData?.();
    if (data) canvas.pushHistory(data);
  } catch { /* ignore */ }
}

// ---------- geometry ----------

/** Does this card's shape come to a point in the middle of `side`? */
function isPointed(node: CanvasNode | undefined, side: Side): boolean {
  try {
    const id = node?.getData?.()?.[SHAPE_KEY];
    return typeof id === "string" && !!(POINTED_SIDES as Record<string, string[]>)[id]?.includes(side);
  } catch { return false; }
}

/**
 * Whether an elbow line between these two sides has a middle stretch that can
 * be dragged, and where. Only lines whose ends run the same way do: left or
 * right sides at both ends (a vertical middle stretch, moved along x), or top
 * or bottom at both (a horizontal one, moved along y).
 *
 * - Sides facing opposite ways (a Z): the bend sits between the two leads,
 *   stored as `at`, a fraction of the way from the first lead to the second,
 *   so it keeps its place as the cards move.
 * - Sides facing the same way (a U): the bend sits beyond both leads, stored
 *   as `out`, the distance past the farther one.
 */
function getBend(edge: LineEdge, fromDir: Point, toDir: Point, p1: Point, p2: Point): Bend | null {
  const axis = fromDir.x !== 0 && toDir.x !== 0 ? "x" : fromDir.y !== 0 && toDir.y !== 0 ? "y" : null;
  if (!axis) return null;
  const across = axis === "x" ? "y" : "x";
  // In line with each other: nothing to bend.
  if (Math.abs(p1[across] - p2[across]) < 0.5) return null;

  const a1 = p1[axis];
  const a2 = p2[axis];
  const dir = fromDir[axis];
  const stored = edge.unknownData?.[BEND_KEY];
  const isObject = typeof stored === "object" && stored !== null;
  const number = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

  if (dir === toDir[axis]) {
    const outer = dir > 0 ? Math.max(a1, a2) : Math.min(a1, a2);
    const far = outer + dir * BEND_MAX_OUT;
    const out = number(isObject && "out" in stored ? stored.out : undefined);
    return {
      axis,
      min: Math.min(outer, far),
      max: Math.max(outer, far),
      value: out === null ? null : outer + dir * Math.max(0, out),
      store: value => ({ out: round(Math.max(0, (value - outer) * dir)) }),
    };
  }

  // The second card has to be far enough ahead of the first for a Z to fit.
  const span = a2 - a1;
  if (span * dir < 1) return null;
  const at = number(isObject && "at" in stored ? stored.at : undefined);
  return {
    axis,
    min: Math.min(a1, a2),
    max: Math.max(a1, a2),
    snap: (a1 + a2) / 2,
    value: at === null ? null : a1 + span * Math.min(1, Math.max(0, at)),
    store: value => ({ at: Math.round(((value - a1) / span) * 10000) / 10000 }),
  };
}

function add(p: Point, dir: Point, length: number): Point {
  return { x: p.x + dir.x * length, y: p.y + dir.y * length };
}

function unit(x: number, y: number): Point {
  const length = Math.hypot(x, y);
  return length ? { x: x / length, y: y / length } : { x: 0, y: 1 };
}

/** Arrowheads point "up" at 0deg; rotate one to point along (dx, dy), its tip at `tip`. */
/**
 * Points for a circle or cross the size of Obsidian's arrowhead. The arrow's
 * tip is at 0,0 and it reaches back along +y, so the shape does the same.
 */
function endPoints(kind: EndKind, arrow: string): string {
  const nums = arrow.split(/[\s,]+/).map(Number).filter(Number.isFinite);
  let half = 0, length = 0;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    half = Math.max(half, Math.abs(nums[i]));
    length = Math.max(length, nums[i + 1]);
  }
  if (!half || !length) { half = 6.5; length = 10.4; }
  const r = Math.min(half, length / 2) * 0.9;
  const pts: Array<[number, number]> = [];
  if (kind === "circle") {
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      pts.push([Math.cos(a) * r, r + Math.sin(a) * r]);
    }
  } else {
    // A plus sign turned 45 degrees. Its arms run corner to corner, so it's
    // drawn larger than the circle to look the same size; it still starts at the tip.
    const arm = r * 1.15;
    const w = arm * 0.2;
    const plus: Array<[number, number]> = [[w, arm], [w, w], [arm, w], [arm, -w], [w, -w], [w, -arm], [-w, -arm], [-w, -w], [-arm, -w], [-arm, w], [-w, w], [-w, arm]];
    const c = Math.SQRT1_2;
    const middle = (arm + w) * c;
    for (const [x, y] of plus) pts.push([(x - y) * c, middle + (x + y) * c]);
  }
  return pts.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");
}

function arrowTransform(tip: Point, dx: number, dy: number): string {
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return `translate(${round(tip.x)}px, ${round(tip.y)}px) rotate(${round(angle)}deg)`;
}

function dedupe(points: Point[]): Point[] {
  return points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.01);
}

/** Is the label at `centre` sitting at the middle of this line (where it goes when nothing is in its way)? */
function nearMiddle(edge: LineEdge, centre: Point): boolean {
  try {
    const path = edge.path?.display;
    if (!path) return true;
    const total = path.getTotalLength();
    const p = path.getPointAtLength(total / 2);
    return Math.hypot(p.x - centre.x, p.y - centre.y) < 1;
  } catch { return true; }
}

/** Do these boxes overlap, or nearly? */
function boxesNear(a: Box, b: Box, pad = 8): boolean {
  return a.minX - pad < b.maxX && b.minX - pad < a.maxX && a.minY - pad < b.maxY && b.minY - pad < a.maxY;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
