#!/usr/bin/env python3
"""Check a .canvas file: JSON Canvas basics plus CanvasFlow's extra fields.

Usage: python3 check_canvas.py FILE.canvas [FILE.canvas ...]

Prints one line per problem and exits 1 if there are any errors.
Warnings (layout hints) don't change the exit code.
"""

import json
import re
import sys

NODE_TYPES = {"text", "file", "link", "group"}
SIDES = {"top", "right", "bottom", "left"}
ENDS = {"none", "arrow"}
PRESET_COLORS = {"1", "2", "3", "4", "5", "6"}
HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
SHAPES = {
    "rectangle", "terminator", "ellipse", "diamond", "triangle", "merge",
    "parallelogram", "trapezoid", "hexagon", "octagon", "star", "cloud",
    "arrow", "arrow-left", "double-arrow", "chevron", "pentagon-arrow",
    "process", "document", "documents", "cylinder", "cylinder-side",
    "stored-data", "display", "paper-tape", "speech", "brace", "brace-left",
}
STROKE_STYLES = {"dashed", "dotted"}
WIDTHS = {1, 2, 4, 6}
LINE_PATHS = {"curved", "straight", "elbow"}
ALIGNS = {"left", "center", "right"}
MERMAID_ID = re.compile(r"^[\w]+(?:[-.][\w]+)*$", re.UNICODE)
DIAGRAMS = {"flowchart", "state", "mindmap", "er", "class"}
STATE_ROLES = {"start", "end", "choice", "fork", "join", "note"}
CLASS_HEADS = {"triangle", "composition", "aggregation", "arrow", "lollipop"}
MERMAID_RESERVED = {
    "end", "subgraph", "graph", "flowchart", "style", "class", "classdef",
    "linkstyle", "click", "direction", "default", "call", "href",
}


def check(path):
    errors, warnings = [], []
    err = errors.append
    warn = warnings.append

    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError) as e:
        hint = ""
        if "control character" in str(e):
            hint = " (a raw line break inside a string? write it as \\n)"
        return [f"can't read as JSON: {e}{hint}"], []
    if not isinstance(data, dict):
        return ["top level must be an object"], []

    nodes = data.get("nodes", [])
    edges = data.get("edges", [])
    if not isinstance(nodes, list):
        err("'nodes' must be a list")
        nodes = []
    if not isinstance(edges, list):
        err("'edges' must be a list")
        edges = []

    path_value = data.get("canvasflowLinePath")
    if path_value is not None and path_value not in LINE_PATHS:
        err(f"canvasflowLinePath must be one of {sorted(LINE_PATHS)}, not {path_value!r}")
    link = data.get("canvasflowMermaidLink")
    if link is not None:
        if not (isinstance(link, dict) and isinstance(link.get("id"), str)
                and re.fullmatch(r"[0-9a-f]{8}", link["id"]) and isinstance(link.get("note"), str)):
            err('canvasflowMermaidLink must be {"id": "<8 hex chars>", "note": "<note path>"}')

    ids = set()
    by_id = {}
    mermaid_ids = {}
    roots = []

    def check_color(where, value):
        if value is not None and not (value in PRESET_COLORS or (isinstance(value, str) and HEX_COLOR.match(value))):
            err(f'{where}: color must be "1"-"6" or "#rrggbb", not {value!r}')

    def check_stroke(where, key, value):
        if not isinstance(value, dict):
            err(f"{where}: {key} must be an object")
            return
        extra = set(value) - {"style", "width"}
        if extra:
            err(f"{where}: {key} has unknown keys {sorted(extra)}")
        if "style" in value and value["style"] not in STROKE_STYLES:
            err(f'{where}: {key}.style must be "dashed" or "dotted" (leave it out for solid), not {value["style"]!r}')
        if "width" in value and value["width"] not in WIDTHS:
            err(f"{where}: {key}.width must be one of 1, 2, 4, 6, not {value['width']!r}")

    def check_label_pos(where, value, need_text=False):
        if not isinstance(value, dict):
            err(f"{where} must be an object")
            return
        at = value.get("at")
        if not isinstance(at, (int, float)) or isinstance(at, bool) or not 0 <= at <= 1:
            err(f"{where}.at must be a number from 0 to 1")
        if "side" in value and value["side"] not in (1, -1):
            err(f"{where}.side must be 1 or -1 (leave it out for on the line)")
        if need_text and not isinstance(value.get("text"), str):
            err(f"{where}.text must be a string")

    for i, node in enumerate(nodes):
        if not isinstance(node, dict):
            err(f"nodes[{i}] must be an object")
            continue
        nid = node.get("id")
        where = f"node {nid!r}" if nid else f"nodes[{i}]"
        if not isinstance(nid, str) or not nid:
            err(f"{where}: missing id")
        elif nid in ids:
            err(f"{where}: duplicate id")
        else:
            ids.add(nid)
            by_id[nid] = node
        ntype = node.get("type")
        if ntype not in NODE_TYPES:
            err(f"{where}: type must be one of {sorted(NODE_TYPES)}, not {ntype!r}")
        for key in ("x", "y", "width", "height"):
            v = node.get(key)
            if not isinstance(v, int) or isinstance(v, bool):
                err(f"{where}: {key} must be a whole number")
        for key in ("width", "height"):
            v = node.get(key)
            if isinstance(v, int) and v <= 0:
                err(f"{where}: {key} must be positive")
        if ntype == "text" and not isinstance(node.get("text"), str):
            err(f"{where}: text node needs a 'text' string")
        if ntype == "file" and not isinstance(node.get("file"), str):
            err(f"{where}: file node needs a 'file' path")
        if ntype == "link" and not isinstance(node.get("url"), str):
            err(f"{where}: link node needs a 'url'")
        check_color(where, node.get("color"))

        shape = node.get("canvasflowShape")
        if shape is not None:
            if ntype != "text":
                err(f"{where}: canvasflowShape only works on text nodes")
            elif shape not in SHAPES:
                err(f"{where}: unknown shape {shape!r}")
        if "canvasflowShapeLine" in node:
            if shape is None:
                warn(f"{where}: canvasflowShapeLine has no effect without canvasflowShape")
            check_stroke(where, "canvasflowShapeLine", node["canvasflowShapeLine"])
        if "canvasflowText" in node:
            t = node["canvasflowText"]
            if ntype != "text":
                err(f"{where}: canvasflowText only works on text nodes")
            if not isinstance(t, dict):
                err(f"{where}: canvasflowText must be an object")
            else:
                extra = set(t) - {"align", "bold", "italic"}
                if extra:
                    err(f"{where}: canvasflowText has unknown keys {sorted(extra)}")
                if "align" in t and t["align"] not in ALIGNS:
                    err(f"{where}: canvasflowText.align must be left, center or right")
                for k in ("bold", "italic"):
                    if k in t and not isinstance(t[k], bool):
                        err(f"{where}: canvasflowText.{k} must be true or false")
        if "canvasflowLocked" in node and node["canvasflowLocked"] is not True:
            err(f"{where}: canvasflowLocked must be true (leave it out to unlock)")
        mid = node.get("canvasflowMermaidId")
        if mid is not None:
            if not isinstance(mid, str) or not MERMAID_ID.match(mid) or mid.lower() in MERMAID_RESERVED:
                err(f"{where}: canvasflowMermaidId {mid!r} isn't a valid Mermaid id")
            elif mid in mermaid_ids:
                warn(f"{where}: canvasflowMermaidId {mid!r} is also on node {mermaid_ids[mid]!r}; only one keeps it")
            else:
                mermaid_ids[mid] = nid
        diagram = node.get("canvasflowDiagram")
        if diagram is not None and diagram not in DIAGRAMS:
            err(f"{where}: canvasflowDiagram must be one of {sorted(DIAGRAMS)}, not {diagram!r}")
        role = node.get("canvasflowState")
        if role is not None:
            if role not in STATE_ROLES:
                err(f"{where}: canvasflowState must be one of {sorted(STATE_ROLES)}, not {role!r}")
            elif role in ("start", "end", "choice", "fork", "join") and str(node.get("text", "")).strip():
                warn(f"{where}: a {role} card in a state diagram has no text; its text is dropped from the Mermaid code")
        if "canvasflowMindmapRoot" in node:
            if node["canvasflowMindmapRoot"] is not True:
                err(f"{where}: canvasflowMindmapRoot must be true (leave it out on other cards)")
            elif roots:
                err(f"{where}: canvasflowMindmapRoot is also on node {roots[0]!r}; a mindmap has one root")
            else:
                roots.append(nid)
        if "canvasflowIcon" in node and not isinstance(node["canvasflowIcon"], str):
            err(f"{where}: canvasflowIcon must be a string such as \"fa fa-book\"")
        if "canvasflowNote" in node and node["canvasflowNote"] is not True:
            err(f"{where}: canvasflowNote must be true (leave it out on other cards)")

    edge_ids = set()
    for i, edge in enumerate(edges):
        if not isinstance(edge, dict):
            err(f"edges[{i}] must be an object")
            continue
        eid = edge.get("id")
        where = f"edge {eid!r}" if eid else f"edges[{i}]"
        if not isinstance(eid, str) or not eid:
            err(f"{where}: missing id")
        elif eid in edge_ids or eid in ids:
            err(f"{where}: duplicate id")
        else:
            edge_ids.add(eid)
        for key in ("fromNode", "toNode"):
            if edge.get(key) not in by_id:
                err(f"{where}: {key} {edge.get(key)!r} isn't a node in this file")
        for key in ("fromSide", "toSide"):
            if key in edge and edge[key] not in SIDES:
                err(f"{where}: {key} must be top, right, bottom or left")
            elif key not in edge:
                warn(f"{where}: no {key}; set it so the line leaves/enters the card the way the chart flows")
        for key in ("fromEnd", "toEnd"):
            if key in edge and edge[key] not in ENDS:
                err(f'{where}: {key} must be "none" or "arrow"')
        check_color(where, edge.get("color"))
        if "label" in edge and not isinstance(edge["label"], str):
            err(f"{where}: label must be a string")
        if "canvasflowLine" in edge:
            check_stroke(where, "canvasflowLine", edge["canvasflowLine"])
        if "canvasflowClassEnds" in edge:
            heads = edge["canvasflowClassEnds"]
            if not isinstance(heads, dict) or set(heads) - {"from", "to"}:
                err(f'{where}: canvasflowClassEnds must be {{"from": ..., "to": ...}}')
            else:
                for end, head in heads.items():
                    if head not in CLASS_HEADS:
                        err(f"{where}: canvasflowClassEnds.{end} must be one of {sorted(CLASS_HEADS)}")
                    elif (edge.get("fromEnd") if end == "from" else edge.get("toEnd", "arrow")) != "arrow":
                        warn(f"{where}: canvasflowClassEnds.{end} is ignored, since that end of the line has no arrow")
        if "canvasflowLabelPos" in edge:
            check_label_pos(f"{where}: canvasflowLabelPos", edge["canvasflowLabelPos"])
        if "canvasflowLabels" in edge:
            labels = edge["canvasflowLabels"]
            if not isinstance(labels, list):
                err(f"{where}: canvasflowLabels must be a list")
            else:
                for j, label in enumerate(labels):
                    check_label_pos(f"{where}: canvasflowLabels[{j}]", label, need_text=True)

    # A double-escaped line break ("\\n" in the file) shows up as the characters \ and n.
    def check_newlines(where, value):
        if isinstance(value, str) and "\\n" in value:
            warn(f"{where} contains a literal \\n, which Obsidian shows as the characters \\ and n; "
                 "if you meant a line break, write it as a single JSON escape")

    for n in by_id.values():
        check_newlines(f"node {n['id']!r}: text", n.get("text"))
        check_newlines(f"node {n['id']!r}: label", n.get("label"))
    for e in edges:
        if not isinstance(e, dict):
            continue
        check_newlines(f"edge {e.get('id')!r}: label", e.get("label"))
        extra = e.get("canvasflowLabels")
        if isinstance(extra, list):
            for j, label in enumerate(extra):
                if isinstance(label, dict):
                    check_newlines(f"edge {e.get('id')!r}: canvasflowLabels[{j}].text", label.get("text"))

    # Layout hints: overlapping cards, and groups listed after cards they hold.
    def box(n):
        return n.get("x"), n.get("y"), n.get("width"), n.get("height")

    def numeric(n):
        return all(isinstance(v, int) and not isinstance(v, bool) for v in box(n))

    cards = [n for n in by_id.values() if n.get("type") != "group" and numeric(n)]
    for a_i, a in enumerate(cards):
        ax, ay, aw, ah = box(a)
        for b in cards[a_i + 1:]:
            bx, by, bw, bh = box(b)
            if ax < bx + bw and bx < ax + aw and ay < by + bh and by < ay + ah:
                warn(f"cards {a['id']!r} and {b['id']!r} overlap")
    order = {n.get("id"): i for i, n in enumerate(nodes) if isinstance(n, dict)}
    for g in by_id.values():
        if g.get("type") != "group" or not numeric(g):
            continue
        gx, gy, gw, gh = box(g)
        for n in cards:
            nx, ny, nw, nh = box(n)
            inside = nx >= gx and ny >= gy and nx + nw <= gx + gw and ny + nh <= gy + gh
            if inside and order[n["id"]] < order[g["id"]]:
                warn(f"group {g['id']!r} is listed after card {n['id']!r} inside it, so it's drawn on top; list groups first")

    return errors, warnings


def main(argv):
    if len(argv) < 2:
        print(__doc__.strip())
        return 2
    failed = False
    for path in argv[1:]:
        errors, warnings = check(path)
        for e in errors:
            print(f"{path}: error: {e}")
        for w in warnings:
            print(f"{path}: warning: {w}")
        if not errors and not warnings:
            print(f"{path}: OK")
        failed = failed or bool(errors)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
