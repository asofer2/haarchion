import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  isCatalogSearchIndex,
  type CatalogSearchIndex,
} from "@/lib/search";

let cached: CatalogSearchIndex | null = null;
let loading: Promise<CatalogSearchIndex> | null = null;

async function readIndexFile(): Promise<CatalogSearchIndex> {
  const file = path.join(process.cwd(), "public", "search-index.json");
  const raw = await readFile(file, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!isCatalogSearchIndex(parsed)) {
    throw new Error("search-index.json is missing or invalid");
  }
  return parsed;
}

/** Load the prebuilt search index once per server isolate. */
export async function loadCatalogSearchIndex(): Promise<CatalogSearchIndex> {
  if (cached) return cached;
  if (!loading) {
    loading = readIndexFile()
      .then((index) => {
        cached = index;
        return index;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}
