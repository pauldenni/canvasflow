/**
 * The Mermaid diagram types CanvasFlow can put on a canvas, and how to tell
 * them apart.
 *
 * Code says what it is in its first line (`flowchart`, `stateDiagram-v2`...).
 * A canvas says it through the cards that came from code: each is marked with
 * the kind of diagram it came from (`canvasflowDiagram`), and the canvas is
 * written back as the kind most of its marked cards came from. A canvas with
 * no marked cards is a flowchart.
 */

import {
  DIAGRAM_KEY, ExportedEdge, MermaidExportOptions, MermaidExportResult, exportedEdge, exportedShape, exportedText,
  flowchartToMermaid,
} from "./mermaidExport";
import { DiagramKind, Flowchart, MermaidParseError, parseFlowchart, statements } from "./mermaidParse";
import { CLASS_RESERVED, adjustClassNames, classCardText, classEdgeView, classToMermaid, parseClassDiagram } from "./mermaidClass";
import { ER_RESERVED, adjustTitledNames, erCardText, erEdgeView, erToMermaid, parseERDiagram } from "./mermaidER";
import {
  MINDMAP_RESERVED, mindmapCardShape, mindmapEdgeView, mindmapToMermaid, parseMindmap,
} from "./mermaidMindmap";
import {
  STATE_RESERVED, adjustStateNames, parseStateDiagram, stateCardShape, stateCardText, stateEdgeView, stateToMermaid,
} from "./mermaidState";

type AnyObj = any;

export interface DiagramCodec {
  kind: DiagramKind;
  /** What it's called in messages: "flowchart", "state diagram". */
  label: string;
  parse(source: string): Flowchart;
  write(data: AnyObj, options?: MermaidExportOptions): MermaidExportResult;
  /** Names a card can't go by in this kind of code. */
  reserved?: RegExp;
  /** Change the Mermaid names of cards the code names its own way (a state diagram's [*] dots). */
  adjustNames?(data: AnyObj, names: Map<string, string>): void;
  /** A card's text and shape as they come back from the code. */
  cardText(node: AnyObj, name: string | undefined, data: AnyObj): string;
  cardShape(node: AnyObj, data: AnyObj): string | undefined;
  /** A line as the code sees it. */
  edgeView(edge: AnyObj, nodeOf: (id: string) => AnyObj | undefined): ExportedEdge;
  /** False when the code can't colour lines, so colours on the canvas are left alone. */
  edgeColors: boolean;
  /** False when the code has no groups, so groups on the canvas are left alone. */
  groups: boolean;
}

const edgesOf = (data: AnyObj): AnyObj[] => (Array.isArray(data?.edges) ? data.edges : []);

const CODECS: Record<DiagramKind, DiagramCodec> = {
  flowchart: {
    kind: "flowchart",
    label: "flowchart",
    parse: parseFlowchart,
    write: flowchartToMermaid,
    cardText: node => exportedText(node),
    cardShape: node => exportedShape(node),
    edgeView: edge => exportedEdge(edge),
    edgeColors: true,
    groups: true,
  },
  state: {
    kind: "state",
    label: "state diagram",
    parse: parseStateDiagram,
    write: stateToMermaid,
    reserved: STATE_RESERVED,
    adjustNames: adjustStateNames,
    cardText: (node, name, data) => stateCardText(node, name, edgesOf(data)),
    cardShape: (node, data) => stateCardShape(node, edgesOf(data)),
    edgeView: stateEdgeView,
    edgeColors: false,
    groups: true,
  },
  mindmap: {
    kind: "mindmap",
    label: "mindmap",
    parse: parseMindmap,
    write: mindmapToMermaid,
    reserved: MINDMAP_RESERVED,
    cardText: node => exportedText(node),
    cardShape: node => mindmapCardShape(node),
    edgeView: mindmapEdgeView,
    edgeColors: false,
    groups: false,
  },
  er: {
    kind: "er",
    label: "ER diagram",
    parse: parseERDiagram,
    write: erToMermaid,
    reserved: ER_RESERVED,
    adjustNames: (data, names) => adjustTitledNames(data, names, ER_RESERVED),
    cardText: (node, name) => erCardText(node, name),
    cardShape: node => node.canvasflowShape,
    edgeView: erEdgeView,
    edgeColors: false,
    groups: false,
  },
  class: {
    kind: "class",
    label: "class diagram",
    parse: parseClassDiagram,
    write: classToMermaid,
    reserved: CLASS_RESERVED,
    adjustNames: adjustClassNames,
    cardText: (node, name) => classCardText(node, name),
    cardShape: node => node.canvasflowShape,
    edgeView: classEdgeView,
    edgeColors: false,
    groups: true,
  },
};

export function codecFor(kind: DiagramKind): DiagramCodec {
  return CODECS[kind] ?? CODECS.flowchart;
}

/** The kinds of diagram, with the first word of their code. */
const HEADERS: Array<[RegExp, DiagramKind]> = [
  [/^(flowchart|graph)\b/i, "flowchart"],
  [/^stateDiagram(-v2)?\b/i, "state"],
  [/^mindmap\b/i, "mindmap"],
  [/^erDiagram\b/i, "er"],
  [/^classDiagram(-v2)?\b/i, "class"],
];

/** What kind of diagram the code is, or null when it's one CanvasFlow can't put on a canvas. */
export function diagramKindOf(source: string): DiagramKind | null {
  const { header } = statements(source);
  for (const [pattern, kind] of HEADERS) if (pattern.test(header)) return kind;
  return null;
}

/** Read any kind of Mermaid code CanvasFlow supports. Throws MermaidParseError when it can't. */
export function parseMermaid(source: string): Flowchart {
  const { header } = statements(source);
  if (!header) throw new MermaidParseError("There's no Mermaid code to read");
  const kind = diagramKindOf(source);
  if (!kind) {
    const word = /^[A-Za-z-]+/.exec(header)?.[0] ?? header.slice(0, 20);
    throw new MermaidParseError(
      `CanvasFlow can add flowcharts, state diagrams, mindmaps, ER diagrams and class diagrams to a canvas (this starts with "${word}")`, 1);
  }
  return codecFor(kind).parse(source);
}

/** The kind of diagram a canvas (or the selected part of it) is: the kind most of its marked cards came from. */
export function canvasDiagramKind(data: AnyObj, onlyIds?: Set<string>): DiagramKind {
  const only = onlyIds && onlyIds.size > 0 ? onlyIds : null;
  const votes = new Map<DiagramKind, number>();
  for (const node of Array.isArray(data?.nodes) ? data.nodes : []) {
    if (!node?.id || (only && !only.has(node.id))) continue;
    const kind = node[DIAGRAM_KEY];
    if (typeof kind === "string" && kind in CODECS) votes.set(kind as DiagramKind, (votes.get(kind as DiagramKind) ?? 0) + 1);
  }
  let best: DiagramKind = "flowchart", most = 0;
  for (const [kind, count] of votes) if (count > most) { best = kind; most = count; }
  return best;
}

/** A canvas as Mermaid code, of the kind it was made from. */
export function canvasToMermaid(data: AnyObj, options: MermaidExportOptions = {}): MermaidExportResult & { kind: DiagramKind } {
  const kind = canvasDiagramKind(data, options.onlyIds);
  return { ...codecFor(kind).write(data, options), kind };
}
