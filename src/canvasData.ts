/**
 * Types for the data saved in a .canvas file: the JSON Canvas format
 * (see Obsidian's `obsidian/canvas` types) plus the fields CanvasFlow adds.
 *
 * The data comes from a file anyone can edit, so every CanvasFlow field is
 * optional and may hold something unexpected. Fields CanvasFlow doesn't know
 * are kept as they are, typed `unknown`.
 */

import type { NodeSide, EdgeEnd } from "obsidian/canvas";

export type { NodeSide, EdgeEnd };

/** A label beyond a line's first, at `at` (0 to 1) along it, optionally just off it. */
export interface StoredLabel {
  text: string;
  at: number;
  side?: 1 | -1;
}

/** Where a line's first label sits, when it has been moved. */
export interface StoredLabelPos {
  at: number;
  side?: 1 | -1;
}

/** A line's or shape outline's style. */
export interface StrokeOptions {
  style?: "dashed" | "dotted";
  width?: number;
}

/** A text card's formatting. */
export interface StoredTextStyle {
  align?: "left" | "center" | "right";
  bold?: boolean;
  italic?: boolean;
}

/** A card or group in a .canvas file. */
export interface CardData {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  /** Text cards. */
  text?: string;
  /** File cards. */
  file?: string;
  subpath?: string;
  /** Link cards. */
  url?: string;
  /** Groups. */
  label?: string;

  canvasflowShape?: string;
  canvasflowShapeLine?: StrokeOptions;
  canvasflowText?: StoredTextStyle;
  canvasflowLocked?: boolean;
  canvasflowMermaidId?: string;
  canvasflowDiagram?: string;
  canvasflowState?: string;
  canvasflowMindmapRoot?: boolean;
  canvasflowIcon?: string;
  canvasflowNote?: boolean;
  [key: string]: unknown;
}

/** The arrowhead kinds a class-diagram line's ends stand for. */
export interface ClassEnds {
  from?: string;
  to?: string;
}

/** A line in a .canvas file. */
export interface LineData {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: NodeSide;
  toSide?: NodeSide;
  fromEnd?: EdgeEnd;
  toEnd?: EdgeEnd;
  color?: string;
  label?: string;

  canvasflowLine?: StrokeOptions;
  canvasflowLabels?: StoredLabel[];
  canvasflowLabelPos?: StoredLabelPos;
  canvasflowBend?: unknown;
  canvasflowClassEnds?: ClassEnds;
  /** Circle or cross ends in place of arrows, on whichever ends have one. */
  canvasflowEnd?: "circle" | "cross";
  [key: string]: unknown;
}

/** The tie between a canvas and the note whose Mermaid block it shows. */
export interface MermaidLink {
  id: string;
  note?: string;
}

/** A whole .canvas file. */
export interface CanvasDoc {
  nodes?: CardData[];
  edges?: LineData[];
  canvasflowLinePath?: string;
  canvasflowMermaidLink?: MermaidLink;
  [key: string]: unknown;
}

/** The cards in a canvas, skipping anything that isn't one. */
export function cardsOf(data: CanvasDoc | null | undefined): CardData[] {
  return Array.isArray(data?.nodes) ? data.nodes.filter(isCard) : [];
}

/** The lines in a canvas, skipping anything that isn't one. */
export function linesOf(data: CanvasDoc | null | undefined): LineData[] {
  return Array.isArray(data?.edges) ? data.edges.filter(isLine) : [];
}

function isCard(value: unknown): value is CardData {
  if (!value || typeof value !== "object") return false;
  const n = value as Record<string, unknown>;
  return typeof n.id === "string" && typeof n.type === "string";
}

function isLine(value: unknown): value is LineData {
  if (!value || typeof value !== "object") return false;
  const e = value as Record<string, unknown>;
  return typeof e.id === "string" && typeof e.fromNode === "string" && typeof e.toNode === "string";
}

/** Parse a .canvas file's text, or null if it isn't a JSON object. */
export function parseCanvas(text: string): CanvasDoc | null {
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? (data as CanvasDoc) : null;
  } catch {
    return null;
  }
}
