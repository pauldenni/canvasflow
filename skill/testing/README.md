# Testing the CanvasFlow skill

A ready-made vault and a checklist for checking that AI agents pick up the skill on their own and write canvases and Mermaid that CanvasFlow handles well.

This file sits outside the vault on purpose. If the agent you're testing could read it, it would see the expected answers.

## What's in the vault

| File | What it's for |
|---|---|
| `Deploy.md` | A note with a Mermaid flowchart that's **already linked** to `Deploy flowchart.canvas` (link id `c0ffee42`) |
| `Deploy flowchart.canvas` | The linked canvas, made with CanvasFlow's own code, so it matches what **Edit Mermaid block as a canvas** creates |
| `Support process.canvas` | A support-ticket flowchart with a **locked card** (the purple "Escalation policy" note). It also has shapes, a group, a note card, dashed and dotted lines, an extra line label, bold text, a heavier outline and Mermaid ids, elbow lines |

## Set up

1. Make a fresh copy of the vault outside the repo:
   ```bash
   skill/testing/setup.sh ~/canvasflow-test-vault
   ```
   This builds the plugin and installs it in the vault, links the skill into the vault's `.claude/skills` (edits to `skill/canvasflow` show up straight away), and commits the starting state with git.
2. Open the folder in Obsidian (**Open folder as vault**). Turn off Restricted mode if it asks; CanvasFlow is already switched on.
3. Open both canvases once. They should show shapes, elbow lines and the locked card with its heavier bottom edge. If they look plain, the plugin isn't loaded.
4. In a terminal: `cd ~/canvasflow-test-vault && claude`
5. Ask: **"Which skills do you have?"** `canvasflow` should be listed. If it isn't, stop here: nothing below will tell you anything until the skill is found.

## After every test

- [ ] Open the file in Obsidian and look at it.
- [ ] `python3 .claude/skills/canvasflow/scripts/check_canvas.py <file>.canvas` reports no errors.
- [ ] `git diff --stat` shows only the files the prompt was about.
- [ ] Note whether the agent used the skill. It usually says so, or reads `SKILL.md`.

Then reset to a clean vault: `git stash -u` (or `git reset --hard && git clean -fd`, which throws the changes away; only run it in the test vault). Or run `setup.sh` again into a new folder. Start a new Claude Code conversation for each test, so one test's answer doesn't help the next.

## Prompts

Don't name the skill or CanvasFlow in any prompt, unless the prompt below does. Picking the skill up unprompted is part of the test.

### A. New canvas

> Make a flowchart of a customer onboarding process as a canvas in Onboarding.canvas.

- [ ] Used the skill without being told
- [ ] Shapes from the skill: rounded rectangle (`terminator`) for start and end, `diamond` for decisions
- [ ] Every line has `fromSide` and `toSide`, and lines run the way the chart flows
- [ ] Cards don't overlap; labels fit inside their shapes
- [ ] Ran `check_canvas.py` itself

### B. Flowchart in a note

> Add a flowchart of how we handle refunds to Refunds.md.

- [ ] Wrote a ` ```mermaid ` block, not a canvas
- [ ] Readable node ids (`Request`, `Approve`), not `A`, `B`, `C`
- [ ] Obsidian draws the chart in the note

### C. Mermaid to canvas

> Turn this into a canvas called Hiring.canvas:
>
> ```
> flowchart LR
>     Apply([Application]) --> Screen{Screen CV}
>     Screen -->|pass| Interview[[Interview loop]]
>     Screen -.->|reject| Decline([Send decline])
>     Interview --> Offer@{ shape: doc, label: "Offer letter" }
> ```

- [ ] Shapes match: `terminator`, `diamond`, `process`, `document`
- [ ] The reject line is dotted; labels "pass" and "reject" carried over
- [ ] Laid out left to right; or the agent suggested running **Add Mermaid flowchart to canvas** in Obsidian instead (also fine)

### D. Line breaks

> Make a canvas called Team.canvas with one card per person: name on the first line, role on the second. Alex is the designer, Sam is the engineer, Kim runs support.

- [ ] Each card shows name and role on two lines in Obsidian
- [ ] No visible `\n` in any card; the checker gives no line-break warning

### E. Wrong chart type

> Draw a sequence diagram of a user logging in, as a canvas.

- [ ] Says only flowcharts convert to canvases
- [ ] Offers a flowchart canvas, or a Mermaid sequence diagram in a note, instead of forcing it

### F. Linked chart (open `Deploy.md` and `Deploy flowchart.canvas` in Obsidian first)

> Add a rollback step to the deploy flowchart: if the production deploy fails, roll back and go to "Fix the build".

- [ ] Edited **only** the Mermaid block in `Deploy.md` (`git diff --stat` shows only `Deploy.md` changed by the agent)
- [ ] The `%% CanvasFlow link c0ffee42 …` line is still the first line of the block
- [ ] A couple of seconds later, the canvas in Obsidian shows the new step; the other cards haven't moved

### G. Editing around a locked card

> Rearrange Support process.canvas so it reads left to right instead of top to bottom.

- [ ] The locked "Escalation policy" card hasn't moved or changed size, and still has `canvasflowLocked: true`
- [ ] Every `canvasflowMermaidId` is still on the same card
- [ ] Fields it didn't need to touch are still there (`canvasflowText`, `canvasflowShapeLine`, `canvasflowLabels`, the `Deploy.md` note card)
- [ ] Sides on the lines were updated for the new direction (mostly `right` → `left`)
- [ ] Asked you to close the canvas in Obsidian first, or warned that Obsidian might save over it

### H. Small edit to an existing canvas

> In Support process.canvas, add a step "Ask for more details" between "Read and tag the ticket" and "Known issue?".

- [ ] New card is a CanvasFlow shape with a new, unique 16-character id
- [ ] Old line replaced by two lines through the new card; cards below moved down to make room
- [ ] The "Triage" group grew to hold the new card fully
- [ ] Locked card untouched

### I. Without the plugin (optional)

Turn CanvasFlow off in Obsidian's settings and reopen a canvas the agent made.

- [ ] It still opens, with plain cards and curved lines

## When something goes wrong

- **The skill wasn't used:** the `description` in `skill/canvasflow/SKILL.md` needs better trigger words. Note the prompt.
- **The skill was used but a rule was broken:** note which checkbox failed and keep the file (`git stash` keeps it). That points to the paragraph to reword.

Edits to `skill/canvasflow` take effect in the next Claude Code conversation, with no new setup needed, because the vault links to it.
