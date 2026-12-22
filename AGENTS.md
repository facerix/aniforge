# AGENTS.md

Agent-specific guidance. See [README.md](README.md) for project overview, architecture, and coding standards.

## Critical Patterns

### DataStore

```javascript
import DataStore from "/src/DataStore.js";

DataStore.addEventListener("change", (evt) => {
  const { changeType, currentSprite, spriteHistory } = evt.detail;
  // changeType: "init" | "add" | "update" | "load" | "delete"
});

const sprite = DataStore.currentSprite;
DataStore.setFrameDelay(frameIndex, delayMs);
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
- Register with `customElements.define()` and augment `HTMLElementTagNameMap` beside the registration.

## Important Files

| File                          | Purpose                             |
| ----------------------------- | ----------------------------------- |
| `src/DataStore.ts`            | Central data store (localStorage)   |
| `src/UndoStack.ts`            | Undo and redo states                |
| `src/domUtils.ts`             | `h()` helper, `isDevelopmentMode()` |
| `src/palette.ts`              | Default palette, color lookup       |
| `src/frameCanvas.ts`          | Draws a frame as one scaled bitmap  |
| `src/spriteCodec.ts`          | Stored sprite format, v1 migration  |
| `components/PalettePicker.ts` | Palette swatches, slot editing      |
| `src/ServiceWorkerManager.ts` | Service worker lifecycle            |
| `src/uuid.ts`                 | UUID generation                     |
| `sw-core.js`                  | Shared service worker logic         |
| `sw.js`                       | Production service worker           |
| `sw-dev.js`                   | Development service worker          |

## Common Tasks

**Editing a sprite:** Call the relevant DataStore method and listen for "change" to re-render.

**Adding a module:** Add it to `getCoreResources()` in `sw-core.js`. `pnpm test` fails if it is missing.

**Service Worker:** Automatically detects dev mode via `isDevelopmentMode()` in `domUtils.ts`.

## Things to Avoid

1. ❌ Frameworks (React, Vue, etc.)
2. ❌ Using `createElement` (use `h()`)
3. ❌ Bypassing DataStore for data operations
4. ❌ Adding heavy dependencies without approval

## Testing

Run `pnpm test` to build and test the emitted JavaScript in `dist/`. Use `.js` specifiers in TypeScript imports to match browser URLs.

Use @Browser at `http://localhost:8080` (serve `dist/` with `pnpm start`). Verify UI, interactions, console, service worker.

## Checklist

**Before:** Offline support? DataStore? Using `h()`?

**After:** `pnpm format` → `pnpm lint` → fix lint → `pnpm typecheck` → `pnpm test` → test in browser
