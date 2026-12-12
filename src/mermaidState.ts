/**
 * Mermaid state diagrams (`stateDiagram-v2`) on a canvas, both ways.
 *
 * On the canvas a state is a plain card, a composite state is a group, and a
 * transition is a line with an arrow. The start and end dots (`[*]`) are small
 * circles, a `<<choice>>` is a small diamond, a `<<fork>>` or `<<join>>` is a
 * thin bar, and a note is a brace card joined to its state by a dotted line.
 * Those special cards are marked with `canvasflowState` so they're written
 * back the same way; a circle or diamond with no text is read the same way.
 *
 * Concurrent regions (`--`) are read but not kept apart.
 */

import { CanvasDoc, CardData, LineData } from "./canvasData";
import {
  ExportInput, ExportedEdge, MermaidExportOptions, MermaidExportResult, colorOf,
  edgeLabel, exportedEdge, nodeText, pickDirection, prepareExport, quote,
} from "./mermaidExport";
import {
  FlowDirection, FlowEdge, FlowNode, FlowSubgraph, Flowchart, ID, MermaidParseError, cleanText, parseStyles,
  statements,
} from "./mermaidParse";

/** What a special card in a state diagram is: "start", "end", "choice", "fork", "join" or "note". */
export const STATE_KEY = "canvasflowState";
type Role = "start" | "end" | "choice" | "fork" | "join" | "note";
const ROLES = new Set<string>(["start", "end", "choice", "fork", "join", "note"]);

/** Words a state can't be called, since they start statements. */
export const STATE_RESERVED = /^(end|state|note|as|direction|classDef|class|style|hide|scale|click|default|accTitle|accDescr|title)$/i;

const DOT = { width: 40, height: 40 };
const CHOICE = { width: 70, height: 70 };
const BAR_LONG = 160;
const BAR_THICK = 20;
const ROLE_SHAPES: Record<string, string> = {
  start: "ellipse", end: "ellipse", choice: "diamond", fork: "rectangle", join: "rectangle",
};

/** The name a start or end dot goes by: one per composite state. */
function dotId(role: "start" | "end", scope: string | null): string {
  return `__${role}${scope ? `_${scope}` : ""}`;
}

export function parseStateDiagram(source: string): Flowchart {
  const { header, items } = statements(source);
  if (!header) throw new MermaidParseError("There's no Mermaid code to read");
  const head = /^stateDiagram(?:-v2)?\b\s*(.*)$/i.exec(header);
  if (!head) throw new MermaidParseError("A state diagram starts with stateDiagram-v2", 1);
  if (head[1]) items.unshift({ text: head[1], line: 1 });

  let direction: FlowDirection = "TD";
  const nodes = new Map<string, FlowNode>();
  const subgraphs = new Map<string, FlowSubgraph>();
  const edges: FlowEdge[] = [];
  const described = new Set<string>();
  const classDefs = new Map<string, Record<string, string>>();
  const pendingClasses: Array<[string, string]> = [];
  const pendingStyles: Array<[string, Record<string, string>]> = [];
  const stack: string[] = [];
  let note: { id: string; lines: string[]; line: number } | null = null;

  const scope = () => (stack.length ? stack[stack.length - 1] : null);

  const special = (id: string, role: Role, text = ""): FlowNode => {
    let node = nodes.get(id);
    if (!node) {
      node = {
        id, text, shape: "", classes: [], styles: {}, parent: scope(),
        canvasShape: ROLE_SHAPES[role] ?? null, extra: { [STATE_KEY]: role },
        // Mermaid can't colour dots or notes, so the code says nothing about their colour.
        colorFree: role === "start" || role === "end" || role === "note",
      };
      if (role === "start" || role === "end") node.size = { ...DOT };
      // An end dot has a thick ring, so it doesn't look like a start dot.
      if (role === "end") node.styles["stroke-width"] = "4";
      if (role === "choice") node.size = { ...CHOICE };
      nodes.set(id, node);
    }
    return node;
  };

  /** A state named in the code: `Name` or `Name:::class`. Returns its id. */
  const state = (raw: string, line: number, side: "from" | "to" | null): string => {
    let name = raw.trim();
    const classes: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = /:::([\w-]+)$/.exec(name))) {
      classes.unshift(m[1]);
      name = name.slice(0, m.index).trim();
    }
    if (name === "[*]") {
      if (!side) throw new MermaidParseError("[*] can only be used in a transition", line);
      const role = side === "from" ? "start" : "end";
      return special(dotId(role, scope()), role).id;
    }
    const id = ID.exec(name);
    if (!id || id[0] !== name) throw new MermaidParseError(`"${name}" isn't a state name Mermaid can read`, line);
    if (!subgraphs.has(name)) {
      let node = nodes.get(name);
      if (!node) {
        node = { id: name, text: name, shape: "", classes: [], styles: {}, parent: scope(), canvasShape: null };
        nodes.set(name, node);
      } else if (node.parent === null && stack.length) node.parent = scope();
      for (const cls of classes) if (!node.classes.includes(cls)) node.classes.push(cls);
    }
    return name;
  };

  const describe = (id: string, text: string) => {
    const node = nodes.get(id);
    if (!node || !text) return;
    node.text = described.has(id) ? `${node.text}\n${text}` : text;
    described.add(id);
  };

  const addNote = (side: string, target: string, text: string, line: number) => {
    const of = state(target, line, null);
    // A note goes by the state it's on, so it keeps its card when the code is rewritten.
    let id = `__note_${of}`, n = 1;
    while (nodes.has(id)) id = `__note_${of}_${++n}`;
    const card = special(id, "note", text);
    // A note to the right of its state has its brace on its left, facing the state
    // (CanvasFlow's "brace" has its brace on the left, "brace-left" on the right).
    card.canvasShape = side.toLowerCase() === "left" ? "brace-left" : "brace";
    card.parent = nodes.get(of)?.parent ?? subgraphs.get(of)?.parent ?? scope();
    card.beside = { of, side: side.toLowerCase() === "left" ? "left" : "right" };
    edges.push({ from: id, to: of, label: "", stroke: "dotted", startArrow: false, endArrow: false, styles: {} });
  };

  for (const { text, line } of items) {
    let m: RegExpExecArray | null;

    if (note) {
      if (/^end\s+note$/i.test(text)) {
        const [side, target] = note.id.split("\n");
        addNote(side, target, cleanText(note.lines.join("\n")), note.line);
        note = null;
      } else note.lines.push(text);
      continue;
    }
    if (text === "}") {
      if (!stack.length) throw new MermaidParseError('"}" without a composite state to close', line);
      stack.pop();
      continue;
    }
    if (/^(--|\|\|)$/.test(text)) continue;   // concurrent regions
    if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(text))) {
      const dir = m[1].toUpperCase();
      if (!stack.length) direction = dir === "TB" ? "TD" : (dir as FlowDirection);
      continue;
    }
    if ((m = /^classDef\s+(\S+)\s+(.+)$/.exec(text))) {
      for (const name of m[1].split(",")) classDefs.set(name.trim(), parseStyles(m[2]));
      continue;
    }
    if ((m = /^class\s+(\S+)\s+([\w-]+)$/.exec(text))) {
      for (const id of m[1].split(",")) pendingClasses.push([id.trim(), m[2]]);
      continue;
    }
    if ((m = /^style\s+(\S+)\s+(.+)$/.exec(text))) {
      for (const id of m[1].split(",")) pendingStyles.push([id.trim(), parseStyles(m[2])]);
      continue;
    }
    if (/^(hide|scale|click|accTitle|accDescr|title)\b/.test(text)) continue;

    if ((m = /^note\s+(left|right)\s+of\s+(\S+?)\s*(?::\s*(.*))?$/i.exec(text))) {
      if (m[3] !== undefined) addNote(m[1], m[2], cleanText(m[3]), line);
      else note = { id: `${m[1]}\n${m[2]}`, lines: [], line };
      continue;
    }
    if ((m = /^note\s+"([^"]*)"\s+as\s+(\S+)$/i.exec(text))) {
      const card = special(m[2], "note", cleanText(m[1]));
      card.canvasShape = "brace";
      continue;
    }

    if ((m = /^state\s+(?:"([^"]*)"\s+as\s+)?([^\s{<:"]+)\s*(?:<<(\w+)>>)?\s*(\{)?\s*$/.exec(text))) {
      const [, title, name, kind, open] = m;
      if (!ID.test(name) || ID.exec(name)![0] !== name) throw new MermaidParseError(`"${name}" isn't a state name Mermaid can read`, line);
      if (open) {
        if (!subgraphs.has(name)) {
          subgraphs.set(name, { id: name, title: title !== undefined ? cleanText(title) : name, parent: scope(), styles: {} });
        }
        nodes.delete(name);
        stack.push(name);
        continue;
      }
      const role = kind?.toLowerCase();
      if (role === "choice" || role === "fork" || role === "join") {
        special(name, role);
        continue;
      }
      state(name, line, null);
      if (title !== undefined) describe(name, cleanText(title));
      continue;
    }

    // A transition: A --> B, A --> B : label
    if ((m = /^(.+?)\s*-->\s*(.+?)\s*(?::(.*))?$/.exec(text))) {
      const from = state(m[1], line, "from");
      const to = state(m[2], line, "to");
      edges.push({
        from, to, label: m[3] !== undefined ? cleanText(m[3]) : "",
        stroke: "normal", startArrow: false, endArrow: true, styles: {},
      });
      continue;
    }
    // A description: A : text
    if ((m = /^([^\s:]+)\s*:\s*(.*)$/.exec(text))) {
      describe(state(m[1], line, null), cleanText(m[2]));
      continue;
    }
    if (/^[^\s:]+$/.test(text)) {
      state(text, line, null);
      continue;
    }
    throw new MermaidParseError(`Couldn't read "${text.slice(0, 40)}"`, line);
  }

  if (note) throw new MermaidParseError('A note is missing its "end note"', note.line);
  if (stack.length) throw new MermaidParseError(`The composite state "${stack[stack.length - 1]}" is missing its "}"`);

  // A composite state's name used in a transition is the group, not a new card.
  for (const id of Array.from(nodes.keys())) if (subgraphs.has(id)) nodes.delete(id);

  for (const node of nodes.values()) {
    const role = node.extra?.[STATE_KEY];
    if (role === "fork" || role === "join") {
      node.size = direction === "TD" || direction === "BT"
        ? { width: BAR_LONG, height: BAR_THICK }
        : { width: BAR_THICK, height: BAR_LONG };
    }
  }

  for (const [id, cls] of pendingClasses) {
    const node = nodes.get(id);
    if (node && !node.classes.includes(cls)) node.classes.push(cls);
  }
  const defaults = classDefs.get("default") ?? {};
  for (const node of nodes.values()) {
    if (node.extra?.[STATE_KEY]) continue;
    Object.assign(node.styles, defaults);
    for (const cls of node.classes) Object.assign(node.styles, classDefs.get(cls) ?? {});
  }
  for (const [id, cls] of pendingClasses) {
    const sub = subgraphs.get(id);
    if (sub) Object.assign(sub.styles, classDefs.get(cls) ?? {});
  }
  for (const [id, styles] of pendingStyles) {
    const target = nodes.get(id) ?? subgraphs.get(id);
    if (target) Object.assign(target.styles, styles);
  }

  return {
    kind: "state",
    direction,
    nodes: Array.from(nodes.values()),
    edges,
    subgraphs: Array.from(subgraphs.values()),
  };
}

// --- Canvas to Mermaid ---

function isEmptyText(node: CardData): boolean {
  return node.type === "text" && !String(node.text ?? "").trim();
}

/**
 * What a card is in a state diagram: its saved role, or for a card drawn by
 * hand, a circle or diamond with no text (a circle is a start dot unless only
 * lines arrive at it). Null for an ordinary state.
 */
export function stateRole(node: CardData | undefined, edges: LineData[]): Role | null {
  if (!node || node.type === "group") return null;
  const saved = node[STATE_KEY];
  if (typeof saved === "string" && ROLES.has(saved)) return saved as Role;
  if (!isEmptyText(node)) return null;
  if (node.canvasflowShape === "diamond") return "choice";
  if (node.canvasflowShape !== "ellipse") return null;
  const view = edges.map(e => exportedEdge(e));
  const arrives = view.some(e => e.to === node.id);
  const leaves = view.some(e => e.from === node.id);
  return arrives && !leaves ? "end" : "start";
}

/** Card text as plain lines, the way it's written into the code. */
function plainLines(text: string): string[] {
  return cleanText(quote(text)).split("\n").map(l => l.trim()).filter(Boolean);
}

/** Text that Mermaid's statement reader won't split or misread. */
function safe(text: string): string {
  return text.replace(/;/g, "#59;");
}

/** The group each card or group sits in, by canvas id. */
function parentsOf(input: ExportInput): Map<string, string | null> {
  const parents = new Map<string, string | null>();
  for (const [parent, kids] of input.children) for (const kid of kids) parents.set(kid.id, parent);
  return parents;
}

/**
 * Start and end dots are written as [*], so they go by the name the code gives
 * them when it's read back (`__start`, `__end_Composite`). Same for the names
 * used to match the canvas to the code.
 */
export function adjustStateNames(data: CanvasDoc | null | undefined, names: Map<string, string>) {
  const input = prepareExport(data, {}, STATE_RESERVED);
  const parents = parentsOf(input);
  const notes: CardData[] = [];
  for (const node of input.nodes) {
    const role = stateRole(node, input.edges);
    if (role === "note") notes.push(node);
    if (role !== "start" && role !== "end") continue;
    const parent = parents.get(node.id) ?? null;
    names.set(node.id, dotId(role, parent ? names.get(parent) ?? null : null));
  }
  // A note goes by the state it's on (see parseStateDiagram).
  const used = new Set<string>();
  for (const note of notes) {
    const line = input.edges.find(e => (e.fromNode === note.id) !== (e.toNode === note.id)
      && stateRole(input.nodesById.get(e.fromNode === note.id ? e.toNode : e.fromNode), input.edges) !== "note");
    if (!line) continue;
    const target = names.get(line.fromNode === note.id ? line.toNode : line.fromNode);
    let id = `__note_${target}`, n = 1;
    while (used.has(id)) id = `__note_${target}_${++n}`;
    used.add(id);
    names.set(note.id, id);
  }
}

export function stateToMermaid(data: CanvasDoc | null | undefined, options: MermaidExportOptions = {}): MermaidExportResult {
  const input = prepareExport(data, options, STATE_RESERVED);
  const { nodesById, ids, children } = input;
  const parents = parentsOf(input);
  const roles = new Map<string, Role | null>();
  for (const node of input.nodes) roles.set(node.id, stateRole(node, input.edges));
  const isNote = (id: string) => roles.get(id) === "note";

  // Lines to and from notes only say which state a note belongs to.
  const transitions = input.edges.filter(e => !isNote(e.fromNode) && !isNote(e.toNode));
  const noteOf = new Map<string, string>();
  for (const e of input.edges) {
    if (isNote(e.fromNode) && !isNote(e.toNode)) noteOf.set(e.fromNode, noteOf.get(e.fromNode) ?? e.toNode);
    else if (isNote(e.toNode) && !isNote(e.fromNode)) noteOf.set(e.toNode, noteOf.get(e.toNode) ?? e.fromNode);
  }

  const lines: string[] = ["stateDiagram-v2"];
  const direction = pickDirection(transitions, nodesById);
  if (direction !== "TD") lines.push(`    direction ${direction}`);

  const nameOf = (canvasId: string): string => {
    const role = roles.get(canvasId);
    return role === "start" || role === "end" ? "[*]" : ids.get(canvasId)!;
  };

  /** The innermost group holding both cards, where a transition between them is written. */
  const ancestors = (id: string): Array<string | null> => {
    const chain: Array<string | null> = [];
    for (let p = parents.get(id) ?? null, n = 0; n < 50; p = p ? parents.get(p) ?? null : null, n++) {
      chain.push(p);
      if (!p) break;
    }
    return chain;
  };
  const scopeOf = (a: string, b: string): string | null => {
    const mine = ancestors(a);
    for (const p of ancestors(b)) if (mine.includes(p)) return p;
    return null;
  };
  const byScope = new Map<string | null, LineData[]>();
  for (const edge of transitions) {
    const view = exportedEdge(edge);
    // A start dot is written in the composite state it starts; so is an end dot.
    const fromRole = roles.get(view.from), toRole = roles.get(view.to);
    const at = fromRole === "start" ? parents.get(view.from) ?? null
      : toRole === "end" ? parents.get(view.to) ?? null
        : scopeOf(view.from, view.to);
    if (!byScope.has(at)) byScope.set(at, []);
    byScope.get(at)!.push(edge);
  }

  const colors = new Map<string, string[]>();
  let written = 0;

  const emit = (scopeId: string | null, depth: number) => {
    const pad = "    ".repeat(depth);
    const kids = children.get(scopeId) ?? [];
    for (const node of kids) {
      const id = ids.get(node.id)!;
      const role = roles.get(node.id);
      const color = colorOf(node.color);
      if (node.type === "group") {
        const title = plainLines(nodeText(node)).join(" ");
        lines.push(title && title !== id ? `${pad}state "${safe(title.replace(/"/g, "'"))}" as ${id} {` : `${pad}state ${id} {`);
        emit(node.id, depth + 1);
        lines.push(`${pad}}`);
      } else if (role === "start" || role === "end" || role === "note") {
        continue;
      } else if (role) {
        lines.push(`${pad}state ${id} <<${role}>>`);
      } else {
        const text = plainLines(nodeText(node));
        if (!text.length || (text.length === 1 && text[0] === id)) lines.push(`${pad}${id}`);
        else for (const line of text) lines.push(`${pad}${id} : ${safe(line)}`);
      }
      if (color && role !== "start" && role !== "end" && role !== "note") {
        if (!colors.has(color)) colors.set(color, []);
        colors.get(color)!.push(id);
      }
    }
    for (const edge of byScope.get(scopeId) ?? []) {
      const view = exportedEdge(edge);
      const label = edgeLabel(edge);
      const text = label ? plainLines(cleanText(label)).map(safe).join("<br/>") : "";
      lines.push(`${pad}${nameOf(view.from)} --> ${nameOf(view.to)}${text ? ` : ${text}` : ""}`);
      written++;
    }
    for (const node of kids) {
      if (roles.get(node.id) !== "note") continue;
      const target = noteOf.get(node.id);
      const text = plainLines(nodeText(node));
      if (!target || roles.get(target) === "start" || roles.get(target) === "end") {
        // A note on its own: written as a state, so it isn't lost.
        if (!text.length) lines.push(`${pad}${ids.get(node.id)}`);
        else for (const line of text) lines.push(`${pad}${ids.get(node.id)} : ${safe(line)}`);
        continue;
      }
      const to = nodesById.get(target);
      const side = to && node.x + node.width / 2 < to.x + to.width / 2 ? "left" : "right";
      if (text.length <= 1) lines.push(`${pad}note ${side} of ${ids.get(target)} : ${safe(text[0] ?? "")}`);
      else {
        lines.push(`${pad}note ${side} of ${ids.get(target)}`);
        for (const line of text) lines.push(`${pad}    ${safe(line)}`);
        lines.push(`${pad}end note`);
      }
    }
  };
  emit(null, 1);

  for (const [color, names] of colors) {
    const cls = `c${color.slice(1)}`;
    lines.push(`    classDef ${cls} stroke:${color},fill:${color}22`);
    lines.push(`    class ${names.join(",")} ${cls}`);
  }

  return { code: lines.join("\n"), nodeCount: input.cardCount + input.groupCount, edgeCount: written };
}

// --- How the canvas reads back, for applying edited code ---

/** A card's text as it comes back from the code. */
export function stateCardText(node: CardData, name: string | undefined, edges: LineData[]): string {
  const role = stateRole(node, edges);
  if (role && role !== "note") return "";
  if (node.type === "group") return plainLines(nodeText(node)).join(" ").replace(/"/g, "'") || name || "";
  const text = plainLines(nodeText(node)).join("\n");
  return text || (role === "note" ? "" : name ?? "");
}

/** A card's shape as it comes back from the code. */
export function stateCardShape(node: CardData, edges: LineData[]): string | undefined {
  const role = stateRole(node, edges);
  return (role && ROLE_SHAPES[role]) || node.canvasflowShape;
}

/** A line as the code sees it: transitions always have one arrow; a note's line is dotted with none. */
export function stateEdgeView(edge: LineData, nodeOf: (id: string) => CardData | undefined): ExportedEdge {
  const view = exportedEdge(edge);
  // The code always has a note's line running from the note to its state.
  const fromNote = nodeOf(edge.fromNode)?.[STATE_KEY] === "note";
  if (fromNote || nodeOf(edge.toNode)?.[STATE_KEY] === "note") {
    return {
      from: fromNote ? edge.fromNode : edge.toNode, to: fromNote ? edge.toNode : edge.fromNode, flipped: !fromNote,
      startArrow: false, endArrow: false, stroke: "dotted", label: "",
    };
  }
  return { ...view, startArrow: false, endArrow: true, stroke: "normal" };
}
