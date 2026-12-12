/**
 * Types for the parts of Obsidian's live Canvas that CanvasFlow uses.
 *
 * Obsidian doesn't publish these, and they can change between versions, so
 * every member is optional: check before use (`canvas.selectOnly?.(edge)`),
 * the same as the code always has. Describe only what CanvasFlow touches.
 * A file that needs more can extend these interfaces locally.
 */

import type { TFile, View } from "obsidian";
import type { CanvasDoc, CardData, LineData, NodeSide } from "./canvasData";
import type { Point } from "./elbowRoute";

export type { Point };

/** A rectangle by its edges, as `getBBox()` gives it. */
export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A card or group on the canvas. */
export interface CanvasNode {
  id: string;
  canvas?: Canvas;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  nodeEl?: HTMLElement;
  containerEl?: HTMLElement;
  contentEl?: HTMLElement;
  /** A text card's editor, when it has one. */
  child?: { editMode?: CanvasEditMode; [key: string]: unknown };
  /** Fields Obsidian doesn't know, kept as they are in the file (CanvasFlow's own fields). */
  unknownData?: Record<string, unknown>;
  getData?(): CardData;
  setData?(data: CardData, addHistory?: boolean): void;
  getBBox?(): BBox;
  render?(): void;
  attach?(): void;
  startEditing?(): void;
  [key: string]: unknown;
}

/** The editor inside a text card while it's being edited. */
export interface CanvasEditMode {
  iframeEl?: HTMLIFrameElement;
  [key: string]: unknown;
}

/** One end of a line. */
export interface CanvasEdgeEnd {
  node: CanvasNode;
  side?: NodeSide;
  end?: string;
}

/** The SVG paths Obsidian draws a line with. */
export interface CanvasEdgePath {
  display?: SVGPathElement;
  interaction?: SVGPathElement;
}

/** An arrowhead element at one end of a line. */
export interface CanvasLineEnd {
  el?: SVGElement;
  [key: string]: unknown;
}

/** A line on the canvas. */
export interface CanvasEdge {
  id: string;
  canvas?: Canvas;
  from?: CanvasEdgeEnd;
  to?: CanvasEdgeEnd;
  label?: string;
  color?: string;
  initialized?: boolean;
  path?: CanvasEdgePath;
  /** Where the line starts and ends, just off each card. */
  bezier?: { from: Point; to: Point; [key: string]: unknown };
  lineGroupEl?: SVGGElement;
  lineEndGroupEl?: SVGGElement;
  labelElement?: { wrapperEl?: HTMLElement; textareaEl?: HTMLTextAreaElement; [key: string]: unknown };
  fromLineEnd?: CanvasLineEnd;
  toLineEnd?: CanvasLineEnd;
  /** Fields Obsidian doesn't know, kept as they are in the file (CanvasFlow's own fields). */
  unknownData?: Record<string, unknown>;
  getData?(): LineData;
  setData?(data: LineData, addHistory?: boolean): void;
  getCenter?(): Point;
  updatePath?(): void;
  render?(): void;
  editLabel?(): void;
  [key: string]: unknown;
}

/** Anything that can be selected on the canvas. */
export type CanvasItem = CanvasNode | CanvasEdge;

/** The canvas itself. */
export interface Canvas {
  nodes?: Map<string, CanvasNode>;
  edges?: Map<string, CanvasEdge>;
  selection?: Set<CanvasItem>;
  readonly?: boolean;
  data?: CanvasDoc;
  wrapperEl?: HTMLElement;
  canvasEl?: HTMLElement;
  cardMenuEl?: HTMLElement;
  menu?: { menuEl?: HTMLElement; render?(): void; [key: string]: unknown };
  canvasRect?: DOMRect;
  /** The viewport: its center (`x`, `y`) and zoom. */
  x?: number;
  y?: number;
  zoom?: number;
  scale?: number;
  tx?: number;
  ty?: number;
  tZoom?: number;
  dragTempNode?: unknown;
  getData?(): CanvasDoc;
  importData?(data: CanvasDoc, clear?: boolean): CanvasItem[] | undefined;
  requestSave?(): void;
  pushHistory?(data: CanvasDoc): void;
  posFromEvt?(evt: MouseEvent): Point;
  posCenter?(): Point;
  select?(item: CanvasItem): void;
  selectOnly?(item: CanvasItem): void;
  toggleSelect?(item: CanvasItem): void;
  deselectAll?(): void;
  getEdgesForNode?(node: CanvasNode): CanvasEdge[];
  createTextNode?(options: Record<string, unknown>): CanvasNode;
  setViewport?(x: number, y: number, zoom: number): void;
  markViewportChanged?(): void;
  zoomToSelection?(): void;
  zoomToFit?(): void;
  zoomCenter?: unknown;
  [key: string]: unknown;
}

/** A canvas tab. */
export interface CanvasView extends View {
  canvas?: Canvas;
  file?: TFile | null;
  save?(): void;
}

/** A method being wrapped, as `patchProto` hands it over. */
export type OrigMethod = (this: unknown, ...args: unknown[]) => unknown;
/** Any function: what a wrapper may return, whatever its `this` and arguments. */
export type WrappedMethod = (this: never, ...args: never[]) => unknown;
/** Swaps a prototype's method for `wrap(orig)` (and puts it back on unload). */
export type PatchProto = (proto: unknown, method: string, wrap: (orig: OrigMethod) => WrappedMethod) => void;

/** True if the view is a canvas tab. */
export function isCanvasView(view: View | null | undefined): view is CanvasView {
  return view?.getViewType() === "canvas";
}
