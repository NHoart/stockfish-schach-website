#!/usr/bin/env node
/**
 * Baut sites/public: genau die Dateien, die die Online-Fassung braucht.
 *
 * Nicht enthalten sind die reinen Lokal-Dateien (server.ps1, Start Chess.bat,
 * engine-path.txt, Anleitung.md, README.md) – die gehören nicht ins Internet.
 * Aus index.html werden zusätzlich der file://-Hinweis und die lokalen Texte
 * entfernt bzw. ersetzt; die Quelle bleibt die unveränderte lokale Fassung.
 *
 * Aufruf: node sites/build.mjs   (oder: npm run build:sites)
 */
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sitesDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(sitesDir, "..");
const outDir = join(sitesDir, "public");

/** Nur diese Einträge werden veröffentlicht. */
const PUBLISHED = [
  "index.html",
  "LICENSE",
  "LIZENZEN.md",
  "css",
  "js",
  "vendor",
  "engine",
  "licenses",
];

/** Diese Dateien dürfen niemals in public/ landen. */
const LOCAL_ONLY = [
  "server.ps1",
  "Start Chess.bat",
  "engine-path.txt",
  "Anleitung.md",
  "README.md",
  "package.json",
];

/** Texte, die nur für die lokale Fassung gelten. */
const ONLINE_TEXT = [
  [
    "Stockfish rechnet lokal auf diesem PC – ohne Internet, ohne Cloud.",
    "Stockfish rechnet auf deinem Gerät – ohne Cloud, ohne Installation.",
  ],
  [
    "Läuft vollständig offline – keine CDN- oder Internet-Abhängigkeiten.",
    "Keine CDN-Abhängigkeiten – alle Dateien kommen von dieser Seite.",
  ],
];

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

for (const entry of PUBLISHED) {
  await cp(join(projectDir, entry), join(outDir, entry), { recursive: true });
}

const outIndex = join(outDir, "index.html");
let html = await readFile(outIndex, "utf8");

// Der file://-Hinweis samt Inline-Skript erklärt den Start über "Start Chess.bat"
// und hat online keinen Sinn. Beide Blöcke sind in der Quelle markiert.
function stripLocalOnly(source) {
  const marker = /[ \t]*<!-- lokal-only:start -->[\s\S]*?<!-- lokal-only:end -->[ \t]*\r?\n/g;
  const blocks = source.match(marker);
  if (!blocks || blocks.length !== 2) {
    throw new Error(`index.html: erwartet 2 lokal-only-Blöcke, gefunden ${blocks?.length ?? 0}.`);
  }
  return source.replace(marker, "");
}

html = stripLocalOnly(html);

for (const [local, online] of ONLINE_TEXT) {
  if (!html.includes(local)) {
    throw new Error(`index.html: lokaler Text nicht gefunden: ${local}`);
  }
  html = html.replace(local, online);
}

if (html.includes("Start Chess.bat") || html.includes("engine-path.txt")) {
  throw new Error("index.html enthält noch einen lokalen Hinweis.");
}

await writeFile(outIndex, html, "utf8");

for (const name of LOCAL_ONLY) {
  try {
    await stat(join(outDir, name));
  } catch (error) {
    if (error?.code === "ENOENT") continue;
    throw error;
  }
  throw new Error(`Diese Datei gehört nicht in die Online-Fassung: ${name}`);
}

const entries = await readdir(outDir, { recursive: true, withFileTypes: true });
const files = entries.filter((entry) => entry.isFile());
console.log(`sites/public ist bereit (${files.length} Dateien).`);
