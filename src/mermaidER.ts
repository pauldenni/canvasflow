/**
 * Mermaid entity relationship diagrams (`erDiagram`) on a canvas, both ways.
 *
 * An entity is a card with its name in bold and one attribute per line (see
 * mermaidCards.ts). A relationship is a line without arrows: its label is the
 * relationship's name, and labels at its two ends say how many: 1, 0..1, 1..*
 * or 0..*. A non-identifying relationship (`..` in the code) is dashed.
 *
 * Mermaid can't colour entities or relationships here, and an ER diagram has
 * no groups, so colours and groups stay on the canvas only.
 */

import { CanvasDoc, CardData, LineData, cardsOf } from "./canvasData";
import { endLabels, nameFromTitle, readEndLabels, readTitledCard, writeTitledCard } from "./mermaidCards";
import { ExportedEdge, MermaidExportOptions, MermaidExportResult, plainLabel, prepareExport } from "./mermaidExport";
import { FlowDirection, FlowEdge, FlowNode, Flowchart, MermaidParseError, cleanText, statements } from "./mermaidParse";

export const ER_RESERVED = /^(erDiagram|direction|style|classDef|class)$/i;

/** How many, as written on the canvas, and as Mermaid writes it on the left and right of the line. */
const CARDINALITIES: Array<[string, string, string]> = [
  ["1", "||", "||"],
  ["0..1", "|o", "o|"],
  ["1..*", "}|", "|{"],
  ["0..*", "}o", "o{"],
];
const FROM_LEFT = new Map(CARDINALITIES.map(([text, left]) => [left, text]));
const FROM_RIGHT = new Map(CARDINALITIES.map(([text, , right]) => [right, text]));

/** How many a label on the canvas means: "1", "0..1", "1..*" or "0..*". Anything unclear is "1". */
export function cardinality(text: string): string {
  const t = text.trim().toLowerCase();
  if (CARDINALITIES.some(c => c[0] === t)) return t;
  if (!t) return "1";
  const many = /\*|\bn\b|\bm\b|many|more|\{|\+/.test(t);
  const zero = /^0|zero|optional|none|\?/.test(t);
  if (many) return !zero && /^1|^one/.test(t) ? "1..*" : "0..*";
  return zero ? "0..1" : "1";
}

const ATTRIBUTE = /^(\S+)\s+(\S+)((?:\s+(?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*)?)(?:\s+"([^"]*)")?\s*$/i;

/** An attribute line, the same however it was written: `type name [PK, FK] ["comment"]`. */
export function normalAttribute(line: string): string {
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}_\-[\]()]+/gu, "_");
  const m = ATTRIBUTE.exec(line.trim());
  if (!m) {
    const words = line.trim().split(/\s+/).filter(Boolean);
    if (words.length === 1) return `string ${clean(words[0])}`;
    return `${clean(words[0])} ${clean(words.slice(1).join("_"))}`;
  }
  const keys = m[3].trim() ? m[3].toUpperCase().split(",").map(k => k.trim()).join(", ") : "";
  const comment = m[4] !== undefined ? ` "${m[4].replace(/"/g, "'")}"` : "";
  return `${clean(m[1])} ${clean(m[2])}${keys ? ` ${keys}` : ""}${comment}`;
}

/** An entity's card text, the way it reads back from the code. */
export function entityText(name: string, attributes: string[]): string {
  return writeTitledCard({ title: name, lines: attributes.map(normalAttribute) });
}

function entityName(raw: string, line: number): string {
  const text = raw.trim();
  const quoted = /^"(.*)"$/.exec(text);
  if (quoted) return nameFromTitle(quoted[1]);
  if (!/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(text)) throw new MermaidParseError(`"${text}" isn't an entity name Mermaid can read`, line);
  return text;
}

export function parseERDiagram(source: string): Flowchart {
  const { header, items } = statements(source);
  if (!header) throw new MermaidParseError("There's no Mermaid code to read");
  const head = /^erDiagram\b\s*(.*)$/i.exec(header);
  if (!head) throw new MermaidParseError("An ER diagram starts with erDiagram", 1);
  if (head[1]) items.unshift({ text: head[1], line: 1 });

  let direction: FlowDirection = "TD";
  const attributes = new Map<string, string[]>();
  const order: string[] = [];
  const edges: FlowEdge[] = [];
  let open: string | null = null;

  const entity = (name: string) => {
    if (!attributes.has(name)) { attributes.set(name, []); order.push(name); }
    return name;
  };

  for (const { text, line } of items) {
    let m: RegExpExecArray | null;
    if (open) {
      if (text === "}") { open = null; continue; }
      attributes.get(open)!.push(text);
      continue;
    }
    if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(text))) {
      const dir = m[1].toUpperCase();
      direction = dir === "TB" ? "TD" : (dir as FlowDirection);
      continue;
    }
    if (/^(style|classDef|class|accTitle|accDescr|title)\b/.test(text)) continue;
    if ((m = /^("[^"]*"|[^\s{"]+)\s*\{\s*(\})?$/.exec(text))) {
      const name = entity(entityName(m[1], line));
      if (!m[2]) open = name;
      continue;
    }
    // A relationship: CUSTOMER ||--o{ ORDER : places
    if ((m = /^("[^"]*"|[^\s"]+)\s*(\|o|\|\||\}o|\}\|)(--|\.\.)(o\||\|\||o\{|\|\{)\s*("[^"]*"|[^\s:"]+)\s*(?::\s*(.*))?$/.exec(text))) {
      const from = entity(entityName(m[1], line));
      const to = entity(entityName(m[5], line));
      const ends: [string, string] = [FROM_LEFT.get(m[2])!, FROM_RIGHT.get(m[4])!];
      const dashed = m[3] === "..";
      edges.push({
        from, to, label: m[6] !== undefined ? cleanText(m[6]) : "",
        stroke: "normal", startArrow: false, endArrow: false,
        styles: dashed ? { "stroke-dasharray": "6 4" } : {},
        extra: { canvasflowLabels: endLabels(ends[0], ends[1]) },
        extraKey: ends.join("|"),
      });
      continue;
    }
    if ((m = /^("[^"]*"|[\p{L}_][\p{L}\p{N}_-]*)$/u.exec(text))) {
      entity(entityName(m[1], line));
      continue;
    }
    throw new MermaidParseError(`Couldn't read "${text.slice(0, 40)}"`, line);
  }
  if (open) throw new MermaidParseError(`The entity "${open}" is missing its "}"`);

  const nodes: FlowNode[] = order.map(name => ({
    id: name,
    text: entityText(name, attributes.get(name)!),
    shape: "",
    classes: [],
    styles: {},
    parent: null,
    canvasShape: null,
    colorFree: true,
  }));
  return { kind: "er", direction, nodes, edges, subgraphs: [] };
}

// --- Canvas to Mermaid ---

/** Entities go by their card's title when it makes a good name, so renaming a card renames the entity. */
export function adjustTitledNames(data: CanvasDoc | null | undefined, names: Map<string, string>, reserved: RegExp) {
  const cards = cardsOf(data).filter(n => n.id && n.type === "text");
  const taken = new Set<string>();
  const wanted = new Map<string, string>();
  for (const card of cards) {
    const title = readTitledCard(card.text ?? "").title.replace(/~.*$/, "");
    if (!title) continue;
    const name = nameFromTitle(title);
    if (reserved.test(name) || taken.has(name)) continue;
    taken.add(name);
    wanted.set(card.id, name);
  }
  // A name a card doesn't get from its title can't be one another card takes from its title.
  for (const [id, name] of names) {
    if (wanted.has(id)) continue;
    if (taken.has(name)) {
      let n = 2;
      while (taken.has(`${name}_${n}`)) n++;
      names.set(id, `${name}_${n}`);
    }
  }
  for (const [id, name] of wanted) names.set(id, name);
}

function erNames(data: CanvasDoc | null | undefined, options: MermaidExportOptions): Map<string, string> {
  const names = prepareExport(data, options, ER_RESERVED).ids;
  adjustTitledNames(data, names, ER_RESERVED);
  return names;
}

export function erToMermaid(data: CanvasDoc | null | undefined, options: MermaidExportOptions = {}): MermaidExportResult {
  const input = prepareExport(data, options, ER_RESERVED);
  const ids = erNames(data, options);
  const cards = input.nodes.filter(n => n.type !== "group");
  const cardIds = new Set(cards.map(n => n.id));
  const edges = input.edges.filter(e => cardIds.has(e.fromNode) && cardIds.has(e.toNode));

  const lines = ["erDiagram"];
  for (const card of cards) {
    const name = ids.get(card.id)!;
    const attrs = card.type === "text" ? readTitledCard(card.text ?? "").lines.map(normalAttribute) : [];
    if (!attrs.length) { lines.push(`    ${name} {`, "    }"); continue; }
    lines.push(`    ${name} {`);
    for (const attr of attrs) lines.push(`        ${attr}`);
    lines.push("    }");
  }
  for (const edge of edges) {
    const [fromText, toText] = readEndLabels(edge);
    const left = CARDINALITIES.find(c => c[0] === cardinality(fromText))![1];
    const right = CARDINALITIES.find(c => c[0] === cardinality(toText))![2];
    const style = edge.canvasflowLine?.style;
    const line = style === "dashed" || style === "dotted" ? ".." : "--";
    const label = plainLabel(edge.label).replace(/\n/g, " ").replace(/"/g, "'");
    lines.push(`    ${ids.get(edge.fromNode)} ${left}${line}${right} ${ids.get(edge.toNode)} : "${label}"`);
  }
  return { code: lines.join("\n"), nodeCount: cards.length, edgeCount: edges.length };
}

// --- How the canvas reads back, for applying edited code ---

export function erCardText(node: CardData, name: string | undefined): string {
  const attrs = node.type === "text" ? readTitledCard(node.text ?? "").lines : [];
  return entityText(name ?? "", attrs);
}

export function erEdgeView(edge: LineData): ExportedEdge {
  const [fromText, toText] = readEndLabels(edge);
  const style = edge.canvasflowLine?.style;
  return {
    from: edge.fromNode, to: edge.toNode, flipped: false,
    startArrow: false, endArrow: false,
    stroke: style === "dashed" || style === "dotted" ? "dotted" : "normal",
    label: plainLabel(edge.label).replace(/\n/g, " ").replace(/"/g, "'"),
    extraKey: `${cardinality(fromText)}|${cardinality(toText)}`,
  };
}
