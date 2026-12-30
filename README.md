# AniForge

Progressive Web App (PWA) for working with animated images and sprite sheets. Built with TypeScript, Web Components, and Service Workers.

## Architecture

- **No frameworks** - TypeScript compiled to native browser modules
- **Web Components** - Custom elements in `/components/` with Shadow DOM
- **Data Store** - Singleton `DataStore` (EventTarget) manages all data in localStorage
- **DOM Creation** - Use `h()` helper from `src/domUtils.js` for all DOM manipulation
- **Service Workers** - Offline-first caching with automatic update notifications

## Development

Use Node 24 and pnpm. Run `pnpm install` from the project root.

### Commands

- **Start server**: `pnpm start` (watches source and serves `dist/` at http://localhost:8080)
- **Build**: `pnpm build` (compiles TypeScript and copies browser assets into `dist/`)
- **Type-check**: `pnpm typecheck`
- **Test**: `pnpm test` (builds and runs `tests/*.test.mjs` against `dist/`)
- **Lint**: `pnpm lint`
- **Format**: `pnpm format`
- **Auto-fix linting**: `pnpm lint:fix`

### Service Worker

Separate `sw.js` (production) and `sw-dev.js` (development) files. Automatically detects environment via `isDevelopmentMode()` in `domUtils.js`.

The build preserves the app’s URLs. TypeScript imports use `.js` specifiers for the modules browsers load from `dist/`. The classic service workers and vendored encoders are copied into the build with the other static assets.

## Deployment

Copy `.env.example` to `.env` and set `DEPLOY_TARGET` to AniForge’s dedicated web root in rsync format, such as `user@host:/path/to/aniforge/`.

- `pnpm deploy:dry-run` builds `dist/` and previews the upload and deletions.
- `pnpm deploy` rebuilds and syncs `dist/` to `DEPLOY_TARGET`. It deletes destination files that are absent from the build.

## Data Format

Use **Import Sprite** to open an `.aff` file, or choose **AFF** in the export dialog to save an editable sprite. See the [AFF v1 specification](AFF.md) for the portable file format.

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
- With nothing saved, `DataStore.isFirstRun` is true and nothing is written until the user picks a starting sprite in `<welcome-dialog>`.
- Unreadable data makes `DataStore.init()` reject, and the store then refuses to save. A banner says so until the page is reloaded.
- `DataStore.setPixel()` does not save by itself; `commitEdit()` saves once when the stroke ends. Every other change saves immediately.

## Undo

Undo covers edits to the current sprite, up to 100, in memory only. Switching sprites or reloading clears it.

Snapshots share unchanged frames and palettes with the sprite, so those are never changed in place, only replaced. `DataStore.beginEdit()` and `commitEdit()` group a mouse gesture into one entry.

## Coding Standards

- **TypeScript** - Use strict types and native `import`/`export`
- **Private fields** - Use `#fieldName` for encapsulation
- **const > let** - Prefer `const`, avoid `var`
- **Arrow functions** - For callbacks
- **async/await** - For promises

## Project Structure

```
/
├── index.html/.ts          # Main entry point
├── about.html/.ts          # About page
├── main.css               # Global styles
├── manifest.json          # PWA manifest
├── sw.js                  # Production service worker
├── sw-dev.js              # Development service worker
├── sw-core.js             # Shared service worker logic
├── components/            # Web Components (Custom Elements)
│   ├── PalettePicker.ts   # Palette swatches and slot color editing
│   ├── SpriteEditor.ts    # Drawing canvas and tools
│   ├── WelcomeDialog.ts   # First-run introduction and starting choice
│   └── ...
├── src/                   # Core utilities
│   ├── DataStore.ts       # Singleton data store (localStorage)
│   ├── ServiceWorkerManager.ts # Service worker lifecycle
│   ├── defaultSprites.ts  # Sample animation offered on first run
│   ├── domUtils.ts        # DOM helper functions (h() function)
│   ├── frameCanvas.ts     # Draws a frame as one scaled bitmap
│   ├── frameTiming.ts     # Per-frame delays
│   ├── palette.ts         # Default palette, color lookup and remapping
│   ├── spriteCodec.ts     # Stored sprite format and v1 migration
│   ├── spriteTypes.d.ts   # In-memory sprite and frame types
│   ├── UndoStack.ts       # Undo and redo states
│   └── uuid.ts            # UUID generation
├── tests/                 # Unit tests (pnpm test)
├── images/                # SVG/PNG assets
└── icons/                 # PWA icons
```
