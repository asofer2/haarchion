import "server-only";

import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import {
  creditDocId,
  overlayIsNewer,
  shortCreditDocId,
} from "@/lib/live-catalog";
import { buildPublishedCatalog } from "@/lib/published-catalog";
import { inspectServiceAccountJson } from "@/lib/service-account-status";
import type { ArchiveData, Credit, Person, Production } from "@/lib/types";

const BATCH = 400;
const META_COLLECTION = "catalogMeta";
const META_DOC = "publishedImport";

type OverlayDoc = { id: string; updatedAt?: string };

export type CatalogCounts = {
  people: number;
  productions: number;
  credits: number;
};

export type PublishedCatalogImportReport = {
  mode: "dry-run" | "write";
  alreadyImported: boolean;
  published: CatalogCounts;
  existingOverlay: CatalogCounts;
  writes: CatalogCounts;
  skippedNewerOverlay: CatalogCounts;
  firestoreAfter?: CatalogCounts;
};

function stripUndefined(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value
      .map((item) => stripUndefined(item))
      .filter((item) => item !== undefined);
  }
  if (value && typeof value === "object" && value.constructor === Object) {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (nested === undefined) continue;
      const cleaned = stripUndefined(nested);
      if (cleaned !== undefined) out[key] = cleaned;
    }
    return out;
  }
  return value;
}

async function readCloud(
  db: NonNullable<ReturnType<typeof getFirebaseAdminDb>>
): Promise<ArchiveData> {
  const [peopleSnap, productionsSnap, creditsSnap, contributionsSnap] =
    await Promise.all([
      db.collection("people").get(),
      db.collection("productions").get(),
      db.collection("credits").get(),
      db.collection("contributions").get(),
    ]);
  return {
    people: peopleSnap.docs.map((d) => ({ ...(d.data() as Person), id: d.id })),
    productions: productionsSnap.docs.map((d) => ({
      ...(d.data() as Production),
      id: d.id,
    })),
    credits: creditsSnap.docs.map((d) => d.data() as Credit),
    contributions: contributionsSnap.docs.map(
      (d) => d.data()
    ) as ArchiveData["contributions"],
  };
}

async function countCollection(
  db: NonNullable<ReturnType<typeof getFirebaseAdminDb>>,
  name: string
): Promise<number> {
  const snap = await db.collection(name).count().get();
  return snap.data().count;
}

async function readLiveCounts(
  db: NonNullable<ReturnType<typeof getFirebaseAdminDb>>
): Promise<CatalogCounts> {
  const [people, productions, credits] = await Promise.all([
    countCollection(db, "people"),
    countCollection(db, "productions"),
    countCollection(db, "credits"),
  ]);
  return { people, productions, credits };
}

async function commit(
  db: NonNullable<ReturnType<typeof getFirebaseAdminDb>>,
  ops: { path: string; id: string; data: object }[],
  write: boolean
) {
  for (let i = 0; i < ops.length; i += BATCH) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + BATCH)) {
      batch.set(
        db.collection(op.path).doc(op.id),
        stripUndefined(op.data) as object
      );
    }
    if (write) await batch.commit();
  }
}

export function requireValidServiceAccountJson(): void {
  const status = inspectServiceAccountJson();
  if (!status.present) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing");
  }
  if (!status.valid) {
    throw new Error(
      `FIREBASE_SERVICE_ACCOUNT_JSON is not service-account JSON (${status.reason})`
    );
  }
}

/**
 * Import the current published catalog (seed + cloud merge) into Firestore.
 * Default callers should pass write=false. Existing overlay docs with a newer
 * updatedAt are left unchanged. Extra live docs are not deleted.
 */
export async function runPublishedCatalogImport(options: {
  write: boolean;
}): Promise<PublishedCatalogImportReport> {
  requireValidServiceAccountJson();

  const db = getFirebaseAdminDb();
  if (!db) {
    throw new Error(
      "Firebase Admin is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON."
    );
  }

  const metaRef = db.collection(META_COLLECTION).doc(META_DOC);
  const metaSnap = await metaRef.get();
  const alreadyImported = metaSnap.exists && metaSnap.data()?.status === "done";

  if (options.write && alreadyImported) {
    const firestoreAfter = await readLiveCounts(db);
    const previous = metaSnap.data() || {};
    return {
      mode: "write",
      alreadyImported: true,
      published: (previous.published as CatalogCounts) || firestoreAfter,
      existingOverlay: (previous.existingOverlay as CatalogCounts) || firestoreAfter,
      writes: { people: 0, productions: 0, credits: 0 },
      skippedNewerOverlay: { people: 0, productions: 0, credits: 0 },
      firestoreAfter,
    };
  }

  const cloud = await readCloud(db);
  const published = buildPublishedCatalog(cloud);

  const existingPeople = new Map(
    cloud.people.map((person) => [person.id, person as OverlayDoc & Person])
  );
  const existingProductions = new Map(
    cloud.productions.map((production) => [
      production.id,
      production as OverlayDoc & Production,
    ])
  );
  const existingCreditsByShort = new Map<string, Credit>();
  const existingCreditsByDoc = new Map<string, Credit>();
  const creditSnap = await db.collection("credits").get();
  for (const doc of creditSnap.docs) {
    const credit = doc.data() as Credit;
    existingCreditsByDoc.set(doc.id, credit);
    existingCreditsByShort.set(shortCreditDocId(credit), credit);
  }

  const ops: { path: string; id: string; data: object }[] = [];
  let skippedPeople = 0;
  let skippedProductions = 0;
  let skippedCredits = 0;

  for (const person of published.people) {
    const existing = existingPeople.get(person.id);
    if (existing && overlayIsNewer(existing.updatedAt, person.updatedAt)) {
      skippedPeople += 1;
      continue;
    }
    ops.push({ path: "people", id: person.id, data: person });
  }

  for (const production of published.productions) {
    const existing = existingProductions.get(production.id);
    if (existing && overlayIsNewer(existing.updatedAt, production.updatedAt)) {
      skippedProductions += 1;
      continue;
    }
    ops.push({ path: "productions", id: production.id, data: production });
  }

  const publishedShortCounts = new Map<string, number>();
  for (const credit of published.credits) {
    const shortId = shortCreditDocId(credit);
    publishedShortCounts.set(
      shortId,
      (publishedShortCounts.get(shortId) || 0) + 1
    );
  }

  for (const credit of published.credits) {
    const shortId = shortCreditDocId(credit);
    const fullId = creditDocId(credit);
    const existing =
      existingCreditsByDoc.get(fullId) ||
      existingCreditsByDoc.get(shortId) ||
      existingCreditsByShort.get(shortId);
    const existingUpdated = (
      existing as (Credit & { updatedAt?: string }) | undefined
    )?.updatedAt;
    const incomingUpdated = (credit as Credit & { updatedAt?: string }).updatedAt;
    if (existing && overlayIsNewer(existingUpdated, incomingUpdated)) {
      skippedCredits += 1;
      continue;
    }
    const uniqueShort = (publishedShortCounts.get(shortId) || 0) === 1;
    const id =
      uniqueShort && existingCreditsByDoc.has(shortId) ? shortId : fullId;
    ops.push({ path: "credits", id, data: credit });
  }

  const report: PublishedCatalogImportReport = {
    mode: options.write ? "write" : "dry-run",
    alreadyImported,
    published: {
      people: published.people.length,
      productions: published.productions.length,
      credits: published.credits.length,
    },
    existingOverlay: {
      people: cloud.people.length,
      productions: cloud.productions.length,
      credits: cloud.credits.length,
    },
    writes: {
      people: ops.filter((op) => op.path === "people").length,
      productions: ops.filter((op) => op.path === "productions").length,
      credits: ops.filter((op) => op.path === "credits").length,
    },
    skippedNewerOverlay: {
      people: skippedPeople,
      productions: skippedProductions,
      credits: skippedCredits,
    },
  };

  if (!options.write) {
    return report;
  }

  await metaRef.set(
    {
      status: "running",
      startedAt: new Date().toISOString(),
      published: report.published,
      existingOverlay: report.existingOverlay,
    },
    { merge: true }
  );

  await commit(db, ops, true);
  const firestoreAfter = await readLiveCounts(db);
  await metaRef.set(
    {
      status: "done",
      finishedAt: new Date().toISOString(),
      published: report.published,
      existingOverlay: report.existingOverlay,
      writes: report.writes,
      skippedNewerOverlay: report.skippedNewerOverlay,
      firestoreAfter,
    },
    { merge: true }
  );

  return { ...report, firestoreAfter };
}
