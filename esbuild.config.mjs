import esbuild from "esbuild";
import process from "process";
import { builtinModules } from "node:module";
import fs from "fs";
import path from "path";

const prod = process.argv[2] === "production";

/**
 * After each build, copy the plugin into your vault so Obsidian loads the new
 * version. Put the vault's plugin folder in a file called .vault-plugin-dir
 * (one line, not committed), for example:
 *   /Users/you/MyVault/.obsidian/plugins/canvasflow
 * Without that file, nothing is copied.
 */
const copyToVault = {
  name: "copy-to-vault",
  setup(build) {
    build.onEnd(result => {
      if (result.errors.length) return;
      let dir = "";
      try { dir = fs.readFileSync(".vault-plugin-dir", "utf8").trim(); } catch { return; }
      if (!dir) return;
      if (!fs.existsSync(dir)) {
        console.warn(`Not copied: ${dir} doesn't exist (from .vault-plugin-dir)`);
        return;
      }
      for (const file of ["main.js", "manifest.json", "styles.css"]) {
        fs.copyFileSync(file, path.join(dir, file));
      }
      console.log(`Copied to ${dir}`);
    });
  },
};

const context = await esbuild.context({
  // CanvasFlow bundles dagre and graphlib, whose MIT license asks that its notice travel with them.
  banner: { js: `/* CanvasFlow, MIT licensed: https://github.com/pauldenni/canvasflow */
/*! Includes @dagrejs/dagre and @dagrejs/graphlib (https://github.com/dagrejs), MIT licensed:

Copyright (c) 2012-2014 Chris Pettitt

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/` },
  entryPoints: ["main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtinModules
  ],
  format: "cjs",
  target: "es2018",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  outfile: "main.js",
  minify: prod,
  plugins: [copyToVault],
});

if (prod) {
  await context.rebuild();
  process.exit(0);
} else {
  await context.watch();
}