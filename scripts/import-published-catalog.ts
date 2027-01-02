/**
 * One-time import: write the current published catalog (seed + cloud merge)
 * into Firestore people / productions / credits.
 *
 * Default is dry-run. Pass --write to commit. Do not run --write until Tamir
 * approves the production import. Existing overlay docs with a newer updatedAt
 * are left unchanged.
 *
 *   npx --yes tsx -r ./scripts/stub-server-only.cjs scripts/import-published-catalog.ts
 *   npx --yes tsx -r ./scripts/stub-server-only.cjs scripts/import-published-catalog.ts --write
 */
import { getFirebaseAdminDb } from "../src/lib/firebase-admin";
import { buildPublishedCatalog } from "../src/lib/published-catalog";
import {
  creditDocId,
  overlayIsNewer,
  shortCreditDocId,
} from "../src/lib/live-catalog";
import type { ArchiveData, Credit, Person, Production } from "../src/lib/types";

const WRITE = process.argv.includes("--write");
const BATCH = 400;

type OverlayDoc = { id: string; updatedAt?: string };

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
    people: peopleSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Person) })),
    productions: productionsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Production),
    })),
    credits: creditsSnap.docs.map((d) => d.data() as Credit),
    contributions: contributionsSnap.docs.map((d) => d.data()) as ArchiveData["contributions"],
  };
}

async function commit(
  db: NonNullable<ReturnType<typeof getFirebaseAdminDb>>,
  ops: { path: string; id: string; data: object }[]
) {
  for (let i = 0; i < ops.length; i += BATCH) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + BATCH)) {
      batch.set(db.collection(op.path).doc(op.id), stripUndefined(op.data) as object);
    }
    if (WRITE) await batch.commit();
  }
}

async function main() {
  const db = getFirebaseAdminDb();
  if (!db) {
    throw new Error(
      "Firebase Admin is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS."
    );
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
    if (
      existing &&
      overlayIsNewer(existing.updatedAt, production.updatedAt)
    ) {
      skippedProductions += 1;
      continue;
    }
    ops.push({ path: "productions", id: production.id, data: production });
  }

  const publishedShortCounts = new Map<string, number>();
  for (const credit of published.credits) {
    const shortId = shortCreditDocId(credit);
    publishedShortCounts.set(shortId, (publishedShortCounts.get(shortId) || 0) + 1);
  }

  for (const credit of published.credits) {
    const shortId = shortCreditDocId(credit);
    const fullId = creditDocId(credit);
    const existing =
      existingCreditsByDoc.get(fullId) ||
      existingCreditsByDoc.get(shortId) ||
      existingCreditsByShort.get(shortId);
    const existingUpdated = (existing as Credit & { updatedAt?: string } | undefined)
      ?.updatedAt;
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

  const peopleWrites = ops.filter((op) => op.path === "people").length;
  const productionWrites = ops.filter((op) => op.path === "productions").length;
  const creditWrites = ops.filter((op) => op.path === "credits").length;

  console.log(
    JSON.stringify(
      {
        mode: WRITE ? "write" : "dry-run",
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
          people: peopleWrites,
          productions: productionWrites,
          credits: creditWrites,
        },
        skippedNewerOverlay: {
          people: skippedPeople,
          productions: skippedProductions,
          credits: skippedCredits,
        },
      },
      null,
      2
    )
  );

  if (!WRITE) {
    console.log("Dry-run only. Re-run with --write after approval to commit.");
    return;
  }

  await commit(db, ops);
  console.log(`Wrote ${ops.length} documents.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
