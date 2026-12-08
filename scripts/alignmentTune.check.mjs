// Assertions for the alignment tune (../Assets/Editor.js/js/plugins/alignmentTune/index.js): what it saves.
//
// Standalone node script, like factory.check.mjs (no JS test runner here). Run it from the repo root:
//
//   node Etch.OrchardCore.Blocks/scripts/alignmentTune.check.mjs
//
// The tune's stylesheet import is swapped for an empty module; render() gets a minimal fake DOM.

import assert from "node:assert/strict";
import { register } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const tuneUrl = pathToFileURL(resolve(scriptsDir, "..", "Assets", "Editor.js", "js", "plugins", "alignmentTune", "index.js")).href;

// Real files are loaded as ESM here (as factory.check.mjs does), so Node doesn't warn MODULE_TYPELESS_PACKAGE_JSON.
const hooks = String.raw`
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (/\.s?css$/.test(specifier)) {
    return { url: "stub:css", shortCircuit: true };
  }
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url === "stub:css") {
    return { format: "module", source: "export default {};", shortCircuit: true };
  }
  if (url.startsWith("file:") && url.endsWith(".js")) {
    return { format: "module", source: await readFile(fileURLToPath(url), "utf8"), shortCircuit: true };
  }
  return next(url, context);
}
`;

register("data:text/javascript," + encodeURIComponent(hooks));

class FakeElement {
  constructor() {
    this.children = [];
    this.style = {};
    this.listeners = {};
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    };
  }
  appendChild(child) {
    this.children.push(child);
  }
  addEventListener(type, fn) {
    this.listeners[type] = fn;
  }
  querySelectorAll() {
    return this.children;
  }
  click() {
    this.listeners.click();
  }
}

globalThis.document = { createElement: () => new FakeElement() };

const { default: AlignmentTune } = await import(tuneUrl);
const BUTTONS = ["left", "center", "right", "justify"];
let passed = 0;

function check(name, run) {
  run();
  passed += 1;
  console.log("ok - " + name);
}

const tune = (data) => new AlignmentTune({ api: {}, data, block: null });
const pick = (instance, alignment) => instance.render().children[BUTTONS.indexOf(alignment)].click();

check("a block with no alignment saves none", () => {
  assert.equal(tune(undefined).save(), undefined);
  assert.equal(tune({}).save(), undefined);
});

check('a stored "left" is saved as "left" (not dropped on an untouched save)', () => {
  assert.deepEqual(tune({ alignment: "left" }).save(), { alignment: "left" });
});

check("a stored centre, right or justify is saved unchanged", () => {
  for (const alignment of ["center", "right", "justify"]) {
    assert.deepEqual(tune({ alignment }).save(), { alignment });
  }
});

check('picking "left" saves "left"; picking another alignment saves that', () => {
  const fresh = tune({});
  pick(fresh, "left");
  assert.deepEqual(fresh.save(), { alignment: "left" });

  const centred = tune({ alignment: "center" });
  pick(centred, "left");
  assert.deepEqual(centred.save(), { alignment: "left" });

  const stored = tune({ alignment: "left" });
  pick(stored, "right");
  assert.deepEqual(stored.save(), { alignment: "right" });
});

console.log(`\n${passed} checks passed`);
