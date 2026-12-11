# Mermaid reference

CanvasFlow reads and writes five kinds of Mermaid diagram: **flowcharts** (`flowchart` or `graph`, with direction `TD`/`TB`, `BT`, `LR` or `RL`), **state diagrams**, **mindmaps**, **ER diagrams** and **class diagrams**. It rejects other chart types (sequence, Gantt, pie and so on).

Most of this page is about flowcharts. The other four kinds have their own sections at the end: [State diagrams](#state-diagrams), [Mindmaps](#mindmaps), [ER diagrams](#er-diagrams) and [Class diagrams](#class-diagrams).

Every card and group made from Mermaid code gets `"canvasflowDiagram"`: `"flowchart"`, `"state"`, `"mindmap"`, `"er"` or `"class"`. A canvas is written back as the kind most of its marked cards have; a canvas with no marked cards is a flowchart. When you write a `.canvas` file by hand for one of the other kinds, set `canvasflowDiagram` on every card.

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


## State diagrams

Write `stateDiagram-v2`. On a canvas:

| Mermaid | Canvas |
|---|---|
| `Idle`, `Idle : Waiting for input`, `state "Waiting for input" as Idle` | a plain text card (no `canvasflowShape`) with the description as its text, or the name when there's none |
| `[*] --> Idle` / `Idle --> [*]` | a 40 × 40 `ellipse` card with no text and `"canvasflowState": "start"` / `"end"`. An end dot also has `"canvasflowShapeLine": { "width": 4 }`, a thick ring, so it looks different from a start dot. Each composite state has its own start and end dots |
| `state Check <<choice>>` | a 70 × 70 `diamond` card with no text and `"canvasflowState": "choice"` |
| `state Split <<fork>>`, `<<join>>` | a 160 × 20 `rectangle` card (20 × 160 for `LR`) with no text and `"canvasflowState": "fork"` / `"join"` |
| `state Busy { ... }` | a group, labelled with the state's name or description, holding its states |
| `A --> B : label` | a line with an arrow and the label |
| `note right of A : text`, or `note left of A` ... `end note` | a `brace` card (right of: its brace is on its left, facing the state) or `brace-left` card (left of) with `"canvasflowState": "note"`, 80 units beside the state, joined to it by a dotted line with no arrows |
| `classDef`, `class`, `:::`, `style` | card colours, as in flowcharts |

Drawn by hand, an `ellipse` card with no text is read as a start dot (an end dot if lines only arrive at it) and a `diamond` with no text as a choice. Concurrent regions (`--`) are read but not kept apart. Transitions can't be coloured.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Review : submit
    state Review {
        [*] --> Reading
        Reading --> Decided
        Decided --> [*]
    }
    Review --> Published : approve
    Review --> Draft : request changes
    Published --> [*]
    note right of Draft : Anyone can edit
```

## Mindmaps

Write `mindmap`, then one idea per line, indented under its parent. There's exactly one root. On a canvas each idea is a card and each branch a line with no arrows (`"toEnd": "none"`). The root sits in the middle with `"canvasflowMindmapRoot": true`, the first half of its branches to the right and the rest to the left.

| Mermaid | CanvasFlow shape |
|---|---|
| `Text` (no brackets) | plain card (no `canvasflowShape`) |
| `id[Text]` | `rectangle` |
| `id(Text)` | `terminator` |
| `id((Text))` | `ellipse` |
| `id))Text((` | `star` |
| `id)Text(` | `cloud` |
| `id{{Text}}` | `hexagon` |
| `::icon(fa fa-book)` on the line after an idea | `"canvasflowIcon": "fa fa-book"` on its card |

An idea written as bare text is named after its text (`Blog post` → `Blog_post`). Going back to Mermaid, a canvas card is written as bare text when that gives the same name, and as `Name["Text"]` otherwise; other shapes become rectangles. A card not joined to the root is written as one of the root's branches. Mermaid can't colour a mindmap, and a mindmap has no groups, so colours and groups stay on the canvas only.

```mermaid
mindmap
  root((Launch))
    Marketing
      Blog post
      Newsletter
    Engineering
      Ship_v2[Ship v2]
    Support
      Docs))Update docs((
```

## ER diagrams

Write `erDiagram`. An entity is a plain card: its name in bold on the first line, then one attribute per line in backticks.

```
**CUSTOMER**
`string name PK "Full name"`
`string email UK`
```

An attribute is `type name`, then optional keys (`PK`, `FK`, `UK`, comma-separated) and an optional quoted comment. The card's title is the entity's name, so renaming the card renames the entity. Names use letters, digits, `_` and `-`.

A relationship is a line with no arrows. Its `label` is the relationship's name and its two end labels (in `canvasflowLabels`, at `"at": 0.15` and `"at": 0.85`, each with `"side": 1` so they sit beside the line rather than on it) say how many:

| End label | Left of the line | Right of the line |
|---|---|---|
| `1` | `\|\|` | `\|\|` |
| `0..1` | `\|o` | `o\|` |
| `1..*` | `}\|` | `\|{` |
| `0..*` | `}o` | `o{` |

So `CUSTOMER ||--o{ ORDER : places` is a line from CUSTOMER to ORDER labelled `places`, with `1` at the CUSTOMER end and `0..*` at the ORDER end. A non-identifying relationship (`..` instead of `--`) is a dashed line. Words work as end labels too ("many", "one or more", "optional"), and a missing end label means `1`. ER diagrams have no groups or colours in CanvasFlow; they stay on the canvas only.

```mermaid
erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    CUSTOMER {
        string name PK
        string email UK
    }
    ORDER {
        int id PK
        string customer FK
    }
```

## Class diagrams

Write `classDiagram`. A class is a plain card: its name in bold (with any generic, `**List~T~**`), then one line per annotation and member, in backticks.

```
**Animal**
`<<interface>>`
`+String name`
`+eat(food) bool`
```

A namespace is a group. A relationship is a line:

| Mermaid | Canvas line |
|---|---|
| `A <\|-- B` (inheritance), `A *-- B` (composition), `A o-- B` (aggregation), `A <-- B`, `A ()-- B` (lollipop) | arrow at A's end (`"fromEnd": "arrow"`, `"toEnd": "none"`), and for anything but a plain arrow `"canvasflowClassEnds": { "from": "triangle" }` (or `composition`, `aggregation`, `lollipop`) |
| `A --\|> B`, `A --* B`, `A --o B`, `A --> B`, `A --() B` | the same at B's end (`"to"`) |
| `A -- B` | no arrows |
| `..` instead of `--` (dependency, realization) | a dashed line |
| `A "1" --> "*" B` | end labels `1` and `*` in `canvasflowLabels`, at `"at": 0.15` and `"at": 0.85`, each with `"side": 1` |
| `A --> B : label` | the line's `label` |
| `note for A "text"` | a `brace` card (brace on its left) with `"canvasflowNote": true`, to the right of A, joined to it by a dotted line with no arrows |

A canvas line can only end in an arrow, so the kind of head is kept in `canvasflowClassEnds` and written back; an arrow without it is a plain association arrow. Class diagrams can't be coloured in CanvasFlow, so colours stay on the canvas only.

```mermaid
classDiagram
    class Animal {
        <<interface>>
        +String name
        +eat(food) bool
    }
    class Duck {
        +swim()
    }
    Animal <|-- Duck
    Duck "1" *-- "2" Wing : has
    note for Duck "Can fly and swim"
```
