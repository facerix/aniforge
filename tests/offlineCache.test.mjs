import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../dist/", import.meta.url);

const readText = (path) => readFileSync(new URL(path, root), "utf8");

function loadCacheConfig() {
  const self = {};
  vm.runInNewContext(readText("sw-core.js"), { self });
  return self.CacheConfig;
}

test("offline cache lists every app module", () => {
  const cached = new Set(loadCacheConfig().getCoreResources());
  const modules = ["src", "components"].flatMap((dir) =>
    readdirSync(new URL(dir, root))
      .filter((file) => file.endsWith(".js"))
      .map((file) => `/${dir}/${file}`),
  );
  assert.deepEqual(
    modules.filter((path) => !cached.has(path)),
    [],
  );
});

test("offline cache lists every asset the app uses", () => {
  const cached = new Set(loadCacheConfig().getStaticAssets());
  const sources = [
    "index.html",
    "about.html",
    "main.css",
    "manifest.json",
    "index.js",
    "about.js",
    ...["src", "components"].flatMap((dir) =>
      readdirSync(new URL(dir, root))
        .filter((file) => file.endsWith(".js"))
        .map((file) => `${dir}/${file}`),
    ),
  ];
  // Quoted root-relative paths; manifest.json omits the slash before "icons".
  const assetPath =
    /["'`](?:\/|(?=icons\/))([\w./-]+\.(?:svg|png|ico|woff2?))["'`]/g;
  const used = new Set(
    sources.flatMap((path) =>
      [...readText(path).matchAll(assetPath)].map((match) => `/${match[1]}`),
    ),
  );
  assert.ok(used.has("/images/pause.svg"), "asset scan found nothing");
  assert.deepEqual(
    [...used].filter((path) => !cached.has(path)),
    [],
  );
});

test("every listed asset exists", () => {
  const assets = [...loadCacheConfig().getStaticAssets()];
  assert.deepEqual(
    assets.filter((path) => !existsSync(new URL(`.${path}`, root))),
    [],
  );
});

test("build contains everything used for offline startup", () => {
  const config = loadCacheConfig();
  const urls = [
    ...config.getCoreResources(),
    ...config.getStaticAssets(),
    "/sw.js",
    "/sw-dev.js",
    "/sw-core.js",
  ];
  assert.deepEqual(
    urls.filter((path) => !existsSync(new URL(`.${path}`, root))),
    [],
  );
});
