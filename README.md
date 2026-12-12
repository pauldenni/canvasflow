# CanvasFlow - Obsidian Plugin

CanvasFlow is an Obsidian plugin for flowcharts on Canvas. Edit Mermaid flowcharts by drawing them on Canvas, and turn any canvas flowchart into Mermaid code. Switch seamlessly between writing Mermaid code and editing directly on the canvas. It builds on what Obsidian already has: your flowcharts are ordinary Canvas files and ordinary Mermaid code blocks in your notes, so they keep working anywhere Obsidian does, with or without the plugin. And it comes with an agent skill, so you can describe a flowchart in plain language and have your AI assistant draw it for you.

- **Make flowcharts with AI:** an agent skill teaches Claude and other AI assistants to build CanvasFlow canvases and Mermaid flowcharts from a plain-language description, and to edit the ones you have without breaking them.
- **Mermaid, both ways:** a live code panel beside the canvas, visual editing of the Mermaid blocks in your notes, and copying or adding diagrams as code. Flowcharts, state diagrams, mindmaps, ER diagrams and class diagrams all work (see [Diagram types](#diagram-types)).
- **Diagramming tools:** 28 shapes, line styles (dashed, dotted, thickness, straight and elbow lines), movable line labels, text formatting and card locking.
- **CanvasFlow Focus:** glide between cards and center the one you click, for walking through a diagram.
- **Built on Obsidian's own features:** no new file format and no separate editor. Canvases stay standard `.canvas` files, and Mermaid stays in standard code blocks that Obsidian draws itself.

## Make flowcharts with AI

Describe the flowchart you want, and let your AI assistant draw it. The [`skill/canvasflow`](skill/canvasflow) folder is an [Agent Skill](https://agentskills.io): instructions that teach an AI assistant how CanvasFlow works, so what it makes looks right in Obsidian the first time.

Ask in plain language, for example:

- "Make a flowchart of our customer onboarding process as a canvas."
- "Add a flowchart of how we handle refunds to Refunds.md."
- "Turn this Mermaid code into a canvas."
- "Add a rollback step to the deploy flowchart."
- "Rearrange Support process.canvas so it reads left to right."

With the skill, the assistant:

- **Picks the right format:** a canvas for diagrams you'll arrange by hand, a Mermaid block for charts that live in a note.
- **Uses CanvasFlow's features:** the right shape for each step (rounded ends for start and finish, diamonds for decisions), elbow lines, dashed and dotted lines, labels and colors, sized and spaced so labels fit and cards don't overlap.
- **Edits safely:** it leaves locked cards where they are, keeps a note's Mermaid block linked to its canvas, and keeps the fields it doesn't need to change.
- **Checks its work:** the skill includes `scripts/check_canvas.py`, which checks a `.canvas` file for mistakes before you open it.

Everything it writes is a standard Canvas file or Mermaid block, so it opens in Obsidian with or without the plugin. It works alongside Obsidian's own [`json-canvas` skill](https://github.com/obsidianmd/obsidian-skills).

### Install the skill

Download `canvasflow-skill.zip` from the [latest release](https://github.com/pauldenni/canvasflow/releases/latest) and unzip it, which gives you a `canvasflow` folder. (Or take the `skill/canvasflow` folder from this repository.) Then:

- **Claude Code:** copy the folder to `~/.claude/skills/canvasflow` to use it everywhere, or to `.claude/skills/canvasflow` in your vault to use it only there. Start Claude Code in your vault folder and ask for a flowchart.
- **Other AI assistants that support Agent Skills:** put the folder wherever they look for skills.

The skill doesn't come with the plugin when you install it from Obsidian; it's a separate download.

To try it out, [`skill/testing`](skill/testing) has a ready-made test vault and a checklist of prompts.

## Mermaid code panel

See the canvas you're working on as Mermaid code, live in both directions, in the right sidebar. A canvas made from a state diagram, mindmap, ER diagram or class diagram is shown as that kind of code; any other canvas as a flowchart.

Click the **Open Mermaid code panel** button (`</>`) at the end of the bar at the bottom of the canvas, or run **Open Mermaid code panel** from the command palette. The panel follows whichever canvas you're working in.

- **Draw on the canvas** and the code updates: add, move, connect, relabel, recolor or delete cards and lines.
- **Edit the code** and the canvas updates a moment after you stop typing. A line under the code says what changed.

Editing the code changes only what you changed:

- Cards keep their place and size. Changing a node's text, shape or color, or a line's label, arrowheads or style, updates that card or line where it is.
- A node that's new in the code is added next to the card it connects to. A new subgraph becomes a group around its cards.
- A node or line you delete from the code is removed from the canvas. Locked cards are never removed. If an edit would remove most of the canvas, the panel asks before applying it.
- Code that can't be read is never applied. The panel says which line is wrong and the canvas stays as it was.
- Undo on the canvas undoes a change made from the code.

Each card goes by a short name in the code (`N1`, `N2`, or the name it had in Mermaid code you added). The first time you change the canvas from the code, the names are saved on the cards (`canvasflowMermaidId`), so the code keeps pointing at the same cards.

Things to know:

- The canvas is what's saved, and the code is written from it. While you type, the text is yours; when you click away it's rewritten in the panel's own layout, so comments and the order of your lines aren't kept.
- Moving a card between subgraphs in the code, or changing the chart's direction (`TD`, `LR`), doesn't move cards that are already on the canvas. Drag them on the canvas instead.
- What the code can't show (card positions and sizes, line bends, extra labels on a line, shapes Mermaid has no match for) is left alone when you edit the code.

## Edit a note's Mermaid diagram as a canvas

Turn a `mermaid` diagram in a note (a flowchart, state diagram, mindmap, ER diagram or class diagram) into a canvas you can draw on, with the note kept up to date.

The quickest way: in live preview, hover over the drawn chart in the note and click the **Edit as a canvas** button that appears at its top right, next to Obsidian's own "edit this block" button. Like that button, it isn't shown in reading view.

You can also click inside the Mermaid code and either run **Edit Mermaid block as a canvas** from the command palette, or right-click and choose it from the menu.

The first time, CanvasFlow makes a canvas file next to the note, named after it and the kind of diagram (`My note flowchart.canvas`, `My note mindmap.canvas`), lays the chart out on it and opens it beside the note. After that the same canvas opens again, with your layout.

The note and the canvas then follow each other, a couple of seconds after either one saves:

- **Change the canvas** (move, add, connect, relabel or delete cards and lines) and the block in the note is rewritten from it.
- **Change the code in the note** and the canvas is updated. Cards keep their place; new nodes are added next to the card they connect to.

Things to know:

- The block gets one extra comment line, `%% CanvasFlow link ...`. Mermaid ignores it, and it's how the block and its canvas find each other, even after you rename or move either file. Delete that line to cut the tie.
- The first time you change the canvas, the block is rewritten in CanvasFlow's own layout, so your comments and the order of your lines aren't kept. Until then your code stays as you wrote it.
- Code that can't be read is never applied to the canvas. Deleting most of the code doesn't empty the canvas either; run the command again if you really mean to replace the chart.
- Only the [diagram types](#diagram-types) CanvasFlow knows can be edited this way.

## Add a Mermaid diagram

Turn Mermaid code into shapes, groups and lines on the canvas that you can then move and edit like any others.

Open the command palette and run **Add Mermaid diagram to canvas**. Paste or type the code in the box (it starts with what's on your clipboard, if that's Mermaid code CanvasFlow can read) and click **Add to canvas**, or press Cmd/Ctrl+Enter. A pasted `mermaid` code block from a note works as it is.

The chart is laid out for you, in the direction the code asks for (`TD`, `LR` and so on), and added in the middle of the view. If that would put it on top of cards you already have, it goes to the right of them. The new cards are selected, so you can drag the whole chart somewhere else straight away.

What carries over from a flowchart (for the other kinds, see [Diagram types](#diagram-types)):

- **Nodes**: as shapes, with their text. Mermaid's shapes map onto the matching CanvasFlow shape; ones with no match become rectangles.
- **Subgraphs**: as groups, including subgraphs inside subgraphs.
- **Lines**: arrowheads, dotted and thick lines, and labels. A line that runs back against the chart's direction loops round the side.
- **Colors and outlines**: from `style`, `classDef`, `class`, `:::` and `linkStyle`. Stroke color (or fill, when there's no stroke) becomes the card or line color.

Sequence diagrams, Gantt charts, pie charts and other chart types can't be added. If the code can't be read, the box stays open and says which line is wrong. `click` actions, icons and Mermaid's circle and cross line ends aren't supported: circle and cross ends become arrows.

## Diagram types

Besides flowcharts, CanvasFlow reads and writes four more kinds of Mermaid diagram. Each comes onto the canvas as cards and lines you can move and edit, and goes back to the same kind of code: in the code panel, when you copy a canvas, and in a note linked to a canvas. Each card remembers the kind of diagram it came from, so you can add cards by hand and they're written as part of it.

- **State diagrams** (`stateDiagram-v2`): states are cards, transitions are arrows with their labels, and composite states are groups. The start and end dots (`[*]`) are small circles, the end dot with a thick ring, a `<<choice>>` is a small diamond, a `<<fork>>` or `<<join>>` is a thin bar, and a note is a brace card joined to its state by a dotted line. Drawing by hand, an empty circle is a start dot (or an end dot when lines only arrive at it) and an empty diamond is a choice. Colors from `classDef` carry over; Mermaid can't color transitions.
- **Mindmaps** (`mindmap`): each idea is a card, laid out with the root in the middle and its branches spread to both sides. Mermaid's shapes (square, rounded, circle, bang, cloud, hexagon) map to rectangle, rounded rectangle, circle, star, cloud and hexagon, and icons (`::icon(...)`) are kept. The root is the card with the most lines, unless it came from code. Mermaid can't color a mindmap, so colors and groups stay on the canvas only.
- **ER diagrams** (`erDiagram`): an entity is a card with its name in bold and one attribute per line (`` `string name PK` ``). A relationship is a line with its name in the middle and, beside the line at each end, how many: `1`, `0..1`, `1..*` or `0..*`. Words like "many" or "one or more" work too. A dashed line is a non-identifying relationship (`..`). Renaming a card renames the entity.
- **Class diagrams** (`classDiagram`): a class is a card with its name in bold and one line per annotation and member (`` `+eat(food) bool` ``). Namespaces are groups. A relationship is a line with an arrowhead where the code has one, dashed for `..`, its label in the middle and cardinalities at the ends. A canvas line can only end in an arrow, so the kind of head (inheritance, composition, aggregation) is saved on the line and written back; a plain arrow you draw is an association. A note is a brace card joined to its class.

Things to know:

- A canvas is written as the kind of diagram most of its cards came from. A canvas you drew yourself is a flowchart.
- An ER or class card's lines are in backticks so Obsidian shows them as written. Keep the name on the first line, in bold.
- Mermaid's state diagrams, mindmaps, ER and class diagrams can't color lines, and only state diagrams can color cards, so those colors are kept on the canvas but not in the code.

## Copy as Mermaid

Turn a canvas into [Mermaid](https://mermaid.js.org) code you can paste into a note, GitHub or mermaid.live. There are two ways to copy:

- **Copy as Mermaid**: the code on its own.
- **Copy as Mermaid code block (for notes)**: the same, wrapped in a `mermaid` code block, ready to paste into a note.

Select the cards you want and click one of the two copy buttons in the action bar above the selection, next to the lock button. Or open the command palette and run **Copy canvas as Mermaid** or **Copy canvas as Mermaid code block (for notes)**.

With cards selected, only those cards and the lines between them are copied. With nothing selected, the commands copy the whole canvas.

What carries over from a flowchart canvas (other kinds are written as their own kind of code: see [Diagram types](#diagram-types)):

- **Cards**: text cards with their text, notes with their file name, links with their address.
- **Shapes**: rectangle, rounded rectangle, circle, diamond, triangle, inverted triangle, parallelogram, trapezoid, hexagon, predefined process, document, documents, both cylinders, stored data, display, paper tape and both brace notes. Shapes Mermaid has no match for (star, cloud, the arrows, octagon, speech bubble) become rectangles.
- **Groups**: as subgraphs, with the cards inside them.
- **Lines**: arrowheads at either end, dashed or dotted lines (Mermaid has one dotted style for both), and thick or extra thick lines. A line's labels are stacked into one label.
- **Colors**: card, group and line colors, and a shape's outline style and thickness.
- **Direction**: top-down, left-to-right and so on, picked from the way most lines run.

Mermaid lays the chart out itself, so positions, sizes, line bends and where labels sit are left out. Triangle, document, sideways cylinder, stored data, display, paper tape and brace shapes need Mermaid 11.3 or later.

## Shapes

Click the **Add shape** button in the bar at the bottom of the canvas, next to the add card, note and media buttons, then pick one of 28 shapes:

rectangle, rounded rectangle, circle, diamond, triangle, inverted triangle, parallelogram, trapezoid, hexagon, octagon, star, cloud, arrow, left arrow, double arrow, chevron, pentagon arrow, predefined process, document, documents, cylinder, horizontal cylinder, stored data, display, paper tape, speech bubble, right brace note and left brace note.

Click a shape to add it in the middle of the view, or drag it to where you want it. Then type its label, just like a standard card. Labels are centered unless you change the alignment, stay inside the shape (also while you type) and the outline redraws to fit when you resize it.

A shape is a text card underneath, so labels, colors, formatting, locking, connections and CanvasFlow focus all work as usual. To change a card's shape, or turn it back into a standard card, select it and use the **Shape** button in its action bar. The shape is saved in the `.canvas` file (`canvasflowShape`); other apps show a plain text card.

The **Outline style** button sets a shape's outline to solid, dashed or dotted, and thin (the default, like a card border), medium, thick or extra thick. Thicker outlines stay inside the card, and corners still match a card's. Saved as `canvasflowShapeLine`.

## Line styles

Select one or more lines and use the **Line style** button in the action bar to choose:

- **Style**: solid, dashed or dotted.
- **Thickness**: thin, medium (Obsidian's default), thick or extra thick. Arrowheads grow with thicker lines.

The button in the bar at the bottom of the canvas switches every line on that canvas between **curved** (Obsidian's default), **straight** and **elbow** (right-angled) lines.

On an elbow line that joins two left or right sides, or two top or bottom sides, drag the middle stretch to move where the line bends. The ends stay where they are on their sides, and the bend snaps to halfway when you get close. Lines that turn only once (out of a side and into a top, say) have no middle stretch to move.

When several elbow lines leave or enter the same side of a card, they're spread out along that side, in the order that keeps them from crossing, and each turns at its own place so no two run on top of each other. Their labels move along their lines if they would otherwise cover each other (unless you've moved a label yourself).

Line styles and bends are saved on each line, and the line shape is saved with the canvas, all in the `.canvas` file. Undo works as usual. Without CanvasFlow, Obsidian shows the lines as plain curves.

## Line labels

- **Add**: double-click a line where you want a label, type the text and click away. Do it again for another label; a line can have as many as you like. A single click only selects the line.
- **Move**: drag a label anywhere along its line. Pull it off the line and it snaps to sit right next to the line, above, below or beside it; it can't be left further away. Drag it back to put it on the line again. Labels keep their place on the line when cards move.
- **Edit**: with the line selected, click a label. To remove a label, delete its text.

Obsidian keeps line labels a readable size however far you zoom out, which can make them look large next to the cards. Turn off **Keep line labels readable when zoomed out** in settings and they shrink and grow like the text on cards, and hide once you zoom out far enough that cards show placeholders.

A line's first label is Obsidian's own, so other apps show it (in the middle of the line). Its position is saved as `canvasflowLabelPos` and further labels as `canvasflowLabels`, on the line in the `.canvas` file. Undo works as usual.

## Card text formatting

Select a text card and use the extra buttons in its action bar:

- **Align**: left, center or right.
- **Bold** and **Italic**: toggle for the whole card.

Formatting applies to text cards only (not notes, images or links) and works whether or not CanvasFlow Focus is on. With several cards selected, it applies to all of the selected text cards. It is saved in the `.canvas` file as a `canvasflowText` field on each card, so it survives reloads, copy/paste and undo. Other apps that open the file ignore the field and show plain text.

You can turn the buttons off in settings under "Card text formatting".

## Locking cards

Select any card (text, note, image, link or group) and click the lock button in its action bar. A locked card:

- can't be moved, resized or deleted, including by arrow keys, Cut or the Delete key
- still lets you edit its text
- has a slightly heavier bottom edge (shapes get a slightly heavier outline), so you can tell at a glance which cards are locked
- turns red instead of the accent color when selected, so a box selection shows which cards won't move

Dragging a selection that includes locked cards moves only the unlocked ones. Click the lock button again to unlock. Undo and redo work as usual. Like formatting, the lock is saved in the `.canvas` file (`canvasflowLocked`).

## CanvasFlow Focus

- Turn CanvasFlow Focus on and off with the ribbon icon or the "Toggle focus" command. It only changes how clicking a card moves the view: shapes, line styles and the other CanvasFlow tools work whether it's on or off.
- Click a card to zoom in and center it, from any zoom level. Set how much of the screen it fills under "Focused card size" in settings.
- Pan and zoom the canvas freely, the same as with CanvasFlow Focus off. Dragging a card doesn't focus it.
- Click another card to glide to it. Press Escape, or use the floating "Back to canvas" button, to leave focus and zoom out to show every card. CanvasFlow Focus stays on. Clicking the blank canvas does nothing. Delete or Backspace deletes the selected card as usual, and you stay where you are.

## Install for local testing

1. Place the `canvasflow` folder here:

   `.obsidian/plugins/canvasflow/`

2. From that folder, run:

   `npm install`

   `npm run build`

3. Restart Obsidian or reload the plugin.

If you keep the code somewhere else, the build can copy the plugin into your vault for you. Create a file called `.vault-plugin-dir` next to `package.json` with one line, the full path to your vault's `.obsidian/plugins/canvasflow` folder. Every `npm run build` (and every rebuild under `npm run dev`) then copies `main.js`, `manifest.json` and `styles.css` there. The file is not committed, so each computer has its own.

## Releasing

1. Set the new version in `manifest.json` and add it to `versions.json` with the minimum Obsidian version (`minAppVersion`).
2. Commit, then tag the commit with the version, with no `v` in front, and push the tag: `git tag 0.6.0 && git push origin 0.6.0`.
3. The release workflow checks that the tag matches both files, builds the plugin, and makes a draft GitHub release with `main.js`, `manifest.json`, `styles.css` and `canvasflow-skill.zip`. Write the release notes on GitHub and publish it.

## Commands

- Toggle focus (CanvasFlow Focus)
- Focus selected Canvas card
- Back to canvas (exit focus)
- Copy canvas as Mermaid
- Copy canvas as Mermaid code block (for notes)
- Add Mermaid diagram to canvas
- Open Mermaid code panel
- Edit Mermaid block as a canvas (in a note, with the cursor in a Mermaid block)

## License

MIT. See [LICENSE](LICENSE).

CanvasFlow lays out diagrams with [dagre](https://github.com/dagrejs/dagre) and [graphlib](https://github.com/dagrejs/graphlib), both MIT licensed, copyright (c) 2012-2014 Chris Pettitt. Their license notice is included at the top of `main.js`.
