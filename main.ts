import { App, ItemView, Modal, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import type { SettingDefinitionItem } from "obsidian";
import { CardTools } from "./src/cardTools";
import { canvasToMermaid, codecFor, diagramKindOf } from "./src/mermaidDiagrams";
import { mermaidToCanvas } from "./src/mermaidImport";
import { MermaidNoteEditor } from "./src/mermaidNote";
import { MERMAID_VIEW_TYPE, MermaidPanel } from "./src/mermaidPanel";
import type { CanvasDoc, CardData } from "./src/canvasData";
import type { BBox, Canvas, CanvasItem, CanvasNode, CanvasView } from "./src/canvasInternals";

interface CanvasFlowSettings {
  enabledByDefault: boolean;
  focusCardOnClick: boolean;
  /** Percent of the screen a focused card should fill. */
  focusSize: number;
  showStatusPill: boolean;
  showBackButton: boolean;
  exitFocusOnEscape: boolean;
  showCardFormatting: boolean;
  /** Line labels stay a readable size when zoomed out (Obsidian's default). Off: they shrink with the canvas. */
  keepLabelsReadable: boolean;
}

const DEFAULT_SETTINGS: CanvasFlowSettings = {
  enabledByDefault: false,
  focusCardOnClick: true,
  focusSize: 50,
  showStatusPill: true,
  showBackButton: true,
  exitFocusOnEscape: true,
  showCardFormatting: true,
  keepLabelsReadable: true,
};

const LABELS_ZOOM_CLASS = "canvasflow-labels-zoom";

type Viewport = { x: number; y: number; zoom: number };

/** Never zoom past 200% when focusing, so small cards don't blow up. */
const MAX_FOCUS_SCALE = 2;
const GLIDE_DURATION_MS = 550;
/** Deepest mid-glide pull-back, in log2 zoom units (0.35 is about 22% further out). */
const MAX_PULL_BACK = 0.35;
/** Pointer movement beyond this between press and release counts as a drag, not a click. */
const DRAG_THRESHOLD_PX = 5;

export default class CanvasFlowPlugin extends Plugin {
  settings!: CanvasFlowSettings;
  cardTools!: CardTools;

  private flowEnabled = false;
  private focusedNodeEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private backButtonEl: HTMLButtonElement | null = null;
  /** The view from before you focused a card. Set while a card is focused; Escape and "Back to canvas" then zoom out to fit every card. */
  private returnView: Viewport | null = null;
  private pointerDownAt: { x: number; y: number } | null = null;
  private panFrame: number | null = null;

  async onload() {
    await this.loadSettings();

    this.addSettingTab(new CanvasFlowSettingTab(this.app, this));

    this.cardTools = new CardTools(
      this,
      () => this.settings.showCardFormatting,
      (canvas: Canvas, asCodeBlock) => void this.copyAsMermaid(asCodeBlock, canvas),
      () => void this.openMermaidPanel(),
    );
    this.cardTools.load();

    this.applyLabelScaling();
    this.register(() => document.body.classList.remove(LABELS_ZOOM_CLASS));

    this.addRibbonIcon("focus", "Toggle CanvasFlow Focus", () => {
      this.toggleFlowMode();
    });

    this.addCommand({
      id: "toggle-focus",
      name: "Toggle focus",
      callback: () => this.toggleFlowMode(),
    });

    this.addCommand({
      id: "focus-selected-canvas-card",
      name: "Focus selected Canvas card",
      callback: () => this.focusSelectedCanvasCard(),
    });

    this.addCommand({
      id: "zoom-back-out",
      name: "Back to canvas (exit focus)",
      callback: () => this.exitFocus(),
    });

    this.addCommand({
      id: "copy-as-mermaid",
      name: "Copy canvas as Mermaid",
      callback: () => this.copyAsMermaid(false),
    });

    this.addCommand({
      id: "copy-as-mermaid-block",
      name: "Copy canvas as Mermaid code block (for notes)",
      callback: () => this.copyAsMermaid(true),
    });

    this.registerView(MERMAID_VIEW_TYPE, leaf => new MermaidPanel(leaf));
    new MermaidNoteEditor(this).load();

    this.addCommand({
      id: "open-mermaid-panel",
      name: "Open Mermaid code panel",
      callback: () => this.openMermaidPanel(),
    });

    this.addCommand({
      id: "add-mermaid-diagram",
      name: "Add Mermaid diagram to canvas",
      callback: () => this.openMermaidImport(),
    });

    this.registerDomEvent(document, "pointerdown", (evt: PointerEvent) => this.handlePointerDown(evt), true);
    this.registerDomEvent(document, "click", (evt: MouseEvent) => this.handleDocumentClick(evt), true);
    this.registerDomEvent(document, "wheel", (evt: WheelEvent) => this.handleWheel(evt), { capture: true, passive: false });
    this.registerDomEvent(document, "keydown", (evt: KeyboardEvent) => this.handleKeydown(evt), true);

    // The pill and back button belong to the canvas, so hide them when you switch to a note.
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.refreshOverlays()));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.refreshOverlays()));

    this.app.workspace.onLayoutReady(() => {
      if (this.settings.enabledByDefault) {
        this.enableFlowMode();
      }
    });
  }

  onunload() {
    this.cancelPan();
    this.disableFlowMode();
  }

  async loadSettings() {
    // Only keep current settings, so options removed in later versions drop out of data.json.
    const loaded: unknown = await this.loadData();
    const saved = (loaded && typeof loaded === "object" ? loaded : {}) as Record<string, unknown>;
    const settings: Record<keyof CanvasFlowSettings, unknown> = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof CanvasFlowSettings)[]) {
      if (key in saved) settings[key] = saved[key];
    }
    this.settings = settings as CanvasFlowSettings;
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  /** styles.css does the rest: with this class, line labels shrink and grow like card text. */
  applyLabelScaling() {
    document.body.classList.toggle(LABELS_ZOOM_CLASS, !this.settings.keepLabelsReadable);
  }

  private toggleFlowMode() {
    if (this.flowEnabled) this.disableFlowMode();
    else this.enableFlowMode();
  }

  private enableFlowMode() {
    this.flowEnabled = true;
    document.body.classList.add("canvasflow-enabled");
    this.updateStatusPill();
    new Notice("CanvasFlow Focus on");
  }

  private disableFlowMode() {
    this.flowEnabled = false;
    document.body.classList.remove("canvasflow-enabled");
    this.clearFocusedNode();
    this.removeStatusPill();
    this.removeBackButton();
    this.returnView = null;
    new Notice("CanvasFlow Focus off");
  }

  private getActiveCanvasView(): CanvasView | null {
    const activeView = this.app.workspace.getActiveViewOfType(ItemView);

    if (activeView?.getViewType?.() === "canvas") return activeView;
    return null;
  }

  /**
   * True when the tab you're working in is a canvas. Uses the most recent tab
   * in the main area, so clicking into a sidebar doesn't count as leaving.
   */
  private isCanvasShowing(): boolean {
    const leaf = this.app.workspace.getMostRecentLeaf();
    return leaf?.view?.getViewType?.() === "canvas";
  }

  private getCanvasObject(): Canvas | null {
    const view = this.getActiveCanvasView();
    return view?.canvas ?? null;
  }

  private handlePointerDown(evt: PointerEvent) {
    this.pointerDownAt = { x: evt.clientX, y: evt.clientY };
    this.cancelPan();
  }

  /** True when the pointer moved between press and release, i.e. the user dragged the canvas or a card. */
  private wasDrag(evt: MouseEvent): boolean {
    const start = this.pointerDownAt;
    if (!start) return false;
    return Math.hypot(evt.clientX - start.x, evt.clientY - start.y) > DRAG_THRESHOLD_PX;
  }

  private handleDocumentClick(evt: MouseEvent) {
    if (!this.flowEnabled) return;

    const target = evt.target as HTMLElement | null;
    if (!target) return;

    if (target.closest(".canvasflow-back-button")) {
      evt.preventDefault();
      evt.stopPropagation();
      this.exitFocus();
      return;
    }

    // Moving a card ends in a click; that's not a request to focus it.
    if (this.wasDrag(evt)) return;

    // Only clicks on cards do anything. The blank canvas, the card action bar and other controls are left to Obsidian.
    if (target.closest(".canvas-menu-container, .canvas-menu, .canvas-controls, .canvas-card-menu, .menu")) return;

    const nodeEl = target.closest<HTMLElement>(".canvas-node");
    if (!nodeEl) return;

    if (!this.settings.focusCardOnClick) return;

    // Second click of a double-click (which opens the card for editing), or clicks while editing.
    if (evt.detail > 1) return;
    if (nodeEl.classList.contains("is-editing") || target.closest(".cm-editor, .markdown-source-view")) return;

    const canvas = this.getCanvasObject();
    const node = canvas ? this.findNodeForElement(canvas, nodeEl) : null;
    if (!canvas || !node) return;

    window.setTimeout(() => this.focusNode(canvas, node), 0);
  }

  private handleKeydown(evt: KeyboardEvent) {
    if (!this.flowEnabled || !this.settings.exitFocusOnEscape) return;

    const target = evt.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable='true'], .cm-editor")) return;

    // Delete/Backspace are left to Obsidian, which deletes the selected cards.
    if (evt.key === "Escape" && this.returnView) {
      evt.preventDefault();
      evt.stopPropagation();
      this.exitFocus();
    }
  }

  /**
   * Obsidian's canvas animates toward a target viewport (tx, ty, tZoom); x, y
   * and zoom are the in-between values. Read the target so we never save a
   * position from the middle of an animation. x/y are the canvas point at the
   * center of the screen; zoom is log2 of the scale (0 = 100%).
   */
  private getCurrentViewport(): Viewport | null {
    const canvas = this.getCanvasObject();
    if (!canvas) return null;

    const x = canvas.tx ?? canvas.x;
    const y = canvas.ty ?? canvas.y;
    const zoom = canvas.tZoom ?? canvas.zoom;

    if (typeof x === "number" && typeof y === "number" && typeof zoom === "number") {
      return { x, y, zoom };
    }

    return null;
  }

  /**
   * Glide the canvas to a viewport. Used for every focus and back move so they
   * all look the same.
   *
   * We animate ourselves instead of using Obsidian's built-in animation: that
   * one skips pans that don't change the zoom (it jumps in one frame), and
   * leftover trackpad momentum makes it jump to the end.
   *
   * For moves at a similar zoom (card to card), the camera pulls back a little
   * in the middle so you can see where it's going.
   */
  private moveViewport(canvas: Canvas, to: Viewport) {
    this.cancelPan();

    const from = this.getCurrentViewport();
    if (!from || typeof canvas.setViewport !== "function") {
      if (typeof canvas.markViewportChanged === "function") {
        canvas.tx = to.x;
        canvas.ty = to.y;
        canvas.tZoom = to.zoom;
        canvas.zoomCenter = null;
        canvas.markViewportChanged();
      }
      return;
    }

    // Pull-back depth (log2 zoom units): grows with how far we travel on screen,
    // fades out for moves that already zoom a lot.
    const rect = canvas.canvasRect ?? canvas.wrapperEl?.getBoundingClientRect?.();
    const screenDistance = Math.hypot(to.x - from.x, to.y - from.y) * Math.pow(2, from.zoom);
    const travel = rect?.width ? Math.min(1, screenDistance / rect.width) : 0;
    const zoomChange = Math.abs(to.zoom - from.zoom);
    const pullBack = MAX_PULL_BACK * travel * Math.max(0, 1 - zoomChange / 0.5);

    const startedAt = performance.now();
    const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - startedAt) / GLIDE_DURATION_MS));
      const k = easeInOutCubic(t);
      // Checked above; `?.` because the check doesn't carry into this callback.
      canvas.setViewport?.(
        from.x + (to.x - from.x) * k,
        from.y + (to.y - from.y) * k,
        from.zoom + (to.zoom - from.zoom) * k - pullBack * Math.sin(Math.PI * t),
      );
      this.panFrame = t < 1 ? window.requestAnimationFrame(step) : null;
    };

    this.panFrame = window.requestAnimationFrame(step);
  }

  private cancelPan() {
    if (this.panFrame !== null) window.cancelAnimationFrame(this.panFrame);
    this.panFrame = null;
  }

  /** Swallow scrolls during a glide so trackpad momentum can't knock it off course. */
  private handleWheel(evt: WheelEvent) {
    if (this.panFrame === null) return;
    if (!(evt.target as HTMLElement | null)?.closest?.(".canvas-wrapper")) return;
    evt.preventDefault();
    evt.stopPropagation();
  }

  /**
   * The view that fits every card, worked out the same way as Obsidian's
   * "Zoom to fit" (10% margin, never past 100%), so we can glide there.
   */
  private getFitViewport(canvas: Canvas): Viewport | null {
    const rect = canvas.canvasRect ?? canvas.wrapperEl?.getBoundingClientRect?.();
    const nodes: CanvasNode[] = canvas.nodes ? Array.from(canvas.nodes.values()) : [];
    if (!rect?.width || !rect?.height || nodes.length === 0) return null;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const node of nodes) {
      const bbox = this.getNodeBBox(node);
      if (!bbox) continue;
      minX = Math.min(minX, bbox.minX);
      minY = Math.min(minY, bbox.minY);
      maxX = Math.max(maxX, bbox.maxX);
      maxY = Math.max(maxY, bbox.maxY);
    }
    if (!Number.isFinite(minX)) return null;

    const scale = Math.min(
      rect.width / (1.1 * Math.max(1, maxX - minX)),
      rect.height / (1.1 * Math.max(1, maxY - minY)),
      1,
    );
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom: Math.log2(scale) };
  }

  /** Leave focus and zoom out to show every card. */
  private exitFocus() {
    const canvas = this.getCanvasObject();
    const previous = this.returnView;
    this.returnView = null;

    // An empty canvas has nothing to fit, so fall back to the view from before focusing.
    const target = canvas ? (this.getFitViewport(canvas) ?? previous) : null;
    if (canvas && target) this.moveViewport(canvas, target);

    // We've left that card's view, so clicking it again should focus it again.
    this.clearFocusedNode();
    this.updateBackButton();
    this.updateStatusPill();
  }

  private focusSelectedCanvasCard() {
    const canvas = this.getCanvasObject();
    const selected = canvas?.selection ? Array.from(canvas.selection).find(isCard) : null;

    if (!canvas || !selected) {
      new Notice("Select a Canvas card first");
      return;
    }

    this.focusNode(canvas, selected);
  }

  /**
   * Zoom so the card fills `focusSize`% of the screen (capped at 200% zoom for
   * small cards) and center it, regardless of the current zoom level.
   */
  private focusNode(canvas: Canvas, node: CanvasNode) {
    const bbox = this.getNodeBBox(node);
    const rect = canvas.canvasRect ?? canvas.wrapperEl?.getBoundingClientRect?.();
    if (!bbox || !rect || !rect.width || !rect.height) return;

    // Moving from card to card keeps the original view, so one Escape gets you all the way out.
    if (!this.returnView) this.returnView = this.getCurrentViewport();

    const fill = this.settings.focusSize / 100;
    const width = Math.max(1, bbox.maxX - bbox.minX);
    const height = Math.max(1, bbox.maxY - bbox.minY);
    const scale = Math.min((rect.width * fill) / width, (rect.height * fill) / height, MAX_FOCUS_SCALE);

    this.moveViewport(canvas, {
      x: (bbox.minX + bbox.maxX) / 2,
      y: (bbox.minY + bbox.maxY) / 2,
      zoom: Math.log2(scale),
    });

    if (node.nodeEl) this.setFocusedNode(node.nodeEl);
    this.updateBackButton();
    this.updateStatusPill();
  }

  private getNodeBBox(node: CanvasNode): BBox | null {
    try {
      const bbox = node.getBBox?.();
      if (bbox && [bbox.minX, bbox.minY, bbox.maxX, bbox.maxY].every((v: unknown) => typeof v === "number")) return bbox;
    } catch { /* ignore */ }

    const x = node?.x, y = node?.y, width = node?.width, height = node?.height;
    if (typeof x === "number" && typeof y === "number" && typeof width === "number" && typeof height === "number") {
      return { minX: x, minY: y, maxX: x + width, maxY: y + height };
    }
    return null;
  }

  private findNodeForElement(canvas: Canvas, nodeEl: HTMLElement): CanvasNode | null {
    if (!(canvas.nodes instanceof Map)) return null;
    for (const node of canvas.nodes.values()) {
      if (node?.nodeEl === nodeEl) return node;
    }
    return null;
  }

  private setFocusedNode(nodeEl: HTMLElement) {
    this.clearFocusedNode();
    this.focusedNodeEl = nodeEl;
    this.updateStatusPill();
  }

  private clearFocusedNode() {
    this.focusedNodeEl = null;
  }

  /** Show or hide the status pill and back button to match the current settings and tab. */
  refreshOverlays() {
    this.updateStatusPill();
    this.updateBackButton();
  }

  private updateStatusPill() {
    if (!this.flowEnabled || !this.settings.showStatusPill || !this.isCanvasShowing()) {
      this.removeStatusPill();
      return;
    }

    if (!this.statusEl) {
      this.statusEl = createDiv();
      this.statusEl.className = "canvasflow-status";
      document.body.appendChild(this.statusEl);
    }

    const focused = this.focusedNodeEl ? " • focused" : "";
    this.statusEl.textContent = `CanvasFlow Focus${focused}`;
  }

  private removeStatusPill() {
    this.statusEl?.remove();
    this.statusEl = null;
  }

  private updateBackButton() {
    if (!this.flowEnabled || !this.settings.showBackButton || !this.returnView || !this.isCanvasShowing()) {
      this.removeBackButton();
      return;
    }

    if (!this.backButtonEl) {
      this.backButtonEl = createEl("button");
      this.backButtonEl.className = "canvasflow-back-button";
      this.backButtonEl.type = "button";
      this.backButtonEl.textContent = "← Back to canvas";
      document.body.appendChild(this.backButtonEl);
    }
  }

  private removeBackButton() {
    this.backButtonEl?.remove();
    this.backButtonEl = null;
  }

  /**
   * Copy the canvas as Mermaid code. With cards selected, only those
   * cards and the lines between them are copied.
   */
  private async copyAsMermaid(asCodeBlock: boolean, canvas: Canvas | null = this.getCanvasObject()) {
    let data: CanvasDoc | null | undefined = null;
    try { data = canvas?.getData?.(); } catch { /* ignore */ }
    if (!canvas || !data) {
      new Notice("Open a Canvas first");
      return;
    }

    const selected = new Set<string>();
    for (const item of Array.from(canvas.selection ?? [])) {
      if (item?.nodeEl && typeof item.id === "string") selected.add(item.id);
    }

    const result = canvasToMermaid(data, { onlyIds: selected });
    if (result.nodeCount === 0) {
      new Notice("Nothing to copy: the canvas has no cards");
      return;
    }

    const text = asCodeBlock ? "```mermaid\n" + result.code + "\n```\n" : result.code;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      new Notice("Couldn't copy to the clipboard");
      return;
    }

    const cards = `${result.nodeCount} ${result.nodeCount === 1 ? "card" : "cards"}`;
    const lines = `${result.edgeCount} ${result.edgeCount === 1 ? "line" : "lines"}`;
    new Notice(`Copied ${selected.size ? "selection" : "canvas"} as Mermaid (${cards}, ${lines})`);
  }

  /** Show the Mermaid code panel in the right sidebar, opening it if it isn't there yet. */
  private async openMermaidPanel() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(MERMAID_VIEW_TYPE)[0];
    if (!leaf) {
      const created = workspace.getRightLeaf(false);
      if (!created) return;
      leaf = created;
      await leaf.setViewState({ type: MERMAID_VIEW_TYPE, active: true });
    }
    await workspace.revealLeaf(leaf);
  }

  /** Ask for Mermaid code (starting from the clipboard when it holds some) and add it to the canvas. */
  private async openMermaidImport() {
    const canvas = this.getCanvasObject();
    if (!canvas || typeof canvas.importData !== "function") {
      new Notice("Open a Canvas first");
      return;
    }
    if (canvas.readonly) {
      new Notice("This canvas is read-only");
      return;
    }

    let clipboard = "";
    try { clipboard = await navigator.clipboard.readText(); } catch { /* ignore */ }
    const looksLikeDiagram = clipboard.trim().length > 0 && diagramKindOf(clipboard) !== null;

    new MermaidImportModal(this.app, looksLikeDiagram ? clipboard : "", code => this.addMermaidToCanvas(canvas, code)).open();
  }

  /**
   * Add a Mermaid diagram to the canvas as shapes, groups and lines, and select it.
   * It goes in the middle of the view, or beside the existing cards when it
   * would land on top of them. Throws when the code can't be read.
   */
  private addMermaidToCanvas(canvas: Canvas, code: string) {
    const center = canvas.posCenter?.() ?? { x: 0, y: 0 };
    const result = mermaidToCanvas(code, center);
    if (result.nodes.length === 0) throw new Error(`The ${codecFor(result.kind).label} has nothing in it`);

    const box = (items: CardData[]) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const item of items) {
        minX = Math.min(minX, item.x); minY = Math.min(minY, item.y);
        maxX = Math.max(maxX, item.x + item.width); maxY = Math.max(maxY, item.y + item.height);
      }
      return { minX, minY, maxX, maxY };
    };
    const existing: CardData[] = (canvas.getData?.()?.nodes ?? []).filter(n => typeof n?.x === "number");
    const added = box(result.nodes);
    const overlaps = existing.some(n =>
      n.x < added.maxX && n.x + n.width > added.minX && n.y < added.maxY && n.y + n.height > added.minY);
    if (overlaps) {
      const current = box(existing);
      const dx = Math.round(current.maxX + 120 - added.minX);
      const dy = Math.round((current.minY + current.maxY) / 2 - (added.minY + added.maxY) / 2);
      for (const node of result.nodes) { node.x += dx; node.y += dy; }
    }

    // openMermaidImport checked importData; `?.` because the check doesn't carry over.
    const created = canvas.importData?.({ nodes: result.nodes, edges: result.edges }, false);
    try {
      canvas.deselectAll?.();
      created?.forEach?.(node => canvas.select?.(node));
      canvas.zoomToSelection?.();
    } catch { /* ignore */ }
    try { canvas.requestSave?.(); } catch { /* ignore */ }
    try { if (canvas.getData) canvas.pushHistory?.(canvas.getData()); } catch { /* ignore */ }

    const cards = `${result.cardCount} ${result.cardCount === 1 ? "card" : "cards"}`;
    const lines = `${result.edges.length} ${result.edges.length === 1 ? "line" : "lines"}`;
    new Notice(`Added Mermaid ${codecFor(result.kind).label} (${cards}, ${lines})`);
  }
}

/** True if the selected item is a card (it has an element), not a line. */
function isCard(item: CanvasItem | null | undefined): item is CanvasNode {
  return !!item?.nodeEl;
}

/** A field of a thrown value, if it's an object that has one. */
function errorField(err: unknown, key: string): unknown {
  return typeof err === "object" && err !== null && key in err ? (err as Record<string, unknown>)[key] : undefined;
}

/** A box to paste or type Mermaid code into. Stays open, showing what's wrong, when the code can't be read. */
class MermaidImportModal extends Modal {
  constructor(app: App, private initial: string, private onSubmit: (code: string) => void) {
    super(app);
  }

  onOpen() {
    const { contentEl } = this;
    this.setTitle("Add Mermaid diagram");
    contentEl.addClass("canvasflow-mermaid-modal");

    contentEl.createEl("p", {
      cls: "setting-item-description",
      text: "Paste or type a Mermaid flowchart or state diagram. It's added to the canvas as shapes, groups and lines that you can move and edit.",
    });

    const input = contentEl.createEl("textarea", { cls: "canvasflow-mermaid-input" });
    input.spellcheck = false;
    input.placeholder = "flowchart TD\n    A[Start] --> B{Decide}\n    B -->|Yes| C[Do it]\n    B -->|No| D[Stop]";
    input.value = this.initial;

    const errorEl = contentEl.createDiv({ cls: "canvasflow-mermaid-error" });

    const submit = () => {
      errorEl.setText("");
      try {
        this.onSubmit(input.value);
      } catch (err) {
        const line = errorField(err, "line");
        const message = errorField(err, "message");
        const where = typeof line === "number" ? `Line ${line}: ` : "";
        errorEl.setText(where + (typeof message === "string" ? message : "This Mermaid code couldn't be read"));
        return;
      }
      this.close();
    };

    new Setting(contentEl)
      .addButton(button => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton(button => button.setButtonText("Add to canvas").setCta().onClick(submit));

    input.addEventListener("keydown", evt => {
      if (evt.key === "Enter" && (evt.metaKey || evt.ctrlKey)) {
        evt.preventDefault();
        submit();
      }
    });
    window.setTimeout(() => input.focus(), 0);
  }

  onClose() {
    this.contentEl.empty();
  }
}

type SettingKey = keyof CanvasFlowSettings;

/** One setting, as both the settings tab and Obsidian's settings search show it. */
interface SettingSpec {
  key: SettingKey;
  name: string;
  desc: string;
  /** A slider instead of a toggle. */
  slider?: { min: number; max: number; step: number; unit: string };
}

const SETTING_SPECS: SettingSpec[] = [
  {
    key: "showCardFormatting",
    name: "Card text formatting",
    desc: "Adds align, bold, italic and shape buttons to the action bar when you select a text card. Works whether or not CanvasFlow Focus is on. The lock button and the Add shape button at the bottom of the canvas are always shown.",
  },
  {
    key: "keepLabelsReadable",
    name: "Keep line labels readable when zoomed out",
    desc: "On: line labels stay a readable size however far you zoom out (Obsidian's default), which can make them look large next to the cards. Off: labels shrink and grow with the canvas, like the text on cards, and hide once you zoom out far enough that cards show placeholders.",
  },
  {
    key: "enabledByDefault",
    name: "Turn on CanvasFlow Focus at startup",
    desc: "Turn on CanvasFlow Focus automatically when Obsidian starts.",
  },
  {
    key: "focusCardOnClick",
    name: "Focus card on click",
    desc: "Clicking a Canvas card automatically brings it into focus while CanvasFlow Focus is on.",
  },
  {
    key: "focusSize",
    name: "Focused card size",
    desc: "How much of the screen a card fills when you click it with CanvasFlow Focus on. Small cards stop growing at 200% zoom.",
    slider: { min: 20, max: 90, step: 5, unit: "%" },
  },
  {
    key: "showStatusPill",
    name: "Show status pill",
    desc: "Show a small CanvasFlow Focus indicator while it's on.",
  },
  {
    key: "showBackButton",
    name: "Show back button",
    desc: "Shows a floating button while focused so users can return to the previous Canvas view.",
  },
  {
    key: "exitFocusOnEscape",
    name: "Escape exits focus",
    desc: "Press Escape to leave focus and zoom out to show every card.",
  },
];

function isSettingKey(key: string): key is SettingKey {
  return Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key);
}

/**
 * Obsidian 1.13 and later build the tab from getSettingDefinitions(), which
 * also puts these settings in the settings search. Older versions call
 * display() instead. Both read SETTING_SPECS and save through setControlValue().
 */
class CanvasFlowSettingTab extends PluginSettingTab {
  plugin: CanvasFlowPlugin;

  constructor(app: App, plugin: CanvasFlowPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return SETTING_SPECS.map(spec => ({
      name: spec.name,
      desc: spec.desc,
      control: spec.slider
        ? { type: "slider", key: spec.key, min: spec.slider.min, max: spec.slider.max, step: spec.slider.step, displayFormat: (value: number) => `${value}${spec.slider?.unit ?? ""}` }
        : { type: "toggle", key: spec.key },
    }));
  }

  getControlValue(key: string): unknown {
    return isSettingKey(key) ? this.plugin.settings[key] : undefined;
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (!isSettingKey(key) || typeof value !== typeof DEFAULT_SETTINGS[key]) return;
    (this.plugin.settings as unknown as Record<SettingKey, unknown>)[key] = value;
    await this.plugin.saveSettings();
    if (key === "showCardFormatting") this.plugin.cardTools.refreshAll();
    else if (key === "keepLabelsReadable") this.plugin.applyLabelScaling();
    else if (key === "showStatusPill" || key === "showBackButton") this.plugin.refreshOverlays();
  }

  /** For Obsidian before 1.13. */
  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    for (const spec of SETTING_SPECS) {
      const setting = new Setting(containerEl).setName(spec.name).setDesc(spec.desc);
      const { slider } = spec;
      if (slider) {
        setting.addSlider(control => control
          .setLimits(slider.min, slider.max, slider.step)
          .setValue(Number(this.plugin.settings[spec.key]))
          .onChange(value => this.setControlValue(spec.key, value)));
      } else {
        setting.addToggle(control => control
          .setValue(Boolean(this.plugin.settings[spec.key]))
          .onChange(value => this.setControlValue(spec.key, value)));
      }
    }
  }
}
