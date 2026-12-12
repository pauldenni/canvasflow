# CanvasFlow

Flowcharts and diagrams on Obsidian's Canvas. Draw a diagram on a canvas and get Mermaid code, or start from Mermaid code and get a canvas you can arrange by hand. Your diagrams stay ordinary `.canvas` files and ordinary `mermaid` code blocks, so they keep working with or without the plugin.

![A flowchart on a canvas with its Mermaid code in the panel beside it](assets/canvasflow-hero.png)

- **Mermaid, both ways:** a live code panel beside the canvas, notes whose Mermaid diagrams you can edit as a canvas, and commands to copy or add diagrams as code.
- **Five diagram types:** flowcharts, state diagrams, mindmaps, ER diagrams and class diagrams.
- **Diagramming tools:** 28 shapes, dashed and dotted lines, straight and elbow lines, movable line labels, text formatting and card locking.
- **CanvasFlow Focus:** click a card to glide to it and center it, for walking through a diagram.
- **Make diagrams with AI:** an agent skill teaches Claude and other AI assistants to draw CanvasFlow canvases from a plain-language description.

## Install

In Obsidian, open **Settings → Community plugins → Browse**, search for **CanvasFlow**, then install and enable it. CanvasFlow needs Obsidian 1.7.2 or later.

## Shapes

Click **Add shape** in the bar at the bottom of the canvas and pick one of 28 shapes, from rectangles, diamonds and circles to cylinders, documents, clouds and arrows. Click a shape to add it in the middle of the view, or drag it where you want it, then type its label.

![The Add shape menu open on a canvas](assets/canvasflow-shapes.png)

A shape is a text card underneath, so colors, connections and everything else work as usual. Select a card and use **Change shape** in its action bar to change its shape or turn it back into a plain card. **Outline style** sets the outline to solid, dashed or dotted, and its thickness.

## Lines and labels

- **Line style:** select lines and use **Line style** in the action bar for solid, dashed or dotted lines, and for thickness.
- **Line ends:** **Line end** in the action bar turns a line's arrowheads into circles or crosses, like Mermaid's `--o` and `--x`. Obsidian's own direction button still sets which ends have one.
- **Line shape:** the button in the bottom bar switches every line on the canvas between curved, straight and elbow lines. On an elbow line, drag the middle stretch to move the bend. Elbow lines that meet the same side of a card spread out so they don't overlap.
- **Labels:** double-click a line to add a label there. A line can have as many as you like. Drag a label along its line, or just off it to sit beside it. To edit a label, select the line and click the label. To remove one, delete its text.

Line labels stay a readable size when you zoom out. To have them shrink with the canvas instead, turn off **Keep line labels readable when zoomed out** in settings.

## Formatting and locking

Select a text card for **align**, **bold** and **italic** buttons in its action bar. You can hide these buttons in settings.

Click the **lock** button in any card's action bar to lock it. A locked card can't be moved, resized or deleted, but you can still edit its text. It shows a slightly heavier edge, and turns red when selected.

## Mermaid code panel

Click the `</>` button at the end of the canvas's bottom bar, or run **Open Mermaid code panel**, to see the canvas as Mermaid code in the right sidebar. It updates both ways:

![Typing a new line in the code panel adds a card to the canvas, and renaming a card on the canvas updates the code](assets/canvasflow-demo.gif)

- **Draw on the canvas** and the code updates.
- **Edit the code** and the canvas updates a moment after you stop typing. Only what you changed changes: cards keep their place, new nodes appear next to the card they connect to, and locked cards are never removed. If an edit would remove most of the canvas, the panel asks first.

Code that can't be read is never applied. The panel tells you which line is wrong. Undo on the canvas undoes a change made from the code.

The canvas is what gets saved, so when you click away, the code is rewritten in the panel's own layout. Comments and line order aren't kept. Card positions, sizes and line bends stay as they are, since Mermaid has no way to say them.

## Edit a note's Mermaid diagram as a canvas

In live preview, hover over a Mermaid diagram in a note and click **Edit as a canvas** at its top right. You can also put the cursor in the code and run **Edit Mermaid block as a canvas**, or choose it from the right-click menu.

The first time, CanvasFlow makes a canvas next to the note (for example `My note flowchart.canvas`) and opens it beside the note. After that, the note and the canvas keep each other up to date: change either one, and the other follows a couple of seconds after it's saved.

![A note with a Mermaid flowchart beside the canvas linked to it](assets/canvasflow-linked-note.png)

The block gets one extra line starting `%% CanvasFlow link`, which Mermaid ignores. It's how the note and the canvas find each other, even after you rename or move them. Delete it to unlink them. Once the canvas changes, the block is rewritten in CanvasFlow's layout, so comments and line order aren't kept.

## Add and copy Mermaid code

- **Add Mermaid diagram to canvas:** paste Mermaid code (it starts with your clipboard, if that holds a diagram) and click **Add to canvas**. The diagram is laid out for you and selected, so you can drag it straight away.
- **Copy as Mermaid:** select cards and click a copy button in the action bar, or run **Copy canvas as Mermaid** or **Copy canvas as Mermaid code block (for notes)**. With nothing selected, the whole canvas is copied.

From a flowchart, shapes, subgraphs (as groups), arrowheads (including circle and cross ends), dotted and thick lines, labels and colors all carry over. Mermaid lays out charts itself, so positions and line bends aren't part of the code. Sequence diagrams, Gantt charts and pie charts aren't supported.

## Diagram types

Each type comes onto the canvas as cards and lines you can edit, and goes back to the same kind of code. A canvas you draw yourself is treated as a flowchart.

- **Flowcharts** (`flowchart`): nodes become shapes, and subgraphs become groups.
- **State diagrams** (`stateDiagram-v2`): states are cards and composite states are groups. Start and end dots, choices, forks and joins get their own small shapes, and notes sit beside their state.
- **Mindmaps** (`mindmap`): the root sits in the middle, with branches on both sides.
- **ER diagrams** (`erDiagram`): an entity is a card with its name in bold and one attribute per line. Each relationship shows its name in the middle and how many at each end (`1`, `0..1`, `1..*`, `0..*`). Renaming a card renames the entity.
- **Class diagrams** (`classDiagram`): a class is a card with its name in bold and its members below, and namespaces are groups. A canvas line can only end in an arrow, but the real kind (inheritance, composition and so on) is saved and written back to the code.

For ER and class cards, keep the name in bold on the first line.

## CanvasFlow Focus

Turn it on with the ribbon icon or the **Toggle focus** command. Click a card to zoom in and center it, and click another to glide to it. Press Escape, or click **Back to canvas**, to zoom back out. You can still pan, zoom and drag as usual. Set how much of the screen a focused card fills under **Focused card size** in settings.

## Make diagrams with AI

The [`skill/canvasflow`](skill/canvasflow) folder is an [Agent Skill](https://agentskills.io). It teaches AI assistants like Claude how CanvasFlow works, so the canvases they make look right in Obsidian the first time. Ask in plain language:

- "Make a flowchart of our customer onboarding process as a canvas."
- "Add a flowchart of how we handle refunds to Refunds.md."
- "Add a rollback step to the deploy flowchart."

To install it, download `canvasflow-skill.zip` from the [latest release](https://github.com/pauldenni/canvasflow/releases/latest) and unzip it. For Claude Code, put the `canvasflow` folder in `~/.claude/skills/`, then start Claude Code in your vault. Other assistants that support Agent Skills have their own skills folder. The skill is a separate download: installing the plugin doesn't add it.

## Commands

- Toggle focus
- Focus selected Canvas card
- Back to canvas (exit focus)
- Open Mermaid code panel
- Add Mermaid diagram to canvas
- Copy canvas as Mermaid
- Copy canvas as Mermaid code block (for notes)
- Edit Mermaid block as a canvas (with the cursor in a Mermaid block)

## Build from source

Run `npm install`, then `npm run build`, and copy `main.js`, `manifest.json` and `styles.css` to your vault's `.obsidian/plugins/canvasflow/` folder. To have every build copy them there for you, put that folder's full path in a `.vault-plugin-dir` file next to `package.json`.

## License

MIT. See [LICENSE](LICENSE).

CanvasFlow lays out diagrams with [dagre](https://github.com/dagrejs/dagre) and [graphlib](https://github.com/dagrejs/graphlib), both MIT licensed, copyright (c) 2012-2014 Chris Pettitt. Their license notice is included at the top of `main.js`.
