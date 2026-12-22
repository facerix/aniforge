import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = join(root, "dist");

if (process.argv.includes("--clean")) {
  rmSync(dist, { recursive: true, force: true });
}

const assets = [
  "index.html",
  "about.html",
  "main.css",
  "manifest.json",
  "LICENSE",
  "favicon.ico",
  "favicon.svg",
  "apple-touch-icon.png",
  "logo.png",
  "sw.js",
  "sw-dev.js",
  "sw-core.js",
  "fonts",
  "icons",
  "images",
  "vendor",
  // These JavaScript modules are copied until their TypeScript migration.
  "index.js",
  "about.js",
  ...["src", "components"].flatMap((dir) =>
    readdirSync(join(root, dir))
      .filter((file) => file.endsWith(".js"))
      .map((file) => join(dir, file)),
  ),
];

mkdirSync(dist, { recursive: true });
for (const asset of assets) {
  cpSync(join(root, asset), join(dist, asset), {
    recursive: true,
    filter: (source) => !basename(source).startsWith("."),
  });
}
