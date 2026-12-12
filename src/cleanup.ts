/**
 * Taking CanvasFlow off the page when the plugin is turned off.
 *
 * Obsidian removes styles.css on unload, but anything the plugin added to
 * views that are still open stays: shape outlines, extra line labels, the
 * buttons it added, and the data attributes, classes and CSS variables that
 * styles.css reads. Without the stylesheet those show up raw (shape outlines
 * as solid black shapes at the top of each card), so remove them all.
 *
 * Every mark the plugin leaves on Obsidian's own elements starts with
 * "canvasflow": data-canvasflow-* attributes, canvasflow-* classes and
 * --canvasflow-* CSS variables. Elements the plugin created itself are
 * removed whole.
 */

/** Elements CanvasFlow creates, removed whole. */
const OWN_ELEMENTS = [
  "svg.canvasflow-shape",
  ".canvasflow-bend-handle",
  ".canvasflow-label",
  ".canvasflow-format-button",
  ".canvasflow-line-path",
  ".canvasflow-shape-add",
  ".canvasflow-shape-picker",
  ".canvasflow-mermaid-edit",
  ".canvasflow-mermaid-panel-button",
].join(", ");

/** Remove everything CanvasFlow added inside `root`, including in editor iframes there. */
export function clearCanvasFlowMarks(root: Element | Document | null | undefined) {
  if (!root) return;
  try {
    root.querySelectorAll(OWN_ELEMENTS).forEach(el => el.remove());
    // Not `instanceof Element`: an editor iframe's elements come from another window.
    const elements: Element[] = root.nodeType === Node.ELEMENT_NODE ? [root as Element] : [];
    root.querySelectorAll("*").forEach(el => elements.push(el));
    for (const el of elements) clearMarks(el);
    root.querySelectorAll("iframe").forEach(frame => {
      try { clearCanvasFlowMarks(frame.contentDocument?.body); } catch { /* ignore */ }
    });
  } catch (err) {
    console.error("[CanvasFlow] clean up", err);
  }
}

function clearMarks(el: Element) {
  for (const name of el.getAttributeNames()) {
    if (name.startsWith("data-canvasflow-")) el.removeAttribute(name);
  }
  for (const cls of Array.from(el.classList)) {
    if (cls.startsWith("canvasflow-")) el.classList.remove(cls);
  }
  const style = (el as HTMLElement | SVGElement).style;
  if (style) {
    for (const prop of Array.from(style)) {
      if (prop.startsWith("--canvasflow-")) style.removeProperty(prop);
    }
  }
}
