/**
 * Right-angled routing for elbow lines between two cards.
 *
 * Each end leaves its card straight out from its side for a short lead, then
 * we try a handful of simple orthogonal routes between the two lead points
 * and keep the best one: never doubling back on itself, avoiding the two
 * cards, then fewest turns, then shortest.
 */

export type Side = "top" | "bottom" | "left" | "right";
export type Point = { x: number; y: number };
export type Box = { minX: number; minY: number; maxX: number; maxY: number };

export const SIDE_DIR: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/**
 * Two ends this close to lining up are slid along their cards' sides until
 * they do. Lines attach to the middle of a side, and with snap to grid (20)
 * the middles of two cards can be stuck 5 or 10 apart whatever you do: the
 * middle only moves by half of each resize step, and a default card (250
 * wide) has its middle off the grid altogether.
 */
const ALIGN_TOLERANCE = 10;
/** Keep a slid end off the card's rounded corners. */
const ALIGN_CORNER = 8;

/**
 * For two ends on facing sides (bottom to top, right to left) that nearly
 * line up, the points to use instead so the line between them is straight.
 * An end marked `fixed` (the tip of a diamond, say) stays put and the other
 * end moves the whole way; otherwise they meet in the middle.
 *
 * @param from, to   the points on the cards themselves
 * @param minLength  room the line needs between the cards (arrowhead gaps)
 * @returns null when there is nothing to straighten
 */
export function alignFacingEnds(
  from: { point: Point; side: Side; box?: Box; fixed?: boolean },
  to: { point: Point; side: Side; box?: Box; fixed?: boolean },
  minLength = 0,
): { from: Point; to: Point } | null {
  const dir = SIDE_DIR[from.side];
  const toDir = SIDE_DIR[to.side];
  if (dir.x + toDir.x !== 0 || dir.y + toDir.y !== 0) return null;

  const dx = to.point.x - from.point.x;
  const dy = to.point.y - from.point.y;
  if (dx * dir.x + dy * dir.y <= minLength) return null;

  const vertical = dir.x === 0;
  const offset = vertical ? dx : dy;
  if (Math.abs(offset) < 0.01 || Math.abs(offset) > ALIGN_TOLERANCE + 0.01) return null;
  if (from.fixed && to.fixed) return null;

  const fromAt = vertical ? from.point.x : from.point.y;
  const target = from.fixed ? fromAt : to.fixed ? fromAt + offset : fromAt + offset / 2;
  for (const box of [from.box, to.box]) {
    if (!box) continue;
    const min = (vertical ? box.minX : box.minY) + ALIGN_CORNER;
    const max = (vertical ? box.maxX : box.maxY) - ALIGN_CORNER;
    if (target < min || target > max) return null;
  }

  const move = (p: Point): Point => (vertical ? { x: target, y: p.y } : { x: p.x, y: target });
  return { from: move(from.point), to: move(to.point) };
}

// ---------- several lines on one side of a card ----------

/** Lines sharing a side are spread this far apart at most. */
const SPREAD_MAX = 40;
/** Keep spread ends this far from the side's corners. */
const SPREAD_CORNER = 16;
/** How far apart the middle stretches of lines sharing a side are moved. */
const LANE_STEP = 12;

/** Which way is "along" a side: left to right for top and bottom, top to bottom for left and right. */
export function alongSide(side: Side): Point {
  return side === "top" || side === "bottom" ? { x: 1, y: 0 } : { x: 0, y: 1 };
}

/** The middle of one side of a box. */
export function sideMiddle(box: Box, side: Side): Point {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  switch (side) {
    case "top": return { x: cx, y: box.minY };
    case "bottom": return { x: cx, y: box.maxY };
    case "left": return { x: box.minX, y: cy };
    case "right": return { x: box.maxX, y: cy };
  }
}

export interface SideSlot {
  /** How far along the side (see `alongSide`) from its middle the line attaches. */
  offset: number;
  /**
   * How far out from the card to move this line's middle stretch, so lines
   * that come in from the same direction turn at different places instead
   * of running on top of each other. 0 for a line on its own.
   */
  lane: number;
}

/**
 * Spread the lines that attach to one side of a card evenly along it.
 *
 * They're ordered by where their other end is, sweeping around the side
 * from one end to the other, so that lines don't cross each other on the
 * way in: a line coming from the far left takes the leftmost place, one
 * from straight ahead takes the middle.
 *
 * @param entries  one per line end on this side: a key, and where the line's other end is
 * @param band     the share of the side that may be used: 1 for a flat side,
 *                 less for a rounded one, 0 to keep every line in the middle
 */
export function spreadSide(
  box: Box,
  side: Side,
  entries: Array<{ key: string; other: Point }>,
  band = 1,
): Map<string, SideSlot> {
  const slots = new Map<string, SideSlot>();
  const n = entries.length;
  const t = alongSide(side);
  const normal = SIDE_DIR[side];
  const middle = sideMiddle(box, side);

  const angle = (other: Point) => {
    const vx = other.x - middle.x;
    const vy = other.y - middle.y;
    // 0 straight along the side backwards, π/2 straight out, π along it forwards.
    let a = Math.atan2(vx * normal.x + vy * normal.y, -(vx * t.x + vy * t.y));
    // Behind the side: keep them past the ends of the sweep, on their own side.
    if (a < -Math.PI / 2) a += 2 * Math.PI;
    return a;
  };
  const sorted = entries
    .map(entry => ({ ...entry, angle: angle(entry.other) }))
    .sort((p, q) => p.angle - q.angle || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0));

  const length = side === "top" || side === "bottom" ? box.maxX - box.minX : box.maxY - box.minY;
  const usable = Math.max(0, Math.min(length - 2 * SPREAD_CORNER, length * band));
  const spacing = n > 1 ? Math.min(SPREAD_MAX, usable / (n - 1)) : 0;
  const offsets = sorted.map((_, i) => (i - (n - 1) / 2) * spacing);

  // Lines coming in from the same direction: the one with the farther place
  // along the side turns farther out, so each one's turn clears the others.
  const middleT = middle.x * t.x + middle.y * t.y;
  const fromBefore: number[] = [];
  const fromAfter: number[] = [];
  sorted.forEach((entry, i) => {
    const otherT = entry.other.x * t.x + entry.other.y * t.y;
    const slotT = middleT + offsets[i];
    if (otherT < slotT - 0.5) fromBefore.push(i);
    else if (otherT > slotT + 0.5) fromAfter.push(i);
  });
  fromAfter.reverse();
  const lanes = new Array<number>(n).fill(0);
  for (const group of [fromBefore, fromAfter]) {
    if (spacing <= 0) break;
    group.forEach((i, rank) => { lanes[i] = (rank - (group.length - 1) / 2) * LANE_STEP; });
  }

  sorted.forEach((entry, i) => slots.set(entry.key, { offset: round2(offsets[i]), lane: round2(lanes[i]) }));
  return slots;
}

/**
 * Where along a line to put its label (a fraction of its length) so it
 * doesn't sit on top of the labels in `taken`: the middle if that's clear,
 * otherwise the nearest clear spot, otherwise the least crowded one.
 *
 * @param size  the label's width and height
 * @param taken the boxes of labels already placed
 */
export function pickLabelSpot(points: Point[], size: { w: number; h: number }, taken: Box[]): { at: number; point: Point } {
  const PAD = 4;
  const boxAt = (p: Point): Box => ({
    minX: p.x - size.w / 2 - PAD, maxX: p.x + size.w / 2 + PAD,
    minY: p.y - size.h / 2 - PAD, maxY: p.y + size.h / 2 + PAD,
  });
  const overlap = (a: Box, b: Box) =>
    Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)) *
    Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));

  let best = { at: 0.5, point: pointAlong(points, 0.5) };
  if (!taken.length) return best;
  let bestOverlap = Infinity;
  for (const at of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]) {
    const point = pointAlong(points, at);
    const box = boxAt(point);
    const total = taken.reduce((sum, other) => sum + overlap(box, other), 0);
    if (total < 0.01) return { at, point };
    if (total < bestOverlap - 0.01) {
      bestOverlap = total;
      best = { at, point };
    }
  }
  return best;
}

/** The point a fraction `at` of the way along a polyline. */
export function pointAlong(points: Point[], at: number): Point {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let remaining = lengths.reduce((sum, len) => sum + len, 0) * Math.max(0, Math.min(1, at));
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] && lengths[i] > 0) {
      const f = remaining / lengths[i];
      return { x: points[i].x + (points[i + 1].x - points[i].x) * f, y: points[i].y + (points[i + 1].y - points[i].y) * f };
    }
    remaining -= lengths[i];
  }
  return points[points.length - 1];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------- routing ----------

/**
 * Where the leads out of two facing sides (bottom to top, right to left)
 * should end, when the cards are too close for both leads at full length.
 * Without this the leads overlap, the only straight-through route doubles
 * back on itself, and the router goes all the way around a card instead.
 *
 * @param start, end  where the line starts and ends
 * @param p1, p2      the ends of the full-length leads
 * @returns the shortened lead ends, meeting halfway between start and end
 *          along the line's direction, or null when they fit as they are
 *          (or the sides don't face each other, or the cards overlap)
 */
export function fitFacingLeads(
  start: Point, p1: Point, p2: Point, end: Point, fromSide: Side, toSide: Side,
): { p1: Point; p2: Point } | null {
  const dir = SIDE_DIR[fromSide];
  const toDir = SIDE_DIR[toSide];
  if (dir.x + toDir.x !== 0 || dir.y + toDir.y !== 0) return null;
  const along = (p: Point) => p.x * dir.x + p.y * dir.y;
  const room = along(end) - along(start);
  if (room <= 0) return null;
  if (along(p1) <= along(p2)) return null;
  const half = room / 2;
  return {
    p1: { x: start.x + dir.x * half, y: start.y + dir.y * half },
    p2: { x: end.x + toDir.x * half, y: end.y + toDir.y * half },
  };
}

/**
 * @param start  where the line starts (on the card, or at the arrowhead gap)
 * @param p1     the end of the lead out of the first card
 * @param p2     the end of the lead out of the second card
 * @param end    where the line ends
 * @param lane   for a line sharing a side with others: how far to move the
 *               middle stretch of a Z-shaped route off the halfway point, on
 *               each axis (see `SideSlot.lane`); it stays between the two
 *               leads. Left out, a line takes the simplest route as before.
 */
export function routeElbow(start: Point, p1: Point, p2: Point, end: Point, boxes: Box[], lane?: Point): Point[] {
  const shifted = (a: number, b: number, by = 0) =>
    Math.min(Math.max(a, b), Math.max(Math.min(a, b), (a + b) / 2 + by));
  const xs = [p1.x, p2.x, shifted(p1.x, p2.x, lane?.x)];
  const ys = [p1.y, p2.y, shifted(p1.y, p2.y, lane?.y)];

  // Clear-of-the-cards lanes, for routes that have to go around.
  const MARGIN = 24;
  for (const box of boxes) {
    xs.push(box.minX - MARGIN, box.maxX + MARGIN);
    ys.push(box.minY - MARGIN, box.maxY + MARGIN);
  }

  const middles: Point[][] = [];
  // A line sharing a side with others tries its own lane first, so that when
  // routes tie it turns there instead of where the others do.
  if (lane) {
    middles.push([{ x: p1.x, y: ys[2] }, { x: p2.x, y: ys[2] }]);
    middles.push([{ x: xs[2], y: p1.y }, { x: xs[2], y: p2.y }]);
  }
  middles.push([{ x: p2.x, y: p1.y }], [{ x: p1.x, y: p2.y }]);
  for (const x of xs) middles.push([{ x, y: p1.y }, { x, y: p2.y }]);
  for (const y of ys) middles.push([{ x: p1.x, y }, { x: p2.x, y }]);
  // Around a card: out to a lane, across, and back in.
  for (const x of xs) for (const y of ys) {
    middles.push([{ x: p1.x, y }, { x, y }, { x, y: p2.y }]);
    middles.push([{ x, y: p1.y }, { x, y }, { x: p2.x, y }]);
  }

  let best: Point[] | null = null;
  let bestScore: number[] | null = null;
  for (const middle of middles) {
    const points = simplify([start, p1, ...middle, p2, end]);
    const score = scoreRoute(points, boxes);
    if (!bestScore || less(score, bestScore)) {
      best = points;
      bestScore = score;
    }
  }
  return best ?? simplify([start, p1, p2, end]);
}

/** [doubling back, crossing a card, not right-angled, turns, length]; lower is better. */
function scoreRoute(points: Point[], boxes: Box[]): number[] {
  let reversals = 0;
  let crossings = 0;
  let diagonal = 0;
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    length += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5) diagonal++;
    if (i >= 2) {
      const p = points[i - 2];
      const dot = (a.x - p.x) * (b.x - a.x) + (a.y - p.y) * (b.y - a.y);
      if (dot < -0.01) reversals++;
    }
    // The first and last segments are the leads, which touch the cards by design.
    if (i > 1 && i < points.length - 1) {
      for (const box of boxes) if (crossesBox(a, b, box)) crossings++;
    }
  }
  return [reversals, crossings, diagonal, points.length - 2, length];
}

function less(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 0.01) return a[i] < b[i];
  }
  return false;
}

/** Does an axis-aligned segment pass through the inside of a box? */
function crossesBox(a: Point, b: Point, box: Box): boolean {
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
  return maxX > box.minX + 1 && minX < box.maxX - 1 && maxY > box.minY + 1 && minY < box.maxY - 1;
}

/** Drop repeated points and points in the middle of a straight run. */
export function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
    if (out.length >= 2) {
      const prev = out[out.length - 2];
      const sameLine =
        (Math.abs(prev.x - last.x) < 0.01 && Math.abs(last.x - p.x) < 0.01) ||
        (Math.abs(prev.y - last.y) < 0.01 && Math.abs(last.y - p.y) < 0.01);
      const forward = (last.x - prev.x) * (p.x - last.x) + (last.y - prev.y) * (p.y - last.y) >= 0;
      if (sameLine && forward) out.pop();
    }
    out.push(p);
  }
  return out;
}
