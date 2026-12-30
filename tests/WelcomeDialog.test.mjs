import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const dist = new URL("../dist/", import.meta.url);

// Browser code imports from the site root; serve those paths from dist/.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    /^\/(src|components)\//.test(specifier)
      ? nextResolve(new URL(`.${specifier}`, dist).href, context)
      : nextResolve(specifier, context),
});

// Just enough DOM to build the dialog, open it and press its buttons.
class FakeElement extends EventTarget {
  children = [];
  open = false;
  playing = false;
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  setAttribute() {}
  attachShadow() {
    this.shadowRoot = new FakeElement();
    return this.shadowRoot;
  }
  showModal() {
    this.open = true;
  }
  // Like a browser, "close" arrives later, not during close().
  close() {
    if (!this.open) return;
    this.open = false;
    queueMicrotask(() => this.dispatchEvent(new Event("close")));
  }
  startAnimation() {
    this.playing = true;
  }
  stopAnimation() {
    this.playing = false;
  }
  find(match) {
    if (match(this)) return this;
    for (const child of this.children) {
      const found = child.find(match);
      if (found) return found;
    }
    return null;
  }
}

const elements = new Map();
let reducedMotion = false;
globalThis.HTMLElement = FakeElement;
globalThis.document = {
  createElement: (tag) => Object.assign(new FakeElement(), { tag }),
};
globalThis.window = { matchMedia: () => ({ matches: reducedMotion }) };
globalThis.customElements = {
  define: (name, constructor) => elements.set(name, constructor),
};

await import(new URL("components/WelcomeDialog.js", dist));

let welcome;
const byId = (id) => welcome.shadowRoot.find((el) => el.id === id);
const byTag = (tag) => welcome.shadowRoot.find((el) => el.tag === tag);
const press = (id) => byId(id).dispatchEvent(new Event("click"));

beforeEach(() => {
  reducedMotion = false;
  welcome = new (elements.get("welcome-dialog"))();
  welcome.connectedCallback();
});

for (const [id, choice] of [
  ["start-sample", "sample"],
  ["start-blank", "blank"],
]) {
  test(`#${id} answers "${choice}" and closes`, async () => {
    const answer = welcome.choose({});
    assert.equal(welcome.isOpen, true);
    press(id);
    assert.equal(await answer, choice);
    assert.equal(welcome.isOpen, false);
  });
}

test("Escape answers blank", async () => {
  const answer = welcome.choose({});
  byTag("dialog").close();
  assert.equal(await answer, "blank");
});

test("clicking outside does not dismiss the dialog", () => {
  assert.equal(byTag("dialog").closedBy, "closerequest");
});

test("opening twice throws", () => {
  welcome.choose({});
  assert.throws(() => welcome.choose({}), /already open/);
});

test("the sample plays only while the dialog is open", async () => {
  const sample = {};
  const answer = welcome.choose(sample);
  const preview = byTag("sprite-animation-preview");
  assert.equal(preview.sprite, sample);
  assert.equal(preview.playing, true);
  press("start-blank");
  await answer;
  assert.equal(preview.playing, false);
});

test("the sample does not autoplay with reduced motion", () => {
  reducedMotion = true;
  welcome.choose({});
  assert.equal(byTag("sprite-animation-preview").playing, false);
});
