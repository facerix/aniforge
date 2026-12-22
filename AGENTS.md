# AGENTS.md

Agent-specific guidance. See [README.md](README.md) for project overview, architecture, and coding standards.

## Critical Patterns

### DataStore

```javascript
import DataStore from "/src/DataStore.js";

DataStore.addEventListener("change", (evt) => {
  const { changeType, items } = evt.detail;
  // changeType: "init" | "add" | "update" | "delete"
});

const items = DataStore.items;
DataStore.updateItem(item);
```

`DataStore.setPixel()` does not save; `commitEdit()` or `flush()` does. Every other change saves immediately.

### Undo

```javascript
DataStore.beginEdit(); // group a gesture into one undo entry
DataStore.setPixel(frameIndex, pixelIndex, pixel);
DataStore.commitEdit(); // also saves

DataStore.undo(); // or redo(); "undostatechange" fires when canUndo/canRedo may change
```

- Outside `beginEdit()`/`commitEdit()`, each change is its own entry.
- New `DataStore` methods that change the current sprite must do it inside `#edit()`.
- Never change a frame, its `pixels`, or a `palette` in place; replace it. Undo snapshots share them.
- "History" means the sidebar of saved sprites, not undo.

### Indexed Color

```javascript
import { colorHex, TRANSPARENT } from "/src/palette.js";

// A pixel is an index into sprite.palette, never a color. 0 is transparent.
if (pixel !== TRANSPARENT) ctx.fillStyle = colorHex(sprite.palette, pixel);

DataStore.setPaletteColor(index, 0xff0000); // recolors every pixel using the slot
```

Stored format: see "Data Format" in [README.md](README.md). Never write the v1 localStorage keys.

### DOM Creation

```javascript
import { h } from "/src/domUtils.js";

// Always use h() - never createElement directly
const el = h("div", { className: "foo", id: "123" }, [child1, child2]);

// h() doesn't allow inline dataset manipulation, do it using the JS APIs
el.dataset.id = "456";
```

### Web Components

- `/components/` directory
- Shadow DOM, `<style>` tag, kebab-case tags
- Register with `customElements.define()`

## Important Files

| File                          | Purpose                             |
| ----------------------------- | ----------------------------------- |
| `src/DataStore.js`            | Central data store (localStorage)   |
| `src/UndoStack.js`            | Undo and redo states                |
| `src/domUtils.js`             | `h()` helper, `isDevelopmentMode()` |
| `src/palette.js`              | Default palette, color lookup       |
| `src/frameCanvas.js`          | Draws a frame as one scaled bitmap  |
| `src/spriteCodec.js`          | Stored sprite format, v1 migration  |
| `components/PalettePicker.js` | Palette swatches, slot editing      |
| `src/ServiceWorkerManager.js` | Service worker lifecycle            |
| `src/uuid.js`                 | UUID generation                     |
| `sw-core.js`                  | Shared service worker logic         |
| `sw.js`                       | Production service worker           |
| `sw-dev.js`                   | Development service worker          |

## Common Tasks

**Adding an item:** Create object → `DataStore.addItem()` → listen for "change" to re-render.

**Adding a module:** Add it to `getCoreResources()` in `sw-core.js`; `npm test` fails if it is missing.

**Service Worker:** Automatically detects dev mode via `isDevelopmentMode()` in `domUtils.js`.

## Things to Avoid

1. ❌ Frameworks (React, Vue, etc.)
2. ❌ Using `createElement` (use `h()`)
3. ❌ Bypassing DataStore for data operations
4. ❌ Adding heavy dependencies without approval

## Testing

Run `npm test` for `src/` logic (`tests/*.test.mjs`).

Use @Browser at `http://localhost:8080` (assume server is already running). Verify UI, interactions, console, service worker.

## Checklist

**Before:** Offline support? DataStore? Using `h()`?

**After:** `npm run format` → `npm run lint` → fix lint → `npm test` → test in browser
