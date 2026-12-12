/**
 * Mermaid class diagrams (`classDiagram`) on a canvas, both ways.
 *
 * A class is a card with its name in bold and one line per annotation and
 * member (see mermaidCards.ts). A namespace is a group. A relationship is a
 * line: an arrowhead where the code has one, dashed for `..`, its label in the
 * middle and its cardinalities ("1", "*") at the ends. A canvas line can only
 * end in an arrow, so the kind of head (inheritance's triangle, composition's
 * filled diamond, aggregation's open diamond) is saved on the line
 * (`canvasflowClassEnds`) and written back. A note is a brace card joined to
 * its class by a dotted line.
 *
 * Mermaid can't colour classes or relationships here, so colours stay on the
 * canvas only.
 */

import { CanvasDoc, CardData, ClassEnds, LineData, cardsOf, linesOf } from "./canvasData";
import { endLabels, nameFromTitle, readEndLabels, readTitledCard, writeTitledCard } from "./mermaidCards";
import { adjustTitledNames } from "./mermaidER";
import {
  ExportedEdge, MermaidExportOptions, MermaidExportResult, nodeText, pickDirection, plainLabel, prepareExport,
} from "./mermaidExport";
import {
  FlowDirection, FlowEdge, FlowNode, FlowSubgraph, Flowchart, MermaidParseError, cleanText, statements,
} from "./mermaidParse";

export const CLASS_RESERVED = /^(classDiagram|class|namespace|note|direction|style|classDef|cssClass|click|link|callback|end)$/i;
/** The kind of head at each end of a relationship line. */
export const CLASS_ENDS_KEY = "canvasflowClassEnds";
/** Marks a note card in a class diagram. */
export const CLASS_NOTE_KEY = "canvasflowNote";

type Head = "triangle" | "composition" | "aggregation" | "arrow" | "lollipop";
const LEFT: Array<[string, Head]> = [["<|", "triangle"], ["()", "lollipop"], ["*", "composition"], ["o", "aggregation"], ["<", "arrow"]];
const RIGHT: Array<[string, Head]> = [["|>", "triangle"], ["()", "lollipop"], ["*", "composition"], ["o", "aggregation"], [">", "arrow"]];
const HEADS = new Set<string>(LEFT.map(h => h[1]));

const NAME = /^([\p{L}_][\p{L}\p{N}_-]*)(~[^~]*~)?$/u;
const RELATION = /^(\S+?)(?:\s+"([^"]*)")?\s*(<\||\(\)|\*|o|<)?(--|\.\.)(\|>|\(\)|\*|o|>)?\s*(?:"([^"]*)"\s*)?(\S+?)\s*(?::\s*(.*))?$/;

interface ClassInfo {
  generic: string;
  lines: string[];
  parent: string | null;
}

/** A class's card text, the way it reads back from the code. */
export function classText(title: string, lines: string[]): string {
  return writeTitledCard({ title, lines: lines.map(l => l.trim()).filter(Boolean) });
}

export function parseClassDiagram(source: string): Flowchart {
  const { header, items } = statements(source);
  if (!header) throw new MermaidParseError("There's no Mermaid code to read");
  const head = /^classDiagram(?:-v2)?\b\s*(.*)$/i.exec(header);
  if (!head) throw new MermaidParseError("A class diagram starts with classDiagram", 1);
  if (head[1]) items.unshift({ text: head[1], line: 1 });

  let direction: FlowDirection = "TD";
  const classes = new Map<string, ClassInfo>();
  const subgraphs = new Map<string, FlowSubgraph>();
  const edges: FlowEdge[] = [];
  const notes: FlowNode[] = [];
  const noteIds = new Set<string>();
  let namespace: string | null = null;
  let open: string | null = null;

  const named = (raw: string, line: number): { id: string; generic: string } => {
    const m = NAME.exec(raw.trim());
    if (!m) throw new MermaidParseError(`"${raw.trim()}" isn't a class name Mermaid can read`, line);
    return { id: m[1], generic: m[2] ?? "" };
  };
  const touch = (raw: string, line: number): string => {
    const { id, generic } = named(raw, line);
    let info = classes.get(id);
    if (!info) { info = { generic, lines: [], parent: namespace }; classes.set(id, info); }
    if (generic) info.generic = generic;
    if (namespace && !info.parent) info.parent = namespace;
    return id;
  };
  const noteId = (base: string) => {
    let id = base, n = 1;
    while (noteIds.has(id)) id = `${base}_${++n}`;
    noteIds.add(id);
    return id;
  };

  for (const { text, line } of items) {
    let m: RegExpExecArray | null;
    if (open) {
      if (text === "}") { open = null; continue; }
      classes.get(open)!.lines.push(text);
      continue;
    }
    if (text === "}") {
      if (!namespace) throw new MermaidParseError('"}" without a class or namespace to close', line);
      namespace = null;
      continue;
    }
    if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(text))) {
      const dir = m[1].toUpperCase();
      direction = dir === "TB" ? "TD" : (dir as FlowDirection);
      continue;
    }
    if (/^(style|classDef|cssClass|click|link|callback|accTitle|accDescr|title)\b/.test(text)) continue;
    if ((m = /^namespace\s+(\S+?)\s*\{$/.exec(text))) {
      const { id } = named(m[1], line);
      if (!subgraphs.has(id)) subgraphs.set(id, { id, title: id, parent: null, styles: {} });
      namespace = id;
      continue;
    }
    if ((m = /^class\s+([^\s{[:]+)(?:\["[^"]*"\])?(?::::[\w-]+)?\s*(\{)?\s*(\})?$/.exec(text))) {
      const id = touch(m[1], line);
      if (m[2] && !m[3]) open = id;
      continue;
    }
    if ((m = /^<<\s*([^>]+?)\s*>>\s+(\S+)$/.exec(text))) {
      classes.get(touch(m[2], line))!.lines.unshift(`<<${m[1]}>>`);
      continue;
    }
    if ((m = /^note\s+for\s+(\S+)\s+"(.*)"$/i.exec(text))) {
      const of = touch(m[1], line);
      const id = noteId(`__note_${of}`);
      notes.push({
        id, text: cleanText(m[2].replace(/\\n/g, "\n")), shape: "", classes: [], styles: {}, parent: classes.get(of)!.parent,
        canvasShape: "brace", extra: { [CLASS_NOTE_KEY]: true }, colorFree: true, beside: { of, side: "right" },
      });
      edges.push({ from: id, to: of, label: "", stroke: "dotted", startArrow: false, endArrow: false, styles: {} });
      continue;
    }
    if ((m = /^note\s+"(.*)"$/i.exec(text))) {
      notes.push({
        id: noteId("__note"), text: cleanText(m[1].replace(/\\n/g, "\n")), shape: "", classes: [], styles: {}, parent: namespace,
        canvasShape: "brace", extra: { [CLASS_NOTE_KEY]: true }, colorFree: true,
      });
      continue;
    }
    if ((m = RELATION.exec(text)) && (m[3] || m[5] || m[4])) {
      const from = touch(m[1], line), to = touch(m[7], line);
      const fromHead = m[3] ? LEFT.find(h => h[0] === m![3])![1] : "";
      const toHead = m[5] ? RIGHT.find(h => h[0] === m![5])![1] : "";
      const ends: [string, string] = [cleanText(m[2] ?? ""), cleanText(m[6] ?? "")];
      const kinds: ClassEnds = {};
      if (fromHead && fromHead !== "arrow") kinds.from = fromHead;
      if (toHead && toHead !== "arrow") kinds.to = toHead;
      edges.push({
        from, to, label: m[8] !== undefined ? cleanText(m[8]) : "",
        stroke: "normal", startArrow: !!fromHead, endArrow: !!toHead,
        styles: m[4] === ".." ? { "stroke-dasharray": "6 4" } : {},
        extra: { canvasflowLabels: endLabels(ends[0], ends[1]), [CLASS_ENDS_KEY]: Object.keys(kinds).length ? kinds : undefined },
        extraKey: `${ends[0]}|${ends[1]}|${fromHead}|${toHead}`,
      });
      continue;
    }
    // A member: Animal : +int age
    if ((m = /^([^\s:]+)\s*:\s*(.*)$/.exec(text))) {
      classes.get(touch(m[1], line))!.lines.push(m[2].trim());
      continue;
    }
    if (NAME.test(text)) {
      touch(text, line);
      continue;
    }
    throw new MermaidParseError(`Couldn't read "${text.slice(0, 40)}"`, line);
  }
  if (open) throw new MermaidParseError(`The class "${open}" is missing its "}"`);
  if (namespace) throw new MermaidParseError(`The namespace "${namespace}" is missing its "}"`);

  const nodes: FlowNode[] = Array.from(classes, ([id, info]) => ({
    id,
    text: classText(id + info.generic, info.lines),
    shape: "",
    classes: [],
    styles: {},
    parent: info.parent,
    canvasShape: null,
    colorFree: true,
  }));
  return { kind: "class", direction, nodes: [...nodes, ...notes], edges, subgraphs: Array.from(subgraphs.values()) };
}

// --- Canvas to Mermaid ---

function isNote(node: CardData | undefined): node is CardData & { canvasflowNote: true } {
  return node?.[CLASS_NOTE_KEY] === true;
}

/** The class a note card is joined to, by canvas id. */
function notesOf(edges: LineData[], byId: (id: string) => CardData | undefined): Map<string, string> {
  const of = new Map<string, string>();
  for (const e of edges) {
    const a = byId(e.fromNode), b = byId(e.toNode);
    if (isNote(a) && b && !isNote(b) && b.type !== "group") { if (!of.has(a.id)) of.set(a.id, b.id); }
    else if (isNote(b) && a && !isNote(a) && a.type !== "group") { if (!of.has(b.id)) of.set(b.id, a.id); }
  }
  return of;
}

/** Classes go by their card's title; namespaces by their group's label; notes by the class they're on. */
export function adjustClassNames(data: CanvasDoc | null | undefined, names: Map<string, string>) {
  const nodes = cardsOf(data).filter(n => n.id);
  const classesOnly = { ...data, nodes: nodes.filter(n => !isNote(n)) };
  adjustTitledNames(classesOnly, names, CLASS_RESERVED);
  const taken = new Set(names.values());
  for (const group of nodes.filter(n => n.type === "group")) {
    const label = typeof group.label === "string" ? group.label.trim() : "";
    if (!label) continue;
    const name = nameFromTitle(label);
    if (CLASS_RESERVED.test(name) || (taken.has(name) && names.get(group.id) !== name)) continue;
    names.set(group.id, name);
    taken.add(name);
  }
  const byId = new Map(nodes.map(n => [n.id, n]));
  const of = notesOf(linesOf(data), id => byId.get(id));
  const used = new Set<string>();
  for (const note of nodes.filter(isNote).sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0))) {
    const target = of.get(note.id);
    let base = target ? `__note_${names.get(target)}` : "__note", id = base, n = 1;
    while (used.has(id)) id = `${base}_${++n}`;
    used.add(id);
    names.set(note.id, id);
  }
}

function headOf(edge: LineData, end: "from" | "to"): Head | "" {
  const arrow = end === "from" ? edge.fromEnd === "arrow" : (edge.toEnd ?? "arrow") === "arrow";
  if (!arrow) return "";
  const saved = edge[CLASS_ENDS_KEY]?.[end];
  return typeof saved === "string" && HEADS.has(saved) ? (saved as Head) : "arrow";
}

function noteText(node: CardData): string {
  return String(nodeText(node) ?? "").split(/\r?\n/).map(l => l.trim()).filter(Boolean).join("\n").replace(/"/g, "'");
}

export function classToMermaid(data: CanvasDoc | null | undefined, options: MermaidExportOptions = {}): MermaidExportResult {
  const input = prepareExport(data, options, CLASS_RESERVED);
  const names = new Map(input.ids);
  adjustClassNames(data, names);
  const byId = (id: string) => input.nodesById.get(id);
  const noteOf = notesOf(input.edges, byId);
  const relations = input.edges.filter(e => {
    const a = byId(e.fromNode), b = byId(e.toNode);
    return a && b && !isNote(a) && !isNote(b) && a.type !== "group" && b.type !== "group";
  });

  const lines = ["classDiagram"];
  // A class diagram is laid out from the first class named to the second, whichever end has the arrowhead.
  const direction = pickDirection(relations.map(e => ({ ...e, fromEnd: "none" as const, toEnd: "none" as const })), input.nodesById);
  if (direction !== "TD") lines.push(`    direction ${direction}`);

  const writeClass = (card: CardData, pad: string) => {
    const name = names.get(card.id)!;
    const read = card.type === "text" ? readTitledCard(card.text ?? "") : { title: "", lines: [] as string[] };
    const generic = /~[^~]*~$/.exec(read.title)?.[0] ?? "";
    const members = read.lines.map(l => l.replace(/[{}]/g, ""));
    if (!members.length) { lines.push(`${pad}class ${name}${generic}`); return; }
    lines.push(`${pad}class ${name}${generic} {`);
    for (const member of members) lines.push(`${pad}    ${member}`);
    lines.push(`${pad}}`);
  };

  // A class in a group goes in that group's namespace. Mermaid's namespaces don't nest, so a group in a group is its own.
  const written = new Set<string>();
  for (const group of input.nodes.filter(n => n.type === "group")) {
    const members = (input.children.get(group.id) ?? []).filter(n => n.type !== "group" && !isNote(n));
    if (!members.length) continue;
    lines.push(`    namespace ${names.get(group.id)} {`);
    for (const card of members) { writeClass(card, "        "); written.add(card.id); }
    lines.push("    }");
  }
  for (const card of input.nodes) {
    if (card.type === "group" || isNote(card) || written.has(card.id)) continue;
    writeClass(card, "    ");
  }

  for (const edge of relations) {
    const [fromCard, toCard] = readEndLabels(edge);
    const fromHead = headOf(edge, "from"), toHead = headOf(edge, "to");
    const style = edge.canvasflowLine?.style;
    const line = style === "dashed" || style === "dotted" ? ".." : "--";
    const left = fromHead ? LEFT.find(h => h[1] === fromHead)![0] : "";
    const right = toHead ? RIGHT.find(h => h[1] === toHead)![0] : "";
    const label = plainLabel(edge.label).replace(/\n/g, " ");
    const q = (s: string) => `"${s.replace(/"/g, "'")}"`;
    lines.push(`    ${names.get(edge.fromNode)}${fromCard ? ` ${q(fromCard)}` : ""} ${left}${line}${right}${toCard ? ` ${q(toCard)}` : ""} ${names.get(edge.toNode)}${label ? ` : ${label}` : ""}`);
  }

  for (const note of input.nodes.filter(isNote)) {
    const target = noteOf.get(note.id);
    const text = noteText(note).replace(/\n/g, "\\n");
    lines.push(target ? `    note for ${names.get(target)} "${text}"` : `    note "${text}"`);
  }

  return { code: lines.join("\n"), nodeCount: input.cardCount + input.groupCount, edgeCount: relations.length };
}

// --- How the canvas reads back, for applying edited code ---

export function classCardText(node: CardData, name: string | undefined): string {
  if (isNote(node)) return noteText(node);
  if (node.type === "group") return name ?? "";
  const read = node.type === "text" ? readTitledCard(node.text ?? "") : { title: "", lines: [] as string[] };
  const generic = /~[^~]*~$/.exec(read.title)?.[0] ?? "";
  return classText((name ?? "") + generic, read.lines.map(l => l.replace(/[{}]/g, "")));
}

export function classEdgeView(edge: LineData, nodeOf: (id: string) => CardData | undefined): ExportedEdge {
  const fromNote = isNote(nodeOf(edge.fromNode));
  if (fromNote || isNote(nodeOf(edge.toNode))) {
    return {
      from: fromNote ? edge.fromNode : edge.toNode, to: fromNote ? edge.toNode : edge.fromNode, flipped: !fromNote,
      startArrow: false, endArrow: false, stroke: "dotted", label: "",
    };
  }
  const [fromCard, toCard] = readEndLabels(edge);
  const fromHead = headOf(edge, "from"), toHead = headOf(edge, "to");
  const style = edge.canvasflowLine?.style;
  return {
    from: edge.fromNode, to: edge.toNode, flipped: false,
    startArrow: !!fromHead, endArrow: !!toHead,
    stroke: style === "dashed" || style === "dotted" ? "dotted" : "normal",
    label: plainLabel(edge.label).replace(/\n/g, " "),
    extraKey: `${fromCard}|${toCard}|${fromHead}|${toHead}`,
  };
}
