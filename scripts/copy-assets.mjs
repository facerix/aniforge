import { cpSync, mkdirSync, rmSync } from "node:fs";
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
];

mkdirSync(dist, { recursive: true });
for (const asset of assets) {
  cpSync(join(root, asset), join(dist, asset), {
    recursive: true,
    filter: (source) => !basename(source).startsWith("."),
  });
}
