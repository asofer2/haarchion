/**
 * Build the static catalog search index served at /search-index.json.
 * Run: npx tsx -r ./scripts/stub-server-only.cjs scripts/build-search-index.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fullSeedArchive } from "../src/lib/seed-full-server";
import { buildCatalogSearchIndex } from "../src/lib/search";

const outFile = path.join(process.cwd(), "public", "search-index.json");

const started = Date.now();
const archive = fullSeedArchive();
const index = buildCatalogSearchIndex(archive);
mkdirSync(path.dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(index));

const bytes = Buffer.byteLength(JSON.stringify(index));
console.log(
  JSON.stringify(
    {
      outFile,
      people: index.people.length,
      productions: index.productions.length,
      characters: index.characters.length,
      bytes,
      ms: Date.now() - started,
    },
    null,
    2
  )
);
