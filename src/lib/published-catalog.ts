import "server-only";

import { mergeCloudOntoFullSeed } from "@/lib/merge-full-seed";
import { applyCatalogFixes } from "@/lib/seed-approved-cast";
import { fullSeedArchive } from "@/lib/seed-full-server";
import type { ArchiveData } from "@/lib/types";

/**
 * Current public catalog: full ishim-backed seed, then Firestore overlay.
 * Used only by the one-time import. Runtime reads must not call this.
 */
export function buildPublishedCatalog(cloud: ArchiveData): ArchiveData {
  return applyCatalogFixes(mergeCloudOntoFullSeed(cloud, fullSeedArchive()));
}
