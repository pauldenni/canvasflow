---
name: canvasflow
description: Create and edit flowcharts and other diagrams (state diagrams, mindmaps, ER diagrams, class diagrams) in an Obsidian vault as Canvas files (.canvas) or Mermaid code, using the CanvasFlow plugin's shapes, line styles, labels and Mermaid-to-canvas link. Use when asked to make, change or convert a flowchart, process map, decision tree, state machine, mindmap, data model, class diagram or other diagram in Obsidian, to edit a .canvas file, or to turn Mermaid into a canvas or a canvas into Mermaid.
license: MIT
---

# CanvasFlow: flowcharts and diagrams on Obsidian Canvas

CanvasFlow is an Obsidian plugin. It adds flowchart features to Obsidian's own Canvas, and keeps Mermaid diagrams in notes linked to canvases: flowcharts, state diagrams, mindmaps, ER diagrams and class diagrams. Everything it saves goes in standard files:

- A canvas is a standard JSON Canvas file (`.canvas`). CanvasFlow adds a few extra fields, all named `canvasflow…`. Obsidian keeps those fields, and apps without the plugin ignore them and show plain cards and curved lines. So the files stay valid and readable whether or not the plugin is installed.
- A Mermaid diagram is a standard ` ```mermaid ` code block in a note.

## Pick the right output

| The user wants | Write |
|---|---|
| A diagram inside a note, or one that has to show up on GitHub or in other Markdown tools | A Mermaid block in the note (see [references/mermaid.md](references/mermaid.md)) |
| A diagram they'll arrange, resize and annotate by hand, or one with shapes Mermaid lacks (star, cloud, arrows, octagon, speech bubble) | A `.canvas` file (see [references/canvas-fields.md](references/canvas-fields.md)) |
| Both a note and a canvas kept in step | A Mermaid block, then have the user run **Edit Mermaid block as a canvas** in Obsidian (see "Linked notes and canvases" below) |

If you're not sure, write Mermaid.

## Works with the json-canvas skill

Obsidian's own [`json-canvas` skill](https://github.com/obsidianmd/obsidian-skills) covers standard JSON Canvas files. This skill adds what CanvasFlow puts on top: shapes, line styles, extra labels, text formatting, locks and the Mermaid link. If both are installed, follow both. Where they differ, this skill wins for CanvasFlow's `canvasflow…` fields. Without the plugin, a canvas from this skill is still a valid canvas that json-canvas can read and edit. It's shorter, harder to get wrong, and CanvasFlow can turn it into a canvas with one command (**Add Mermaid diagram to canvas**).

## Writing a .canvas file

Read [references/canvas-fields.md](references/canvas-fields.md) before you write or edit one. The essentials:

1. The top level is `{ "nodes": [...], "edges": [...] }`. It can also hold `"canvasflowLinePath"`.
2. Every node needs `id`, `type` (`text`, `file`, `link` or `group`), and whole-number `x`, `y`, `width` and `height`. Give each one a new 16-character lowercase hex id, unique in the file.
3. A shape is a **text** node with `"canvasflowShape": "<shape id>"`. Use the shape's default size from the reference so the label fits.
4. Every edge needs `id`, `fromNode` and `toNode`, and they must be the ids of nodes in the file. Also set `fromSide` and `toSide` (`top`, `right`, `bottom`, `left`), so lines leave and enter cards the way the chart flows.
5. A line has an arrowhead at its end (`toEnd`) and none at its start (`fromEnd`) unless you say otherwise. Use `"toEnd": "none"` for a plain line and `"fromEnd": "arrow"` for an arrow at both ends.
6. Lay cards out on a grid. Leave about 90 units between rows and 60 to 80 between cards in a row. Put a group's cards fully inside the group's rectangle with about 30 units of padding, because a card counts as inside a group only if it's fully inside.
7. Build the file with a JSON serializer (`json.dumps`, `JSON.stringify`), not by pasting strings together. A serializer escapes quotes and line breaks for you.
8. In card text and labels, a line break is the JSON escape `\n`. Don't double-escape it as `\\n`: Obsidian then shows the two characters `\` and `n` in the card instead of a new line. And never put a raw line break inside a JSON string, because that makes the file invalid.
9. Run `python3 scripts/check_canvas.py <file.canvas>` afterwards. It checks the JSON, the ids, the edge ends and every CanvasFlow field. Fix what it reports.

When you **edit** an existing canvas:

- Keep every field you don't mean to change, including ones you don't recognise. They may belong to Obsidian, CanvasFlow or another plugin.
- Keep `canvasflowMermaidId` on cards and groups that have one, and `canvasflowMermaidLink` at the top level. They tie the canvas to Mermaid code. Keep `canvasflowDiagram` too, and set it on cards you add to a canvas that has it (same value), so the canvas is still written as that kind of diagram. Copy a card's `canvasflowMermaidId` to a new card only when the new card replaces it.
- Don't add `canvasflowBend` yourself. The plugin writes it when the user drags an elbow line's bend.
- Keep `canvasflowLocked: true` where it is. The user locked that card so it wouldn't move, so don't move, resize or delete it unless they ask.
- If the canvas is open in Obsidian, Obsidian may save over your change. Ask the user to close it first, or tell them to check it after you write.

## Writing Mermaid that CanvasFlow reads well

Read [references/mermaid.md](references/mermaid.md) for the full list of shapes and what carries over. The essentials:

- These can be turned into canvases and back: flowcharts (`flowchart`, `graph`), state diagrams (`stateDiagram-v2`), mindmaps (`mindmap`), ER diagrams (`erDiagram`) and class diagrams (`classDiagram`). Sequence diagrams, Gantt charts, pie charts and other chart types can't. Pick the kind that fits what the user describes: a process or decision tree is a flowchart, a lifecycle or set of modes is a state diagram, a brainstorm or topic outline is a mindmap, a data model is an ER diagram, and code structure is a class diagram.
- Each kind has its own rules for what carries over to a canvas: read its section in [references/mermaid.md](references/mermaid.md) before writing it.
- Give nodes short, readable ids (`Start`, `Check`, `Ship`), not `A`, `B`, `C`. A card keeps its Mermaid id, so the user sees the same names in the Mermaid code panel.
- In a flowchart, shapes, subgraphs, arrowheads, dotted and thick lines, labels, and colours from `style`, `classDef`, `class`, `:::` and `linkStyle` all carry over. `click` actions and icons don't. Circle (`--o`) and cross (`--x`) line ends become arrows.

## Linked notes and canvases

**Edit Mermaid block as a canvas** links a note's Mermaid block to a canvas file next to the note. From then on, while Obsidian is running, a change on either side is copied to the other a couple of seconds after it's saved.

- A linked block has a comment line like `%% CanvasFlow link 1a2b3c4d (keeps this chart tied to its canvas)`. Never remove or change that line unless the user asks to unlink the chart. The matching canvas has `"canvasflowMermaidLink": { "id": "1a2b3c4d", "note": "path/to/Note.md" }` at its top level.
- To change a linked chart, edit **one** side: usually the Mermaid block, since it's shorter. Obsidian brings the canvas up to date. If you change both sides while Obsidian is closed, they can disagree, and the next save wins.
- Once the canvas side changes, the block is rewritten in CanvasFlow's own layout, so comments and line order in the block aren't kept. Tell the user that if they ask why their formatting changed.
- Don't set up a link by hand. Write the Mermaid block and have the user run the command, so the plugin creates the canvas and the link together.

## Things to tell the user

- Shapes, line styles, extra labels, text formatting and locks show only with CanvasFlow installed. Without it, the canvas still opens, with plain cards and lines.
- Turning a canvas into Mermaid is done in Obsidian (**Copy canvas as Mermaid**, or the **Open Mermaid code panel** command). If you do it yourself, follow the mapping in [references/mermaid.md](references/mermaid.md). Positions, sizes and line bends don't carry over to Mermaid.
