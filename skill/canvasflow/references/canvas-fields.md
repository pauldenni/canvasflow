# Canvas file reference

A `.canvas` file is [JSON Canvas](https://jsoncanvas.org) 1.0. CanvasFlow adds optional fields named `canvasflow…`. Leave a field out to get the default. Don't write default values out, because the plugin removes them anyway.

## Standard fields (JSON Canvas)

### Nodes

| Field | Applies to | Value |
|---|---|---|
| `id` | all | Unique string. Obsidian uses 16 lowercase hex characters, e.g. `"3f9a0c21b7d45e88"`. |
| `type` | all | `"text"`, `"file"`, `"link"` or `"group"` |
| `x`, `y` | all | Top-left corner, whole numbers. y grows downwards. |
| `width`, `height` | all | Whole numbers |
| `color` | all | `"1"` red, `"2"` orange, `"3"` yellow, `"4"` green, `"5"` cyan, `"6"` purple, or a hex colour like `"#4a90d9"` |
| `text` | text | Markdown |
| `file` | file | Vault path, e.g. `"Projects/Plan.md"` |
| `subpath` | file | Optional heading or block, e.g. `"#Goals"` |
| `url` | link | Web address |
| `label` | group | Title shown above the group |
| `background`, `backgroundStyle` | group | Optional image path, and `"cover"`, `"ratio"` or `"repeat"` |

Order matters: nodes later in the list are drawn on top. Put groups before the cards inside them, and outer groups before inner ones.

### Edges

| Field | Value |
|---|---|
| `id` | Unique string, same format as node ids |
| `fromNode`, `toNode` | Ids of nodes in the file |
| `fromSide`, `toSide` | `"top"`, `"right"`, `"bottom"` or `"left"`. Optional, but set them: for a top-down chart, `bottom` → `top`; for left-to-right, `right` → `left`. |
| `fromEnd` | `"none"` (default) or `"arrow"` |
| `toEnd` | `"arrow"` (default) or `"none"` |
| `color` | Same values as node `color` |
| `label` | The line's first label (text) |

## CanvasFlow fields

### On a text node

**`canvasflowShape`**: draws the card as a shape. The value is a shape id. Use the default size so the label fits, and make the card bigger for long labels.

| Shape id | Name | Default size (w × h) |
|---|---|---|
| `rectangle` | Rectangle | 240 × 120 |
| `terminator` | Rounded rectangle (start/end) | 240 × 90 |
| `ellipse` | Circle | 180 × 180 |
| `diamond` | Diamond (decision) | 200 × 200 |
| `triangle` | Triangle | 220 × 180 |
| `merge` | Inverted triangle | 220 × 180 |
| `parallelogram` | Parallelogram (input/output) | 240 × 120 |
| `trapezoid` | Trapezoid (manual operation) | 240 × 120 |
| `hexagon` | Hexagon (preparation) | 240 × 130 |
| `octagon` | Octagon | 180 × 180 |
| `star` | Star | 200 × 190 |
| `cloud` | Cloud | 260 × 170 |
| `arrow` | Arrow | 240 × 120 |
| `arrow-left` | Left arrow | 240 × 120 |
| `double-arrow` | Double arrow | 260 × 120 |
| `chevron` | Chevron | 240 × 120 |
| `pentagon-arrow` | Pentagon arrow | 240 × 120 |
| `process` | Predefined process (subroutine) | 260 × 120 |
| `document` | Document | 220 × 140 |
| `documents` | Documents | 240 × 160 |
| `cylinder` | Cylinder (database) | 160 × 190 |
| `cylinder-side` | Horizontal cylinder | 220 × 130 |
| `stored-data` | Stored data | 220 × 130 |
| `display` | Display | 220 × 130 |
| `paper-tape` | Paper tape | 220 × 140 |
| `speech` | Speech bubble | 240 × 150 |
| `brace` | Right brace note | 240 × 140 |
| `brace-left` | Left brace note | 240 × 140 |

A text node without `canvasflowShape` is an ordinary card.

**`canvasflowShapeLine`**: a shape's outline. Only use it on a node that has `canvasflowShape`.

```json
"canvasflowShapeLine": { "style": "dashed", "width": 4 }
```

- `style`: `"dashed"` or `"dotted"`. Leave it out for solid.
- `width`: `1` thin (default), `2` medium, `4` thick, `6` extra thick.

**`canvasflowText`**: formatting for the whole card. Text nodes only.

```json
"canvasflowText": { "align": "left", "bold": true, "italic": true }
```

- `align`: `"left"`, `"center"` or `"right"`. Shapes are centred by default. Ordinary cards follow Obsidian (left).
- `bold`, `italic`: `true` to turn on. Leave them out when off.

### On any node

**`canvasflowLocked`**: `true` stops the card being moved, resized or deleted in Obsidian. Its text can still be edited.

**`canvasflowMermaidId`**: the card's or group's name in Mermaid code, e.g. `"Check"`. It's set when a chart comes from Mermaid, or when the user first edits the canvas from the Mermaid code panel. Valid names use letters, digits and `_`, joined by `-` or `.`. Mermaid keywords (`end`, `graph`, `subgraph`, `style`, `class` and so on) can't be used. Keep the name on the card. Set it on new cards only if you're adding cards to a chart that already uses names and you want readable code.

### On an edge

**`canvasflowLine`**: style and thickness.

```json
"canvasflowLine": { "style": "dotted", "width": 4 }
```

- `style`: `"dashed"` or `"dotted"`. Leave it out for solid.
- `width`: `1` thin, `2` medium (default), `4` thick, `6` extra thick.

**`canvasflowLabelPos`**: where the first label (`label`) sits.

```json
"canvasflowLabelPos": { "at": 0.25, "side": 1 }
```

- `at`: how far along the line the label sits, from `0` (start) to `1` (end). Default `0.5`.
- `side`: leave it out to put the label on the line. Use `1` to put it just to the right of the line's direction of travel, or `-1` to the left.

**`canvasflowLabels`**: more labels on the same line, each with the same position fields as above.

```json
"canvasflowLabels": [ { "text": "retry", "at": 0.8 }, { "text": "max 3", "at": 0.8, "side": -1 } ]
```

Other apps show only `label`. Put the most important text there.

**`canvasflowBend`**: written by the plugin when the user drags an elbow line's bend. Don't write it; keep it when editing.

### For diagram types other than flowcharts

These say what a card or line is in a state diagram, mindmap, ER or class diagram. [mermaid.md](mermaid.md) has the details for each kind.

**`canvasflowDiagram`** (any node): the kind of Mermaid diagram the card or group belongs to: `"flowchart"`, `"state"`, `"mindmap"`, `"er"` or `"class"`. The canvas is written back as the kind most of its cards have.

**`canvasflowState`** (text node, state diagrams): `"start"`, `"end"`, `"choice"`, `"fork"`, `"join"` or `"note"`. Leave it out on ordinary states. Start, end, choice, fork and join cards have no text.

**`canvasflowMindmapRoot`** (text node, mindmaps): `true` on the one card the mindmap grows from.

**`canvasflowIcon`** (text node, mindmaps): the idea's icon, as in Mermaid's `::icon(fa fa-book)`, e.g. `"fa fa-book"`.

**`canvasflowNote`** (text node, class diagrams): `true` on a note, which is joined to its class by a line.

**`canvasflowClassEnds`** (edge, class diagrams): the kind of arrowhead at each end that has an arrow: `{ "from": "triangle", "to": "composition" }`. Each is `"triangle"` (inheritance or realization), `"composition"`, `"aggregation"`, `"arrow"` or `"lollipop"`. Leave it out for plain arrows.

### At the top level

**`canvasflowLinePath`**: how every line on the canvas is drawn: `"curved"` (default), `"straight"` or `"elbow"`. Elbow lines suit flowcharts best.

**`canvasflowMermaidLink`**: `{ "id": "<8 hex chars>", "note": "<vault path of the note>" }`. It ties the canvas to a Mermaid block in that note. The plugin writes it, so don't create one by hand. Keep it when editing.

## Example

A top-down decision flow with elbow lines, a dashed "no" path and a group:

```json
{
  "nodes": [
    { "id": "a1b2c3d4e5f60001", "type": "group", "x": -30, "y": 180, "width": 560, "height": 230, "label": "Review", "color": "5" },
    { "id": "a1b2c3d4e5f60002", "type": "text", "text": "Request received", "x": 0, "y": 0, "width": 240, "height": 90, "canvasflowShape": "terminator" },
    { "id": "a1b2c3d4e5f60003", "type": "text", "text": "Within budget?", "x": 20, "y": 210, "width": 200, "height": 170, "canvasflowShape": "diamond", "color": "3" },
    { "id": "a1b2c3d4e5f60004", "type": "text", "text": "Ask for approval", "x": 290, "y": 235, "width": 210, "height": 120, "canvasflowShape": "rectangle" },
    { "id": "a1b2c3d4e5f60005", "type": "text", "text": "Order", "x": 0, "y": 500, "width": 240, "height": 90, "canvasflowShape": "terminator", "color": "4" }
  ],
  "edges": [
    { "id": "e1b2c3d4e5f60001", "fromNode": "a1b2c3d4e5f60002", "fromSide": "bottom", "toNode": "a1b2c3d4e5f60003", "toSide": "top" },
    { "id": "e1b2c3d4e5f60002", "fromNode": "a1b2c3d4e5f60003", "fromSide": "bottom", "toNode": "a1b2c3d4e5f60005", "toSide": "top", "label": "yes" },
    { "id": "e1b2c3d4e5f60003", "fromNode": "a1b2c3d4e5f60003", "fromSide": "right", "toNode": "a1b2c3d4e5f60004", "toSide": "left", "label": "no", "canvasflowLine": { "style": "dashed" } },
    { "id": "e1b2c3d4e5f60004", "fromNode": "a1b2c3d4e5f60004", "fromSide": "bottom", "toNode": "a1b2c3d4e5f60005", "toSide": "right", "label": "approved" }
  ],
  "canvasflowLinePath": "elbow"
}
```
