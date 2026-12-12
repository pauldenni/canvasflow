/**
 * Cards with a title and a list of lines under it: an ER diagram's entities
 * (with their attributes) and a class diagram's classes (with their members).
 *
 * On the canvas such a card reads:
 *
 *     **CUSTOMER**
 *     `string name PK`
 *     `string email`
 *
 * The lines are in backticks so Obsidian shows them as written: class members
 * start with +, -, # or ~, which Markdown would otherwise read as lists, tags
 * or strikethrough.
 */

import type { LineData, StoredLabel } from "./canvasData";

/** Line labels at the ends of a line sit this far along it, beside the line, so they don't read as its name. */
export const END_LABEL_AT = 0.15;
export const END_LABEL_SIDE = 1;

export interface TitledCard {
  title: string;
  lines: string[];
}

/** The title and lines of a card's text. Heading, bold, list and code marks are taken off. */
export function readTitledCard(text: string): TitledCard {
  const lines = String(text ?? "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const strip = (line: string) => line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^[-*+]\s+(?=\S)/, "")
    .replace(/^(\*\*|__)(.*)\1$/, "$2")
    .replace(/^(`+)(.*)\1$/, "$2")
    .trim();
  const [first, ...rest] = lines;
  return { title: first ? strip(first) : "", lines: rest.map(strip).filter(Boolean) };
}

export function writeTitledCard(card: TitledCard): string {
  return [`**${card.title}**`, ...card.lines.map(l => `\`${l.replace(/`/g, "'")}\``)].join("\n");
}

/** A title as a name Mermaid can read: letters, digits, _ and -, not starting with a digit or -. */
export function nameFromTitle(title: string): string {
  const name = title
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\p{L}\p{N}_-]+/gu, "_")
    .replace(/^[_-]+|[_-]+$/g, "");
  if (!name) return "_";
  return /^\p{L}/u.test(name) ? name : `_${name}`;
}

/** Labels for the two ends of a line, or undefined when both are empty. */
export function endLabels(from: string, to: string): Array<{ text: string; at: number; side: 1 | -1 }> | undefined {
  const labels: Array<{ text: string; at: number; side: 1 | -1 }> = [];
  if (from) labels.push({ text: from, at: END_LABEL_AT, side: END_LABEL_SIDE });
  if (to) labels.push({ text: to, at: 1 - END_LABEL_AT, side: END_LABEL_SIDE });
  return labels.length ? labels : undefined;
}

/** The labels at a line's start and end, read from its extra labels (by how far along they sit). */
export function readEndLabels(edge: LineData): [string, string] {
  const labels: StoredLabel[] = Array.isArray(edge.canvasflowLabels) ? edge.canvasflowLabels : [];
  let from = "", to = "";
  for (const label of labels) {
    const text = typeof label?.text === "string" ? label.text.trim() : "";
    if (!text) continue;
    const at = typeof label.at === "number" ? label.at : 0.5;
    if (at < 0.5 && !from) from = text;
    else if (at > 0.5 && !to) to = text;
  }
  return [from, to];
}
