import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

const dist = new URL("../dist/", import.meta.url);

// Browser code imports from the site root; serve those paths from dist/.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    /^\/(src|components)\//.test(specifier)
      ? nextResolve(new URL(`.${specifier}`, dist).href, context)
      : nextResolve(specifier, context),
});

// Just enough DOM to click on a 2x2 sprite drawn at 100px per pixel.
class FakeCanvas extends EventTarget {
  style = {};
  classList = { toggle() {} };
  clientWidth = 200;
  clientHeight = 200;
  clientLeft = 0;
  clientTop = 0;
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  getBoundingClientRect() {
    return { left: 0, top: 0 };
  }
}
let canvas;
globalThis.HTMLElement = class extends EventTarget {
  isConnected = true;
  clientWidth = 200;
  clientHeight = 200;
  attachShadow() {
    this.shadowRoot = { appendChild() {} };
  }
};
globalThis.document = Object.assign(new EventTarget(), {
  createElement: (tag) => {
    const el = tag === "canvas" ? new FakeCanvas() : {};
    if (tag === "canvas") canvas ??= el;
    return el;
  },
});
globalThis.window = new EventTarget();
globalThis.ImageData = class {};
globalThis.ResizeObserver = class {
  observe() {}
};
globalThis.requestAnimationFrame = () => 1;
const elements = new Map();
globalThis.customElements = {
  define: (name, constructor) => elements.set(name, constructor),
};

const { SpriteEditorTools: TOOLS } = await import(
  new URL("components/SpriteEditor.js", dist)
);

function mouse(type, clientX, clientY, buttons = 1) {
  const event = Object.assign(new Event(type), {
    button: 0,
    buttons,
    clientX,
    clientY,
  });
  canvas.dispatchEvent(event);
}

function setup(tool) {
  canvas = undefined;
  const editor = new (elements.get("sprite-editor"))();
  editor.connectedCallback();
  const calls = [];
  editor.onPickColor = (index) => calls.push(["pick", index]);
  editor.onSetPixel = (...args) => calls.push(["pixel", ...args]);
  editor.onSetFrame = () => calls.push(["frame"]);
  editor.onStrokeStart = () => calls.push(["start"]);
  editor.onStrokeEnd = () => calls.push(["end"]);
  editor.sprite = {
    width: 2,
    height: 2,
    // Slots 1 and 3 hold the same color, so matching by color would fail.
    palette: [null, 0xff0000, 0x00ff00, 0xff0000],
    frames: [{ pixels: [0, 1, 2, 3] }, { pixels: [2, 2, 2, 2] }],
  };
  editor.tool = tool;
  return { editor, calls };
}

test("eyedropper picks the clicked pixel's slot without editing", () => {
  assert.ok(TOOLS.EYEDROPPER);
  const { calls } = setup(TOOLS.EYEDROPPER);
  mouse("mousedown", 50, 150);
  mouse("mousemove", 150, 50);
  window.dispatchEvent(new Event("mouseup"));
  mouse("mousedown", 150, 150);
  assert.deepEqual(calls, [
    ["pick", 2],
    ["pick", 3],
  ]);
});

test("eyedropper reads the frame being edited", () => {
  const { editor, calls } = setup(TOOLS.EYEDROPPER);
  editor.frameIndex = 1;
  mouse("mousedown", 150, 50);
  assert.deepEqual(calls, [["pick", 2]]);
});

test("eyedropper ignores transparent pixels, which have no swatch", () => {
  const { calls } = setup(TOOLS.EYEDROPPER);
  mouse("mousedown", 50, 50);
  assert.deepEqual(calls, []);
});

test("other tools do not pick", () => {
  const { calls } = setup(TOOLS.PENCIL);
  mouse("mousedown", 50, 150);
  assert.deepEqual(calls, [["start"], ["pixel", 0, 2, 1]]);
});

test("the eyedropper icon is cached for offline use", () => {
  const core = readFileSync(new URL("sw-core.js", dist), "utf8");
  assert.ok(core.includes('"/images/eyedropper.svg"'));
});
