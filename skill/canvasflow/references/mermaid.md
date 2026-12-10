# Mermaid reference

CanvasFlow reads and writes Mermaid **flowcharts** (`flowchart` or `graph`, with direction `TD`/`TB`, `BT`, `LR` or `RL`). It rejects other chart types.

## Shapes: Mermaid → canvas

When Mermaid is turned into a canvas, each node becomes a text card with the matching `canvasflowShape`. Shapes with no match become rectangles.

| Mermaid | CanvasFlow shape |
|---|---|
| `A[Text]`, `A(Text)`, `@{ shape: rect }`, `round`, `event` | `rectangle` |
| `A([Text])`, `stadium`, `terminal`, `pill` | `terminator` |
| `A((Text))`, `A(((Text)))`, `circle`, `dbl-circ` | `ellipse` |
| `A{Text}`, `diamond`, `decision`, `question` | `diamond` |
| `A{{Text}}`, `hex`, `prepare` | `hexagon` |
| `A[/Text/]`, `A[\Text\]`, `lean-r`, `lean-l`, `in-out`, `out-in` | `parallelogram` |
| `A[/Text\]`, `A[\Text/]`, `trap-b`, `trap-t`, `manual`, `priority` | `trapezoid` |
| `A[[Text]]`, `subproc`, `fr-rect` | `process` |
| `A[(Text)]`, `cyl`, `database`, `db` | `cylinder` |
| `h-cyl`, `das` | `cylinder-side` |
| `tri`, `extract` | `triangle` |
| `flip-tri`, `manual-file` | `merge` |
| `doc` | `document` |
| `docs`, `st-doc` | `documents` |
| `bow-rect` | `stored-data` |
| `curv-trap` | `display` |
| `flag` | `paper-tape` |
| `brace-r`, `comment-right` | `brace` |
| `brace`, `brace-l`, `comment` | `brace-left` |
| `A>Text]` | `pentagon-arrow` |

Named shapes use Mermaid 11.3+ syntax: `Store@{ shape: docs, label: "Monthly reports" }`.

## Shapes: canvas → Mermaid

This is how CanvasFlow writes shapes when it turns a canvas into Mermaid. Follow it if you write the conversion yourself.

| CanvasFlow shape | Mermaid |
|---|---|
| `rectangle`, ordinary cards, notes and links | `Id["Text"]` |
| `terminator` | `Id(["Text"])` |
| `ellipse` | `Id(("Text"))` |
| `diamond` | `Id{"Text"}` |
| `parallelogram` | `Id[/"Text"/]` |
| `trapezoid` | `Id[/"Text"\]` |
| `hexagon` | `Id{{"Text"}}` |
| `process` | `Id[["Text"]]` |
| `cylinder` | `Id[("Text")]` |
| `triangle` | `Id@{ shape: tri, label: "Text" }` |
| `merge` | `@{ shape: flip-tri }` |
| `document` | `@{ shape: doc }` |
| `documents` | `@{ shape: docs }` |
| `cylinder-side` | `@{ shape: h-cyl }` |
| `stored-data` | `@{ shape: bow-rect }` |
| `display` | `@{ shape: curv-trap }` |
| `paper-tape` | `@{ shape: flag }` |
| `brace` | `@{ shape: brace-r }` |
| `brace-left` | `@{ shape: brace }` |
| `octagon`, `star`, `cloud`, `arrow`, `arrow-left`, `double-arrow`, `chevron`, `pentagon-arrow`, `speech` | `Id["Text"]` (no Mermaid match) |

Groups become `subgraph Id["Label"] … end`, holding the cards that sit fully inside them. A note card is written as its file name, and a link card as its address. Card ids come from `canvasflowMermaidId`; cards without one are named `N1`, `N2`… and groups `G1`, `G2`…, in reading order (top to bottom, then left to right).

## Lines

| Mermaid | Canvas edge |
|---|---|
| `A --> B` | arrow at the end (default) |
| `A --- B` | `"toEnd": "none"` |
| `A <--> B` | `"fromEnd": "arrow"` |
| `A -.-> B`, `A -.- B` | `"canvasflowLine": { "style": "dotted" }` |
| `A ==> B`, `A === B` | `"canvasflowLine": { "width": 4 }` |
| `A -->|label| B`, `A -- label --> B` | `"label": "label"` |
| `A --o B`, `A --x B` | treated as `-->` (circle and cross ends aren't supported) |

Going the other way, dashed and dotted canvas lines both become `-.->`, since Mermaid has only one dotted style. Lines `4` or thicker become `==>`. A line with several labels gets them stacked in one label, one per line.

## Colours and outlines

- From `style`, `classDef` (including `classDef default`), `class`, `:::` and `linkStyle` (including `linkStyle default`).
- A node's `stroke` colour becomes the card's `color`, or its `fill` when there's no stroke. Only hex colours (`#e33`, `#ee3333`) are read, not names like `red`. Obsidian's six preset colours (`#fb464c`, `#e9973f`, `#e0de71`, `#44cf6e`, `#53dfdd`, `#a882ff`) become presets `"1"` to `"6"`.
- `stroke-width` snaps to 1, 2, 4 or 6. `stroke-dasharray` makes the outline or line dashed or dotted.
- Going the other way, a card colour is written as `stroke:<colour>,fill:<colour>22` (the same colour, faint).

## Not carried over

- To the canvas: `click`, icons and images in labels, `direction` inside a subgraph, and other chart types.
- To Mermaid: positions, sizes, line bends, where labels sit, locks, text formatting, and shapes Mermaid has no match for. Mermaid lays the chart out itself.

## Example

```mermaid
flowchart TD
    Start([Request received])
    subgraph Review["Review"]
        Budget{Within budget?}
        Approve[Ask for approval]
    end
    Order([Order])
    Start --> Budget
    Budget -->|yes| Order
    Budget -.->|no| Approve
    Approve -->|approved| Order
    style Budget stroke:#e0de71,fill:#e0de7122
    style Order stroke:#44cf6e,fill:#44cf6e22
```
