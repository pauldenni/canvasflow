/**
 * Mermaid mindmaps on a canvas, both ways.
 *
 * A mindmap is a tree written as an indented outline. On the canvas each idea
 * is a card and each branch is a line without arrows, laid out with the root
 * in the middle and its branches spread to the right and left.
 *
 * Mermaid can't colour mindmap ideas or branches, so colours are kept on the
 * canvas only. Groups aren't part of a mindmap: they're left on the canvas and
 * out of the code. Icons (`::icon(...)`) are kept on their card and written back.
 */

import { CanvasDoc, CardData, LineData } from "./canvasData";
import {
  ExportedEdge, MermaidExportOptions, MermaidExportResult, byPosition, exportedText, prepareExport, quote,
} from "./mermaidExport";
import { FlowEdge, FlowNode, Flowchart, ID, MermaidParseError, cleanText, codeLines } from "./mermaidParse";

/** Marks the card at the middle of a mindmap. */
export const ROOT_KEY = "canvasflowMindmapRoot";
/** A mindmap idea's icon, the `fa fa-book` in `::icon(fa fa-book)`. */
export const ICON_KEY = "canvasflowIcon";

export const MINDMAP_RESERVED = /^(mindmap)$/i;

/** Mermaid's mindmap brackets: opening, closing, and the CanvasFlow shape. Longest first. */
const BRACKETS: Array<[string, string, string]> = [
  ["((", "))", "ellipse"],
  ["))", "((", "star"],
  ["{{", "}}", "hexagon"],
  ["(", ")", "terminator"],
  [")", "(", "cloud"],
  ["[", "]", "rectangle"],
];
const SHAPE_BRACKETS = new Map(BRACKETS.map(([open, close, shape]) => [shape, [open, close]]));

/** A name for an idea written without one: its text, as letters, digits and underscores. */
export function nameFromText(text: string): string {
  const name = text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");
  return name || "idea";
}

export function parseMindmap(source: string): Flowchart {
  const lines = codeLines(source);
  let headerAt = -1;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].replace(/%%\{.*?\}%%/g, "").trim();
    if (!text || text.startsWith("%%")) continue;
    headerAt = i;
    break;
  }
  if (headerAt < 0) throw new MermaidParseError("There's no Mermaid code to read");
  if (!/^mindmap\s*$/i.test(lines[headerAt].trim())) throw new MermaidParseError("A mindmap starts with mindmap", headerAt + 1);

  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const used = new Set<string>();
  const stack: Array<{ indent: number; id: string }> = [];
  let root: string | null = null;
  let last: FlowNode | null = null;

  const unique = (wanted: string): string => {
    let id = wanted, n = 1;
    while (used.has(id)) id = `${wanted}_${++n}`;
    used.add(id);
    return id;
  };

  for (let i = headerAt + 1; i < lines.length; i++) {
    const raw = lines[i];
    const line = i + 1;
    let text = raw.replace(/%%\{.*?\}%%/g, "").trim();
    if (!text || text.startsWith("%%")) continue;
    const indent = raw.replace(/\t/g, "    ").search(/\S/);

    let m: RegExpExecArray | null;
    if ((m = /^::icon\((.*)\)$/.exec(text))) {
      if (last) (last.extra ??= {})[ICON_KEY] = m[1].trim();
      continue;
    }
    if (text.startsWith(":::")) continue;   // CSS classes from the page's own styles
    text = text.replace(/\s*:::[\w\s-]+$/, "");

    // id[text], id(text), id((text)), id))text((, id)text(, id{{text}}, or just text.
    let id = "", label = text, shape: string | null = null;
    for (const [open, close, name] of BRACKETS) {
      const at = text.indexOf(open);
      if (at < 0 || !text.endsWith(close) || text.length < at + open.length + close.length) continue;
      // The name sits right against the bracket: "Some (thing)" is just text.
      const before = text.slice(0, at);
      if (before && (!ID.test(before) || ID.exec(before)![0] !== before)) continue;
      id = before;
      label = text.slice(at + open.length, text.length - close.length);
      shape = name;
      break;
    }
    const node: FlowNode = {
      id: unique(id || nameFromText(cleanText(label))),
      text: cleanText(label),
      shape: "",
      classes: [],
      styles: {},
      parent: null,
      canvasShape: shape,
      colorFree: true,
    };

    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack.length ? stack[stack.length - 1].id : null;
    if (!parent) {
      if (root) throw new MermaidParseError(`A mindmap has one root, and "${node.text.slice(0, 30)}" is a second one: indent it under the root`, line);
      root = node.id;
      node.extra = { [ROOT_KEY]: true };
    } else {
      edges.push({ from: parent, to: node.id, label: "", stroke: "normal", startArrow: false, endArrow: false, styles: {} });
    }
    stack.push({ indent, id: node.id });
    nodes.push(node);
    last = node;
  }

  return { kind: "mindmap", direction: "LR", nodes, edges, subgraphs: [] };
}

// --- Layout ---

type Rect = { x: number; y: number; width: number; height: number };

/** Space between an idea and its branches, and between two branches. */
const ACROSS = 80;
const BETWEEN = 24;

/**
 * Places a mindmap: the root at (0, 0), the first half of its branches to the
 * right and the rest to the left, each branch's ideas in a column further out.
 */
export function layoutMindmap(chart: Flowchart, sizes: Map<string, { width: number; height: number }>): Map<string, Rect> {
  const kids = new Map<string, string[]>();
  for (const edge of chart.edges) {
    if (!kids.has(edge.from)) kids.set(edge.from, []);
    kids.get(edge.from)!.push(edge.to);
  }
  const root = chart.nodes.find(n => n.extra?.[ROOT_KEY])?.id ?? chart.nodes[0]?.id;
  const rects = new Map<string, Rect>();
  if (!root) return rects;

  const span = new Map<string, number>();
  const spanOf = (id: string, seen = new Set<string>()): number => {
    if (span.has(id)) return span.get(id)!;
    seen.add(id);
    const children = (kids.get(id) ?? []).filter(k => !seen.has(k));
    const block = children.reduce((sum, k) => sum + spanOf(k, seen), 0) + BETWEEN * Math.max(0, children.length - 1);
    const total = Math.max(sizes.get(id)!.height, block);
    span.set(id, total);
    return total;
  };

  /** Place `ids` in a column with their near edges at `edge`, centred on `middle`, and their branches beyond. */
  const column = (ids: string[], edge: number, middle: number, dir: 1 | -1) => {
    const total = ids.reduce((sum, id) => sum + spanOf(id), 0) + BETWEEN * Math.max(0, ids.length - 1);
    let top = middle - total / 2;
    for (const id of ids) {
      const size = sizes.get(id)!;
      const own = spanOf(id);
      const x = dir > 0 ? edge : edge - size.width;
      rects.set(id, { x, y: top + own / 2 - size.height / 2, ...size });
      const children = (kids.get(id) ?? []).filter(k => !rects.has(k));
      if (children.length) column(children, dir > 0 ? x + size.width + ACROSS : x - ACROSS, top + own / 2, dir);
      top += own + BETWEEN;
    }
  };

  const size = sizes.get(root)!;
  rects.set(root, { x: -size.width / 2, y: -size.height / 2, ...size });
  const branches = kids.get(root) ?? [];
  const half = Math.ceil(branches.length / 2);
  column(branches.slice(0, half), size.width / 2 + ACROSS, 0, 1);
  column(branches.slice(half), -size.width / 2 - ACROSS, 0, -1);
  // Anything not reached from the root (there shouldn't be any) goes below.
  let below = Math.max(0, ...Array.from(rects.values()).map(r => r.y + r.height)) + ACROSS;
  for (const node of chart.nodes) {
    if (rects.has(node.id)) continue;
    const s = sizes.get(node.id)!;
    rects.set(node.id, { x: -s.width / 2, y: below, ...s });
    below += s.height + BETWEEN;
  }
  return rects;
}

// --- Canvas to Mermaid ---

/** The card a canvas mindmap grows from: the marked root, else the card with the most lines. */
function findRoot(cards: CardData[], edges: LineData[]): CardData | null {
  const marked = cards.find(n => n[ROOT_KEY] === true);
  if (marked) return marked;
  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.fromNode, (degree.get(e.fromNode) ?? 0) + 1);
    degree.set(e.toNode, (degree.get(e.toNode) ?? 0) + 1);
  }
  let best: CardData | null = null;
  for (const card of cards) {
    if (!best || (degree.get(card.id) ?? 0) > (degree.get(best.id) ?? 0)) best = card;
  }
  return best;
}

/** True when an idea can be written as its bare text and read back the same, with the same name. */
function writesBare(node: CardData, name: string, text: string): boolean {
  if (node.type !== "text" || node.canvasflowShape) return false;
  if (!text || text.includes("\n") || /[[\](){}<>#&"`]|^::/.test(text) || text.trim() !== text) return false;
  return nameFromText(text) === name;
}

export function mindmapToMermaid(data: CanvasDoc | null | undefined, options: MermaidExportOptions = {}): MermaidExportResult {
  const input = prepareExport(data, options, MINDMAP_RESERVED);
  const cards = input.nodes.filter(n => n.type !== "group");
  const cardIds = new Set(cards.map(n => n.id));
  const edges = input.edges.filter(e => cardIds.has(e.fromNode) && cardIds.has(e.toNode));

  const lines = ["mindmap"];
  const root = findRoot(cards, edges);
  if (!root) return { code: lines.join("\n"), nodeCount: 0, edgeCount: 0 };

  const neighbours = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    if (!neighbours.has(a)) neighbours.set(a, []);
    neighbours.get(a)!.push(b);
  };
  for (const e of edges) { link(e.fromNode, e.toNode); link(e.toNode, e.fromNode); }

  // Branches are written right side first, top to bottom, then left side, so they come back on the same side.
  const order = (parent: CardData, ids: string[]): CardData[] => {
    const middle = parent.x + parent.width / 2;
    const all = ids.map(id => input.nodesById.get(id)!).filter(Boolean);
    const right = all.filter(n => n.x + n.width / 2 >= middle).sort(byPosition);
    const left = all.filter(n => n.x + n.width / 2 < middle).sort(byPosition);
    return [...right, ...left];
  };

  const seen = new Set<string>([root.id]);
  let branches = 0;
  const write = (node: CardData, depth: number) => {
    const pad = "  ".repeat(depth);
    const name = input.ids.get(node.id)!;
    const text = exportedText(node);
    if (writesBare(node, name, text)) lines.push(pad + text);
    else {
      const [open, close] = (node.canvasflowShape && SHAPE_BRACKETS.get(node.canvasflowShape)) || ["[", "]"];
      lines.push(`${pad}${name}${open}${quote(text)}${close}`);
    }
    if (typeof node[ICON_KEY] === "string" && node[ICON_KEY]) lines.push(`${pad}  ::icon(${node[ICON_KEY]})`);
    const next = order(node, (neighbours.get(node.id) ?? []).filter(id => !seen.has(id)));
    for (const child of next) seen.add(child.id);
    for (const child of next) {
      branches++;
      write(child, depth + 1);
    }
  };
  // Cards not joined to the root hang off it, so nothing is left out of the code.
  write(root, 1);
  for (const card of cards.slice().sort(byPosition)) {
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    branches++;
    write(card, 2);
  }

  return { code: lines.join("\n"), nodeCount: cards.length, edgeCount: branches };
}

// --- How the canvas reads back, for applying edited code ---

export function mindmapCardShape(node: CardData): string | undefined {
  const shape = node.canvasflowShape;
  return shape && SHAPE_BRACKETS.has(shape) ? shape : "rectangle";
}

/** A branch as the code sees it: no arrows, no labels, no styles. */
export function mindmapEdgeView(edge: LineData): ExportedEdge {
  return {
    from: edge.fromNode, to: edge.toNode, flipped: false,
    startArrow: false, endArrow: false, stroke: "normal", label: "",
  };
}
