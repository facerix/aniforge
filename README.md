# AniForge

Progressive Web App (PWA) for working with animated images and sprite sheets. Built with vanilla JavaScript, Web Components, and Service Workers.

## Architecture

- **No frameworks** - Pure vanilla JavaScript with ES6 modules
- **Web Components** - Custom elements in `/components/` with Shadow DOM
- **Data Store** - Singleton `DataStore` (EventTarget) manages all data in localStorage
- **DOM Creation** - Use `h()` helper from `src/domUtils.js` for all DOM manipulation
- **Service Workers** - Offline-first caching with automatic update notifications

## Development

Use Node 24 and pnpm. Run `pnpm install` from the project root.

### Commands

- **Start server**: `pnpm start` (live-server at http://localhost:8080)
- **Test**: `pnpm test` (Node 24 built-in runner, `tests/*.test.mjs`)
- **Lint**: `pnpm lint`
- **Format**: `pnpm format`
- **Auto-fix linting**: `pnpm lint:fix`

### Service Worker

Separate `sw.js` (production) and `sw-dev.js` (development) files. Automatically detects environment via `isDevelopmentMode()` in `domUtils.js`.

## Data Format

Sprites use indexed color. Each sprite owns one palette, shared by all its frames; recoloring a slot recolors every pixel that uses it.

In memory:

```js
sprite.palette; // [null, ...packed RGB numbers]; length never changes after creation
frame.pixels; // number[]; 0 = transparent, otherwise an index into palette
```

In localStorage, as written by `src/spriteCodec.js`:

```js
{
  formatVersion: 2,
  id, width, height, frameCount,
  palette: [null, "#1b1516", "#623422"],
  frames: [{ delay: 83, rows: ["..12..", ".1221."] }]
}
```

- One symbol per pixel: `.` (transparent), `1-9`, `A-Z`, `a-z`, then U+0100 onward for migrated sprites with more than 61 colors.
- `palette` and `rows` can be passed unchanged to verminslayer's `defineSprite(palette, rows)` for 16x16 sprites with up to 35 colors.
- Keys are `currentSprite.v2` and `spriteHistory.v2`. The v1 keys (`currentSprite`, `spriteHistory`) are read once for migration and must never be written or deleted; they are the backup.
- Unreadable data makes `DataStore.init()` reject, and the store then refuses to save. A banner says so until the page is reloaded.
- `DataStore.setPixel()` does not save by itself; `commitEdit()` saves once when the stroke ends. Every other change saves immediately.

## Undo

Undo covers edits to the current sprite, up to 100, in memory only. Switching sprites or reloading clears it.

Snapshots share unchanged frames and palettes with the sprite, so those are never changed in place, only replaced. `DataStore.beginEdit()` and `commitEdit()` group a mouse gesture into one entry.

## Coding Standards

- **ES6 modules** - Always use `import`/`export`
- **Private fields** - Use `#fieldName` for encapsulation
- **const > let** - Prefer `const`, avoid `var`
- **Arrow functions** - For callbacks
- **async/await** - For promises

## Project Structure

```
/
├── index.html/js          # Main entry point
├── about.html/js          # About page
├── main.css               # Global styles
├── manifest.json          # PWA manifest
├── sw.js                  # Production service worker
├── sw-dev.js              # Development service worker
├── sw-core.js             # Shared service worker logic
├── components/            # Web Components (Custom Elements)
│   ├── PalettePicker.js   # Palette swatches and slot color editing
│   ├── SpriteEditor.js    # Drawing canvas and tools
│   └── ...
├── src/                   # Core utilities
│   ├── DataStore.js       # Singleton data store (localStorage)
│   ├── ServiceWorkerManager.js # Service worker lifecycle
│   ├── domUtils.js        # DOM helper functions (h() function)
│   ├── frameCanvas.js     # Draws a frame as one scaled bitmap
│   ├── frameTiming.js     # Per-frame delays
│   ├── palette.js         # Default palette, color lookup and remapping
│   ├── spriteCodec.js     # Stored sprite format and v1 migration
│   ├── UndoStack.js       # Undo and redo states
│   └── uuid.js            # UUID generation
├── tests/                 # Unit tests (pnpm test)
├── images/                # SVG/PNG assets
└── icons/                 # PWA icons
```
