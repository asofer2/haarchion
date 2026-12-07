import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  deleteDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "./firebase";
import {
  ensureFirebaseSignedIn,
  getSignedInUid,
} from "./firebase-session";
import { ensureCloudImageUrl } from "./cloud-storage";
import { SEED } from "./seed";
import { findById, resolveRouteId, slugify as makeSlug } from "./ids";
import { normalizeImageUrl } from "./portrait";
import { dedupeArchive, normalizePersonName } from "./dedupe";
import { ensureFilmographies, FILMOGRAPHY_FILLER_IDS } from "./filmography";
import { ensureDiscographyProductions } from "./discography-productions";
import { applyPeopleEnrichment } from "./person-dates";
import { applyDubbingStudios } from "./seed-dubbing-studios";
import { creditDedupeKey, creditPersonProdRoleKey, preferCreditCharacter, stampBillingOrders } from "./credit-order";
import {
  mergePersonRecords,
  mergeProductionRecords,
} from "./merge-full-seed";
import { applyIshimHopCast } from "./seed-ishim-hop-cast";
import { applyIshimPersonPatches } from "./seed-ishim-patches";
import { applyCatalogFixes } from "./seed-approved-cast";
import { canonicalProductionId } from "./production-aliases";
import { formatProductionTitle } from "./production-title";
import {
  HOODWINKED_2006_ID,
  hoodwinked2006Production,
  hoodwinked2006Resolved,
} from "./seed-ishim-ht-kyph-advmh";
import {
  defaultCreditRole,
  defaultProductionKind,
  primaryActivityForCredit,
  type ActivityCategory,
  type ArchiveData,
  type Contribution,
  type Credit,
  type CreditRole,
  type Person,
  type Production,
} from "./types";

export { slugify, findById, resolveRouteId } from "./ids";

/** People created only so the Hoodwinked page can name its cast. */
const hoodwinkedPeople = new Map<string, Person>();

function productionCreditBelongs(credit: Credit, productionId: string): boolean {
  const canonical = canonicalProductionId(productionId);
  return (
    credit.productionId === productionId ||
    credit.productionId === canonical ||
    canonicalProductionId(credit.productionId) === canonical
  );
}

function withCanonicalProduction(credit: Credit, productionId: string): Credit {
  const canonical = canonicalProductionId(productionId);
  if (credit.productionId === canonical) return credit;
  return { ...credit, productionId: canonical };
}

function dedupeProductionCredits(credits: Credit[]): Credit[] {
  const seen = new Set<string>();
  const out: Credit[] = [];
  for (const credit of credits) {
    const key = `${credit.personId}|${credit.role}|${credit.heading || ""}|${credit.characterName || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(credit);
  }
  return out;
}

function hoodwinkedCredits(people: Person[]): Credit[] {
  const resolved = hoodwinked2006Resolved(people);
  for (const person of resolved.people) hoodwinkedPeople.set(person.id, person);
  return resolved.credits;
}

/** Seed row for a public URL, even when a local overlay hid it. */
export function findSeedProduction(
  rawId: string | string[] | undefined
): Production | undefined {
  const id = resolveRouteId(rawId);
  const canonical = canonicalProductionId(id);
  if (canonical === HOODWINKED_2006_ID) return { ...hoodwinked2006Production() };
  return findById(SEED.productions, canonical) || findById(SEED.productions, id);
}

export function creditsForProduction(
  data: ArchiveData | null,
  productionId: string
): Credit[] {
  const fromData = dedupeProductionCredits(
    (data?.credits ?? [])
      .filter((credit) => productionCreditBelongs(credit, productionId))
      .map((credit) => withCanonicalProduction(credit, productionId))
  );
  if (fromData.length > 0) return fromData;
  const fromSeed = dedupeProductionCredits(
    SEED.credits
      .filter((credit) => productionCreditBelongs(credit, productionId))
      .map((credit) => withCanonicalProduction(credit, productionId))
  );
  if (fromSeed.length > 0) return fromSeed;
  if (canonicalProductionId(productionId) === HOODWINKED_2006_ID) {
    return hoodwinkedCredits(data?.people ?? []);
  }
  return [];
}

/** People named on these credits. Archive records override seed when both exist. */
export function peopleByIds(ids: Iterable<string>, extra: Person[] = []): Person[] {
  const wanted = new Set(ids);
  const map = new Map<string, Person>();
  for (const person of SEED.people) {
    if (wanted.has(person.id)) map.set(person.id, person);
  }
  for (const person of extra) {
    if (wanted.has(person.id)) map.set(person.id, person);
  }
  for (const id of wanted) {
    if (map.has(id)) continue;
    const stub = hoodwinkedPeople.get(id);
    if (stub) map.set(id, stub);
  }
  return [...map.values()];
}

/** Firestore rejects `undefined` — strip before every write */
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

function asFirestoreDoc(data: object): Record<string, unknown> {
  return stripUndefined(data) as Record<string, unknown>;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Persist only local deltas — never the full seed archive.
 * Old haarchion-archive-v* dumps (~1MB+ seed, often several versions)
 * routinely exceeded the ~5MB localStorage quota.
 */
const STORAGE_KEY = "haarchion-overlay-v24";
/** Background cloud sync — keep short so the UI stays responsive */
const FIRESTORE_LOAD_MS = 20_000;
/** The full catalog is ~40MB JSON; a 20s cap was dropping it and leaving placeholder roles. */
const ARCHIVE_API_MS = 120_000;
const CLOUD_SAVE_MS = 20_000;
let firestoreSyncInFlight = false;
let archiveSyncToken = 0;
let storageBootstrapped = false;

/** In-memory cache — one Firestore/local load shared across navigation */
let memoryCache: { data: ArchiveData; at: number } | null = null;
/** Normalized seed baseline for overlay diffing (lazy) */
let seedBaseline: ArchiveData | null = null;
const MEMORY_TTL_MS = 5 * 60_000;

type LocalOverlay = {
  v: 1;
  people: Person[];
  productions: Production[];
  credits: Credit[];
  contributions: Contribution[];
  removedPersonIds: string[];
  removedProductionIds: string[];
  removedCreditKeys: string[];
};

export function invalidateArchiveCache() {
  // Keep the catalog already in memory. Nulling it made a refresh replace a
  // just-approved production with the stale cached snapshot, so search missed it.
  if (memoryCache) memoryCache.at = 0;
}

function firebaseErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    return String((error as { code: unknown }).code || "");
  }
  return "";
}

export function cloudSaveErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || "");
  const code = firebaseErrorCode(error);
  const permissionDenied =
    code === "permission-denied" ||
    code === "storage/unauthorized" ||
    code === "storage/unauthenticated" ||
    /permission|insufficient|Missing or insufficient|unauthorized|unauthenticated/i.test(
      raw
    );

  if (permissionDenied) {
    // Client session exists but Firestore/Storage still rejected the write —
    // usually undeployed rules, not a missing Google login.
    if (getSignedInUid()) {
      return "אין הרשאה לשמירה בענן למרות שהחשבון מחובר. התנתקו, התחברו מחדש עם Google, ונסו שוב. אם זה נמשך — פרסמו את כללי Firestore/Storage מהפרויקט (firebase deploy --only firestore:rules,storage).";
    }
    return "אין הרשאה לשמירה בענן — התחברו עם Google ונסו שוב.";
  }
  if (/not signed in|יש להתחבר/i.test(raw)) {
    return "יש להתחבר עם Google לפני שמירה לענן.";
  }
  if (/timed out|timeout|בעיית רשת/i.test(raw)) {
    return "השמירה לענן נכשלה בגלל timeout. בדקו חיבור לאינטרנט.";
  }
  if (/בעיה בהעלאה לענן|העלאת תמונה|Storage/i.test(raw)) {
    return `העלאת התמונה לענן נכשלה — השינוי נשמר רק במחשב הזה. ${raw}`.trim();
  }
  return `השמירה לענן נכשלה — השינוי נשמר רק במחשב הזה. ${raw}`.trim();
}

async function requireCloudAuth(): Promise<string> {
  const uid = await ensureFirebaseSignedIn();
  if (!uid) {
    throw new Error("יש להתחבר עם Google לפני שמירה לענן.");
  }
  return uid;
}

function cloneSeed(): ArchiveData {
  return structuredClone(SEED);
}

async function commitBatches(
  db: NonNullable<ReturnType<typeof getFirebaseDb>>,
  ops: { path: string; id: string; data: object }[]
) {
  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      batch.set(doc(db, op.path, op.id), asFirestoreDoc(op.data));
    }
    await batch.commit();
  }
}

/** Hebrew-only ids break Next.js routes — migrate to ASCII slugs. */
function migrateIds(data: ArchiveData): ArchiveData {
  const idMap = new Map<string, string>();
  const people = data.people.map((person) => {
    if (/[a-z0-9]/i.test(person.id)) return person;
    const nextId = makeSlug(person.nameOriginal || person.name || person.id);
    if (nextId !== person.id) idMap.set(person.id, nextId);
    return { ...person, id: nextId };
  });

  const productions = data.productions.map((production) => {
    if (/[a-z0-9]/i.test(production.id)) return production;
    const nextId = makeSlug(production.originalTitle || production.title || production.id);
    if (nextId !== production.id) idMap.set(production.id, nextId);
    return { ...production, id: nextId };
  });

  if (idMap.size === 0) return data;

  const mapId = (id: string) => idMap.get(id) || id;

  return {
    people,
    productions,
    credits: data.credits.map((c) => ({
      ...c,
      personId: mapId(c.personId),
      productionId: mapId(c.productionId),
    })),
    contributions: (data.contributions || []).map((c) => ({
      ...c,
      entityId: mapId(c.entityId),
    })),
  };
}

function mergeWithSeed(data: ArchiveData): ArchiveData {
  const peopleMap = new Map(data.people.map((p) => [p.id, p]));
  for (const seed of SEED.people) {
    const existing = peopleMap.get(seed.id);
    if (!existing) {
      peopleMap.set(seed.id, seed);
      continue;
    }
    if (seed.ishimClassic) {
      peopleMap.set(seed.id, {
        ...existing,
        ...seed,
        imageUrl: existing.imageUrl || seed.imageUrl,
        createdAt: existing.createdAt || seed.createdAt,
      });
      continue;
    }
    // Existing entry: fill gaps / prefer richer seed fields (Wikipedia enrich)
    peopleMap.set(seed.id, {
      ...existing,
      name: existing.name || seed.name,
      nameOriginal: existing.nameOriginal || seed.nameOriginal,
      birthDate: existing.birthDate || seed.birthDate,
      deathDate: existing.deathDate || seed.deathDate,
      wikipediaUrl: existing.wikipediaUrl || seed.wikipediaUrl,
      nicknames:
        existing.nicknames?.length
          ? [
              ...existing.nicknames,
              ...(seed.nicknames || []).filter(
                (n) =>
                  !existing.nicknames!.some(
                    (e) => e.trim().toLowerCase() === n.trim().toLowerCase()
                  )
              ),
            ]
          : seed.nicknames || [],
      tags:
        existing.tags?.length
          ? [
              ...existing.tags,
              ...(seed.tags || []).filter(
                (t) =>
                  !existing.tags!.some(
                    (e) => e.trim().toLowerCase() === t.trim().toLowerCase()
                  )
              ),
            ]
          : seed.tags || [],
      activities: [
        ...new Set([...(existing.activities || []), ...(seed.activities || [])]),
      ],
      bio:
        (seed.bio?.length || 0) > (existing.bio?.length || 0)
          ? seed.bio
          : existing.bio || seed.bio,
      imageUrl:
        !existing.imageUrl || existing.imageUrl.includes("image/svg")
          ? seed.imageUrl || existing.imageUrl
          : existing.imageUrl || seed.imageUrl,
      updatedAt:
        (seed.bio?.length || 0) > (existing.bio?.length || 0) ||
        (!existing.birthDate && seed.birthDate) ||
        (!existing.wikipediaUrl && seed.wikipediaUrl)
          ? new Date().toISOString()
          : existing.updatedAt,
    });
  }

  // Also match seed people by Hebrew name when ids differ (update the kept record)
  const byName = new Map<string, string>();
  for (const p of peopleMap.values()) {
    const key = normalizePersonName(p.name);
    if (key && !byName.has(key)) byName.set(key, p.id);
  }
  for (const seed of SEED.people) {
    const key = normalizePersonName(seed.name);
    const existingId = byName.get(key);
    if (!existingId || existingId === seed.id) continue;
    const existing = peopleMap.get(existingId);
    if (!existing) continue;
    peopleMap.set(existingId, {
      ...existing,
      nameOriginal: existing.nameOriginal || seed.nameOriginal,
      birthDate: existing.birthDate || seed.birthDate,
      deathDate: existing.deathDate || seed.deathDate,
      wikipediaUrl: existing.wikipediaUrl || seed.wikipediaUrl,
      nicknames:
        existing.nicknames?.length
          ? existing.nicknames
          : seed.nicknames || [],
      bio:
        (seed.bio?.length || 0) > (existing.bio?.length || 0)
          ? seed.bio
          : existing.bio || seed.bio,
      imageUrl: existing.imageUrl || seed.imageUrl,
      activities: [
        ...new Set([...(existing.activities || []), ...(seed.activities || [])]),
      ],
    });
  }

  const prodMap = new Map(data.productions.map((p) => [p.id, p]));
  for (const seed of SEED.productions) {
    const existing = prodMap.get(seed.id);
    if (!existing) {
      prodMap.set(seed.id, seed);
      continue;
    }
    if (seed.ishimClassic) {
      prodMap.set(seed.id, {
        ...existing,
        ...seed,
        imageUrl: existing.imageUrl || seed.imageUrl,
        createdAt: existing.createdAt || seed.createdAt,
      });
      continue;
    }
    prodMap.set(seed.id, {
      ...existing,
      originalTitle: existing.originalTitle || seed.originalTitle,
      endYear: existing.endYear ?? seed.endYear,
      airStatus: existing.airStatus ?? seed.airStatus,
      channel: existing.channel || seed.channel,
      studio: existing.studio || seed.studio,
      dubbingStudio: existing.dubbingStudio || seed.dubbingStudio,
      summary:
        (seed.summary?.length || 0) > (existing.summary?.length || 0)
          ? seed.summary
          : existing.summary || seed.summary,
      genres: existing.genres?.length
        ? [
            ...existing.genres,
            ...(seed.genres || []).filter((g) => !existing.genres.includes(g)),
          ]
        : seed.genres || [],
      imageUrl: existing.imageUrl || seed.imageUrl,
    });
  }

  const creditKey = creditDedupeKey;
  const creditMap = new Map(data.credits.map((c) => [creditKey(c), c]));

  const classicProductionIds = new Set(
    SEED.productions.filter((p) => p.ishimClassic).map((p) => p.id)
  );
  for (const prodId of classicProductionIds) {
    for (const [k, c] of [...creditMap.entries()]) {
      if (c.productionId === prodId) creditMap.delete(k);
    }
    for (const c of SEED.credits.filter((item) => item.productionId === prodId)) {
      creditMap.set(creditKey(c), c);
    }
  }

  for (const c of SEED.credits) {
    if (classicProductionIds.has(c.productionId)) continue;
    const k = creditKey(c);
    const existing = creditMap.get(k);
    if (!existing) creditMap.set(k, c);
    else if (!existing.characterName && c.characterName) creditMap.set(k, c);
    else if (c.heading || c.year || c.endYear) {
      creditMap.set(k, {
        ...existing,
        characterName: existing.characterName || c.characterName,
        heading: existing.heading || c.heading,
        year: existing.year ?? c.year,
        endYear: existing.endYear ?? c.endYear,
      });
    }
  }

  const orderedCredits: Credit[] = [];
  const seenCreditKeys = new Set<string>();
  for (const seedCredit of SEED.credits) {
    const k = creditKey(seedCredit);
    const merged = creditMap.get(k);
    if (!merged || seenCreditKeys.has(k)) continue;
    seenCreditKeys.add(k);
    orderedCredits.push(merged);
  }
  for (const credit of creditMap.values()) {
    const k = creditKey(credit);
    if (seenCreditKeys.has(k)) continue;
    seenCreditKeys.add(k);
    orderedCredits.push(credit);
  }

  return {
    people: [...peopleMap.values()],
    productions: [...prodMap.values()],
    credits: orderedCredits,
    contributions: data.contributions || [],
  };
}

function stampArchiveCredits(data: ArchiveData): ArchiveData {
  return {
    ...data,
    credits: stampBillingOrders(data.credits, SEED.credits),
  };
}

/** Shared by server cache loaders (`archive-server`) and client `loadArchive`. */
export function normalizeArchiveData(data: ArchiveData): ArchiveData {
  return normalize(data);
}

/** Normalized seed baseline (no localStorage) — safe on server. */
export function seedArchiveBaseline(): ArchiveData {
  return normalize(cloneSeed());
}

function normalize(data: ArchiveData): ArchiveData {
  return applyIshimHopCast(
    applyIshimPersonPatches(
    ensureDiscographyProductions(
      ensureFilmographies(
        stampArchiveCredits(
        dedupeArchive(
          (() => {
            const merged = mergeWithSeed(
              migrateIds({
              people: applyPeopleEnrichment(
                (data.people || []).map((p) => ({
                  ...p,
                  nicknames: p.nicknames || [],
                  tags: [...new Set(p.tags || [])],
                  activities: [...new Set(p.activities || [])],
                  discography: p.discography || [],
                  imageUrl: normalizeImageUrl(
                    p.imageUrl,
                    p.name,
                    p.nameOriginal,
                    "person",
                    p.id
                  ),
                }))
              ),
              productions: (data.productions || []).map((p) => ({
                ...p,
                imageUrl: normalizeImageUrl(
                  p.imageUrl,
                  p.title,
                  p.originalTitle,
                  p.kind === "performance" || p.kind === "cassette"
                    ? "album"
                    : "film",
                  p.id
                ),
              })),
              credits: data.credits || [],
              contributions: data.contributions || [],
            })
          );
          return {
            ...merged,
            productions: applyDubbingStudios(merged.productions),
          };
        })()
        )
      )
    )
    )
  )
  );
}

function creditKeyOf(c: Credit): string {
  return `${c.productionId}_${c.personId}_${c.role}`;
}

function emptyOverlay(): LocalOverlay {
  return {
    v: 1,
    people: [],
    productions: [],
    credits: [],
    contributions: [],
    removedPersonIds: [],
    removedProductionIds: [],
    removedCreditKeys: [],
  };
}

function isEmptyOverlay(o: LocalOverlay): boolean {
  return (
    o.people.length === 0 &&
    o.productions.length === 0 &&
    o.credits.length === 0 &&
    (o.contributions?.length || 0) === 0 &&
    o.removedPersonIds.length === 0 &&
    o.removedProductionIds.length === 0 &&
    o.removedCreditKeys.length === 0
  );
}

function getSeedBaseline(): ArchiveData {
  if (!seedBaseline) seedBaseline = normalize(cloneSeed());
  return seedBaseline;
}

/** Classic ishim scrape lives on the server only — client uses lean seed + /api/archive. */
function overlayBaseline(): ArchiveData {
  return getSeedBaseline();
}

function samePerson(a: Person | undefined, b: Person): boolean {
  if (!a) return false;
  if (a === b) return true;
  return (
    a.name === b.name &&
    a.bio === b.bio &&
    a.birthDate === b.birthDate &&
    a.deathDate === b.deathDate &&
    a.imageUrl === b.imageUrl &&
    a.updatedAt === b.updatedAt
  );
}

function sameProduction(a: Production | undefined, b: Production): boolean {
  if (!a) return false;
  if (a === b) return true;
  return (
    a.title === b.title &&
    a.year === b.year &&
    a.kind === b.kind &&
    a.summary === b.summary &&
    a.imageUrl === b.imageUrl &&
    (a.airStatus || undefined) === (b.airStatus || undefined) &&
    a.updatedAt === b.updatedAt
  );
}

function sameCredit(a: Credit | undefined, b: Credit): boolean {
  if (!a) return false;
  if (a === b) return true;
  return (
    a.personId === b.personId &&
    a.productionId === b.productionId &&
    a.role === b.role &&
    (a.year || undefined) === (b.year || undefined) &&
    (a.characterName || "") === (b.characterName || "")
  );
}

/** Diff full archive against normalized seed — only mutations / extras. */
function extractOverlay(data: ArchiveData): LocalOverlay {
  const baseline = overlayBaseline();
  const seedPeople = new Map(baseline.people.map((p) => [p.id, p]));
  const seedProds = new Map(baseline.productions.map((p) => [p.id, p]));
  const seedCredits = new Map(baseline.credits.map((c) => [creditKeyOf(c), c]));
  const dataPeople = new Map(data.people.map((p) => [p.id, p]));
  const dataProds = new Map(data.productions.map((p) => [p.id, p]));
  const dataCredits = new Map(data.credits.map((c) => [creditKeyOf(c), c]));

  return {
    v: 1,
    people: data.people.filter((p) => !samePerson(seedPeople.get(p.id), p)),
    productions: data.productions.filter(
      (p) => !sameProduction(seedProds.get(p.id), p)
    ),
    credits: data.credits.filter(
      (c) => !sameCredit(seedCredits.get(creditKeyOf(c)), c)
    ),
    contributions: data.contributions || [],
    removedPersonIds: [...seedPeople.keys()].filter(
      (id) => !dataPeople.has(id) && !seedPeople.get(id)?.ishimClassic
    ),
    removedProductionIds: [...seedProds.keys()].filter(
      (id) => !dataProds.has(id) && !seedProds.get(id)?.ishimClassic
    ),
    removedCreditKeys: [...seedCredits.keys()].filter((k) => {
      if (dataCredits.has(k)) return false;
      const credit = seedCredits.get(k);
      const production = credit
        ? seedProds.get(credit.productionId)
        : undefined;
      return !production?.ishimClassic;
    }),
  };
}

/** Rebuild archive from seed + slim overlay. */
function archiveFromOverlay(overlay: LocalOverlay | null): ArchiveData {
  let data = normalize({
    people: overlay?.people || [],
    productions: overlay?.productions || [],
    credits: overlay?.credits || [],
    contributions: overlay?.contributions || [],
  });

  if (!overlay || isEmptyOverlay(overlay)) return data;

  const classicProductionIds = new Set(
    SEED.productions.filter((p) => p.ishimClassic).map((p) => p.id)
  );
  const classicPersonIds = new Set(
    SEED.people.filter((p) => p.ishimClassic).map((p) => p.id)
  );

  // User / remote overrides must win over mergeWithSeed gap-filling
  if (overlay.people.length) {
    const map = new Map(data.people.map((p) => [p.id, p]));
    for (const p of overlay.people) {
      if (classicPersonIds.has(p.id)) continue;
      map.set(p.id, p);
    }
    data = { ...data, people: [...map.values()] };
  }

  if (overlay.productions.length) {
    const map = new Map(data.productions.map((p) => [p.id, p]));
    for (const p of overlay.productions) {
      if (classicProductionIds.has(p.id)) continue;
      map.set(p.id, p);
    }
    data = { ...data, productions: [...map.values()] };
  }
  if (overlay.credits.length) {
    const map = new Map(data.credits.map((c) => [creditKeyOf(c), c]));
    for (const c of overlay.credits) {
      if (classicProductionIds.has(c.productionId)) continue;
      if (classicPersonIds.has(c.personId)) continue;
      map.set(creditKeyOf(c), c);
    }
    data = { ...data, credits: [...map.values()] };
  }

  const removedPeople = new Set(
    overlay.removedPersonIds.filter((id) => !classicPersonIds.has(id))
  );
  const removedProds = new Set(
    overlay.removedProductionIds.filter((id) => !classicProductionIds.has(id))
  );
  const removedCredits = new Set(overlay.removedCreditKeys);

  return applyIshimPersonPatches({
    people: data.people.filter((p) => !removedPeople.has(p.id)),
    productions: data.productions.filter((p) => !removedProds.has(p.id)),
    credits: data.credits.filter(
      (c) =>
        classicProductionIds.has(c.productionId) ||
        !removedCredits.has(creditKeyOf(c))
    ),
    contributions: overlay.contributions || [],
  });
}

function isLegacyArchiveKey(key: string): boolean {
  return (
    key.startsWith("haarchion-archive-v") ||
    (key.startsWith("haarchion-overlay-v") && key !== STORAGE_KEY)
  );
}

/** Free quota taken by old full-archive dumps (v19–v23 etc.). */
function purgeObsoleteStorageKeys() {
  if (typeof window === "undefined") return;
  const toRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && isLegacyArchiveKey(key)) toRemove.push(key);
  }
  for (const key of toRemove) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

function tryParseOverlay(raw: string): LocalOverlay | null {
  try {
    const parsed = JSON.parse(raw) as LocalOverlay | ArchiveData;
    if (
      parsed &&
      typeof parsed === "object" &&
      "v" in parsed &&
      (parsed as LocalOverlay).v === 1 &&
      Array.isArray((parsed as LocalOverlay).people)
    ) {
      const o = parsed as LocalOverlay;
      return {
        ...emptyOverlay(),
        ...o,
        contributions: o.contributions || [],
        removedPersonIds: o.removedPersonIds || [],
        removedProductionIds: o.removedProductionIds || [],
        removedCreditKeys: o.removedCreditKeys || [],
      };
    }
    // Legacy full ArchiveData blob → slim delta
    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as ArchiveData).people) &&
      Array.isArray((parsed as ArchiveData).productions)
    ) {
      return extractOverlay(normalize(parsed as ArchiveData));
    }
  } catch {
    /* ignore */
  }
  return null;
}

function readLegacyOverlay(): LocalOverlay | null {
  if (typeof window === "undefined") return null;
  const candidates: { key: string; ver: number }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith("haarchion-archive-v")) continue;
    if (key.includes("normalized")) continue;
    const ver = Number(key.replace(/^haarchion-archive-v/, "").split("-")[0]);
    if (!Number.isNaN(ver)) candidates.push({ key, ver });
  }
  candidates.sort((a, b) => b.ver - a.ver);
  for (const { key } of candidates) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const overlay = tryParseOverlay(raw);
      if (overlay && !isEmptyOverlay(overlay)) return overlay;
    } catch {
      /* try next */
    }
  }
  return null;
}

function persistOverlay(overlay: LocalOverlay): boolean {
  if (typeof window === "undefined") return true;
  if (isEmptyOverlay(overlay)) {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    return true;
  }
  const payload = JSON.stringify(overlay);
  const write = () => localStorage.setItem(STORAGE_KEY, payload);
  try {
    write();
    return true;
  } catch {
    purgeObsoleteStorageKeys();
    try {
      write();
      return true;
    } catch {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
      return false;
    }
  }
}

function bootstrapStorage(): LocalOverlay | null {
  if (typeof window === "undefined") return null;
  if (storageBootstrapped) {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? tryParseOverlay(raw) : null;
  }
  storageBootstrapped = true;

  const currentRaw = localStorage.getItem(STORAGE_KEY);
  let overlay = currentRaw ? tryParseOverlay(currentRaw) : null;
  if (!overlay || isEmptyOverlay(overlay)) {
    const legacy = readLegacyOverlay();
    if (legacy && !isEmptyOverlay(legacy)) overlay = legacy;
  }

  purgeObsoleteStorageKeys();

  if (overlay && !isEmptyOverlay(overlay)) {
    persistOverlay(overlay);
    return overlay;
  }
  return null;
}

function readLocal(): ArchiveData {
  if (typeof window === "undefined") return structuredClone(getSeedBaseline());
  try {
    return archiveFromOverlay(bootstrapStorage());
  } catch (error) {
    console.warn("Local archive read failed — using seed", error);
    try {
      purgeObsoleteStorageKeys();
    } catch {
      /* ignore */
    }
    return structuredClone(getSeedBaseline());
  }
}

function writeLocal(data: ArchiveData) {
  if (typeof window === "undefined") return;
  memoryCache = { data, at: Date.now() };
  const overlay = extractOverlay(data);
  if (persistOverlay(overlay)) return;
  // Keep working in-memory; never throw QuotaExceededError to the UI
  console.warn(
    "localStorage quota exceeded — archive kept in memory only for this session"
  );
}

/** Change-request docs are stored in `contributions` so they sync to the admin. */
function isModerationContribution(
  c: Contribution & { isChangeRequest?: boolean }
): boolean {
  return Boolean(c.isChangeRequest) || (typeof c.id === "string" && c.id.startsWith("cr-"));
}

function pushContribution(
  data: ArchiveData,
  entry: Omit<Contribution, "id">
): ArchiveData {
  const contribution: Contribution = {
    ...entry,
    id: `${entry.userId}-${entry.entityType}-${entry.entityId}-${entry.at}`,
  };
  return {
    ...data,
    contributions: [contribution, ...(data.contributions || [])].slice(0, 500),
  };
}

async function readFirestoreArchive(): Promise<ArchiveData> {
  const db = getFirebaseDb();
  if (!db) return normalize(cloneSeed());

  const [peopleSnap, productionsSnap, creditsSnap, contributionsSnap] =
    await Promise.all([
      getDocs(collection(db, "people")),
      getDocs(collection(db, "productions")),
      getDocs(collection(db, "credits")),
      getDocs(collection(db, "contributions")),
    ]);

  // Always merge onto seed so cloud-only user entries appear on every device
  return normalize({
    people: peopleSnap.docs.map((d) => d.data() as Person),
    productions: productionsSnap.docs.map((d) => d.data() as Production),
    credits: creditsSnap.docs.map((d) => d.data() as Credit),
    contributions: contributionsSnap.docs
      .map((d) => d.data() as Contribution)
      .filter((c) => !isModerationContribution(c)),
  });
}

/** Prefer the version with the later updatedAt (collaborative edits) */
function preferNewer<T extends { updatedAt?: string; id: string }>(
  a: T,
  b: T
): T {
  const at = a.updatedAt || "";
  const bt = b.updatedAt || "";
  if (bt > at) return b;
  if (at > bt) return a;
  return b; // tie: prefer remote/incoming
}

/** Merge local + remote; remote catalog is base, local fills/overrides without wiping content/images. */
function mergeArchives(local: ArchiveData, remote: ArchiveData): ArchiveData {
  // Start from remote (/api/archive = full ishim seed + Firestore) so lean local
  // cannot drop classic people/credits that only exist on the server.
  const people = new Map(remote.people.map((p) => [p.id, p]));
  for (const p of local.people) {
    const existing = people.get(p.id);
    if (!existing) {
      people.set(p.id, p);
      continue;
    }
    const newer = preferNewer(existing, p);
    // Field-level merge: keep richer prose/credits metadata + any imageUrl.
    people.set(
      p.id,
      newer === p
        ? mergePersonRecords(existing, p)
        : mergePersonRecords(p, existing)
    );
  }

  const productions = new Map(remote.productions.map((p) => [p.id, p]));
  for (const p of local.productions) {
    const existing = productions.get(p.id);
    if (!existing) {
      productions.set(p.id, p);
      continue;
    }
    const newer = preferNewer(existing, p);
    productions.set(
      p.id,
      newer === p
        ? mergeProductionRecords(existing, p)
        : mergeProductionRecords(p, existing)
    );
  }

  const creditKey = creditPersonProdRoleKey;
  const peopleById = new Map(remote.people.map((p) => [p.id, p]));
  for (const p of local.people) {
    if (!peopleById.has(p.id)) peopleById.set(p.id, p);
  }
  const sameNamedCredit = (c: Credit) => {
    const name = normalizePersonName(peopleById.get(c.personId)?.name || "");
    if (!name) return "";
    return `${c.productionId}|${name}|${c.role}|${normalizePersonName(c.characterName || "")}|${c.year || ""}|${c.endYear || ""}`;
  };
  const credits = new Map<string, Credit>();
  const namedCredits = new Set<string>();
  for (const c of remote.credits) {
    const k = creditKey(c);
    const existing = credits.get(k);
    credits.set(
      k,
      existing
        ? preferCreditCharacter(existing, c, peopleById.get(c.personId)?.name)
        : c
    );
    const named = sameNamedCredit(c);
    if (named) namedCredits.add(named);
  }
  for (const c of local.credits) {
    if (
      FILMOGRAPHY_FILLER_IDS.has(c.productionId) &&
      !c.characterName?.trim() &&
      !c.heading?.trim()
    ) {
      continue;
    }
    const named = sameNamedCredit(c);
    if (named && namedCredits.has(named)) continue;
    const k = creditKey(c);
    const existing = credits.get(k);
    if (!existing) {
      credits.set(k, c);
      if (named) namedCredits.add(named);
    } else {
      credits.set(
        k,
        preferCreditCharacter(existing, c, peopleById.get(c.personId)?.name)
      );
    }
  }

  const contributions = new Map(
    (remote.contributions || [])
      .filter((c) => !isModerationContribution(c))
      .map((c) => [c.id, c])
  );
  for (const c of local.contributions || []) {
    if (!isModerationContribution(c)) contributions.set(c.id, c);
  }

  // Remote from /api/archive is already normalized (full ishim seed).
  // Do not re-run normalize() here — it freezes the browser on ~17k people.
  return applyCatalogFixes({
    people: [...people.values()],
    productions: [...productions.values()],
    credits: [...credits.values()],
    contributions: [...contributions.values()],
  });
}

/** Memory only — opening a page must never write the full archive to disk. */
function cacheLocally(data: ArchiveData) {
  memoryCache = { data, at: Date.now() };
}

function fallbackArchive(): ArchiveData {
  if (typeof window !== "undefined") {
    try {
      return readLocal();
    } catch {
      return structuredClone(getSeedBaseline());
    }
  }
  return structuredClone(getSeedBaseline());
}

/**
 * Prefer CDN-cached `/api/archive` (server `unstable_cache`) over four browser
 * Firestore getDocs. Falls back to direct client reads if the API is unavailable.
 */
async function fetchCachedArchiveFromApi(
  force: boolean
): Promise<ArchiveData | null> {
  if (typeof window === "undefined") return null;
  try {
    const url = force
      ? "/api/archive?fresh=1&catalog=25"
      : "/api/archive?catalog=25";
    const res = await withTimeout(
      fetch(url, {
        cache: force ? "no-store" : "default",
        headers: { Accept: "application/json" },
      }),
      ARCHIVE_API_MS,
      "Archive API"
    );
    if (!res.ok) return null;
    const json = (await res.json()) as ArchiveData;
    if (!json || !Array.isArray(json.people) || !Array.isArray(json.productions)) {
      return null;
    }
    // Server already normalized the full catalog — do not re-normalize in the browser.
    return json;
  } catch {
    return null;
  }
}

function applyRemoteArchive(
  token: number,
  remote: ArchiveData,
  fallback: ArchiveData,
  onRemote?: (data: ArchiveData) => void
) {
  if (token !== archiveSyncToken) return;
  const base = memoryCache?.data ?? fallback;
  const merged = mergeArchives(base, remote);
  cacheLocally(merged);
  onRemote?.(merged);
}

export async function loadArchive(
  force = false,
  opts?: { onRemote?: (data: ArchiveData) => void }
): Promise<ArchiveData> {
  if (
    !force &&
    memoryCache &&
    Date.now() - memoryCache.at < MEMORY_TTL_MS
  ) {
    return memoryCache.data;
  }

  // Prefer the catalog already in memory (includes a production just approved).
  // Falling back to the lean seed must not wipe that copy.
  const local = memoryCache?.data ?? fallbackArchive();
  if (!memoryCache) cacheLocally(local);

  const startSync = force || !firestoreSyncInFlight;
  if (startSync && typeof window !== "undefined") {
    const token = ++archiveSyncToken;
    firestoreSyncInFlight = true;
    void (async () => {
      try {
        const remote = isFirebaseConfigured()
          ? ((await fetchCachedArchiveFromApi(force)) ??
            (await withTimeout(
              readFirestoreArchive(),
              FIRESTORE_LOAD_MS,
              "Firestore load"
            )))
          : await fetchCachedArchiveFromApi(force);
        if (remote) applyRemoteArchive(token, remote, local, opts?.onRemote);
      } catch (error) {
        console.warn("Archive sync failed — using local/seed data", error);
      } finally {
        if (token === archiveSyncToken) firestoreSyncInFlight = false;
      }
    })();
  }

  return local;
}

export async function getPerson(id: string): Promise<Person | undefined> {
  if (isFirebaseConfigured()) {
    const db = getFirebaseDb();
    if (db) {
      try {
        const snap = await getDoc(doc(db, "people", id));
        if (snap.exists()) return snap.data() as Person;
      } catch {
        /* fall through */
      }
    }
  }
  return readLocal().people.find((p) => p.id === id);
}

export async function getProduction(
  id: string
): Promise<Production | undefined> {
  if (isFirebaseConfigured()) {
    const db = getFirebaseDb();
    if (db) {
      try {
        const snap = await getDoc(doc(db, "productions", id));
        if (snap.exists()) return snap.data() as Production;
      } catch {
        /* fall through */
      }
    }
  }
  return readLocal().productions.find((p) => p.id === id);
}

/** Titles/names saved after the catalog snapshot — search uses this directly. */
export async function searchCloudCatalog(term: string): Promise<{
  people: Person[];
  productions: Production[];
}> {
  const q = term.trim();
  const empty = { people: [] as Person[], productions: [] as Production[] };
  if (q.length < 2 || !isFirebaseConfigured()) return empty;
  const db = getFirebaseDb();
  if (!db) return empty;
  const end = `${q}\uf8ff`;
  try {
    const [peopleSnap, productionsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, "people"),
          where("name", ">=", q),
          where("name", "<=", end),
          limit(15)
        )
      ),
      getDocs(
        query(
          collection(db, "productions"),
          where("title", ">=", q),
          where("title", "<=", end),
          limit(15)
        )
      ),
    ]);
    return {
      people: peopleSnap.docs.map((row) => {
        const person = row.data() as Person;
        return {
          ...person,
          id: person.id || row.id,
          nicknames: person.nicknames || [],
          tags: person.tags || [],
          activities: person.activities || [],
          bio: person.bio || "",
        };
      }),
      productions: productionsSnap.docs.map((row) => {
        const production = row.data() as Production;
        return {
          ...production,
          id: production.id || row.id,
          genres: production.genres || [],
          summary: production.summary || "",
          title: production.title || "",
        };
      }),
    };
  } catch (error) {
    console.warn("cloud catalog search failed", error);
    return empty;
  }
}

export async function savePerson(
  person: Person,
  meta?: {
    userId?: string;
    userName?: string;
    isNew?: boolean;
    /** סימוכין — מקור העדכון */
    citation?: string;
    sourceNote?: string;
  }
): Promise<void> {
  const archive = memoryCache?.data ?? (typeof window !== "undefined" ? readLocal() : normalize(cloneSeed()));
  if (meta?.isNew) {
    const nameKey = normalizePersonName(person.name);
    const duplicate = archive.people.find(
      (p) => p.id !== person.id && normalizePersonName(p.name) === nameKey
    );
    if (duplicate) {
      throw new Error(
        `האישיות "${duplicate.name}" כבר קיימת בארכיון. ערכו את הערך הקיים במקום ליצור כפילות.`
      );
    }
  }

  let toSave = person;

  // Always persist locally first so edits never depend on Firestore being healthy
  let data =
    typeof window !== "undefined" ? readLocal() : normalize(cloneSeed());
  if (memoryCache?.data) data = structuredClone(memoryCache.data);
  const idx = data.people.findIndex((p) => p.id === toSave.id);
  const isNew = idx < 0;
  if (idx >= 0) data.people[idx] = toSave;
  else data.people.push(toSave);
  const personCitation =
    meta?.citation?.trim() ||
    meta?.sourceNote?.trim() ||
    person.sourceNote?.trim() ||
    undefined;
  if (meta?.userId) {
    data = pushContribution(data, {
      userId: meta.userId,
      userName: meta.userName,
      entityType: "person",
      entityId: toSave.id,
      entityTitle: toSave.name,
      action: (meta.isNew ?? isNew) ? "create" : "update",
      at: toSave.updatedAt,
      citation: personCitation,
      sourceNote: personCitation,
    });
  }
  writeLocal(data);
  memoryCache = { data, at: Date.now() };

  if (!isFirebaseConfigured()) return;

  try {
    await requireCloudAuth();
    const db = getFirebaseDb();
    if (!db) throw new Error("Firebase is not available");

    let cloudImageUrl = person.imageUrl;
    let omitImageFromCloud = false;
    try {
      cloudImageUrl = await withTimeout(
        ensureCloudImageUrl(person.imageUrl, `people/${person.id}.jpg`),
        CLOUD_SAVE_MS,
        "upload person image"
      );
    } catch (uploadErr) {
      // Don't block Firestore text sync if Storage rejects the image.
      if (person.imageUrl?.startsWith("data:")) {
        omitImageFromCloud = true;
        console.warn("person image upload failed", uploadErr);
      } else {
        throw uploadErr;
      }
    }
    toSave =
      omitImageFromCloud || cloudImageUrl === person.imageUrl
        ? person
        : { ...person, imageUrl: cloudImageUrl };
    if (toSave !== person) {
      const i = data.people.findIndex((p) => p.id === toSave.id);
      if (i >= 0) data.people[i] = toSave;
      writeLocal(data);
      memoryCache = { data, at: Date.now() };
    }

    const cloudPerson = omitImageFromCloud
      ? (() => {
          const { imageUrl: _omit, ...rest } = toSave;
          return rest;
        })()
      : toSave;

    await withTimeout(
      setDoc(doc(db, "people", toSave.id), asFirestoreDoc(cloudPerson), {
        merge: true,
      }),
      CLOUD_SAVE_MS,
      "save person"
    );

    if (meta?.userId) {
      const contribution: Contribution = {
        id: `${meta.userId}-person-${toSave.id}-${toSave.updatedAt}`,
        userId: meta.userId,
        userName: meta.userName,
        entityType: "person",
        entityId: toSave.id,
        entityTitle: toSave.name,
        action: meta.isNew ? "create" : "update",
        at: toSave.updatedAt,
        citation: personCitation,
        sourceNote: personCitation,
      };
      await withTimeout(
        setDoc(
          doc(db, "contributions", contribution.id),
          asFirestoreDoc(contribution as unknown as Record<string, unknown>)
        ),
        CLOUD_SAVE_MS,
        "save contribution"
      );
    }
  } catch (error) {
    throw new Error(cloudSaveErrorMessage(error));
  }
}

export async function saveProduction(
  production: Production,
  meta?: {
    userId?: string;
    userName?: string;
    isNew?: boolean;
    /** סימוכין — מקור העדכון */
    citation?: string;
    sourceNote?: string;
  }
): Promise<void> {
  let toSave = production;

  let data =
    typeof window !== "undefined" ? readLocal() : normalize(cloneSeed());
  if (memoryCache?.data) data = structuredClone(memoryCache.data);
  const idx = data.productions.findIndex((p) => p.id === toSave.id);
  const isNew = idx < 0;
  if (idx >= 0) data.productions[idx] = toSave;
  else data.productions.push(toSave);
  const productionCitation =
    meta?.citation?.trim() ||
    meta?.sourceNote?.trim() ||
    production.sourceNote?.trim() ||
    undefined;
  if (meta?.userId) {
    data = pushContribution(data, {
      userId: meta.userId,
      userName: meta.userName,
      entityType: "production",
      entityId: toSave.id,
      entityTitle: toSave.title,
      action: (meta.isNew ?? isNew) ? "create" : "update",
      at: toSave.updatedAt,
      citation: productionCitation,
      sourceNote: productionCitation,
    });
  }
  writeLocal(data);
  memoryCache = { data, at: Date.now() };

  if (!isFirebaseConfigured()) return;

  try {
    await requireCloudAuth();
    const db = getFirebaseDb();
    if (!db) throw new Error("Firebase is not available");

    let cloudImageUrl = production.imageUrl;
    let omitImageFromCloud = false;
    try {
      cloudImageUrl = await withTimeout(
        ensureCloudImageUrl(
          production.imageUrl,
          `productions/${production.id}.jpg`
        ),
        CLOUD_SAVE_MS,
        "upload production image"
      );
    } catch (uploadErr) {
      if (production.imageUrl?.startsWith("data:")) {
        omitImageFromCloud = true;
        console.warn("production image upload failed", uploadErr);
      } else {
        throw uploadErr;
      }
    }
    toSave =
      omitImageFromCloud || cloudImageUrl === production.imageUrl
        ? production
        : { ...production, imageUrl: cloudImageUrl };
    if (toSave !== production) {
      const i = data.productions.findIndex((p) => p.id === toSave.id);
      if (i >= 0) data.productions[i] = toSave;
      writeLocal(data);
      memoryCache = { data, at: Date.now() };
    }

    const cloudProduction = omitImageFromCloud
      ? (() => {
          const { imageUrl: _omit, ...rest } = toSave;
          return rest;
        })()
      : toSave;

    await withTimeout(
      setDoc(
        doc(db, "productions", toSave.id),
        asFirestoreDoc(cloudProduction),
        { merge: true }
      ),
      CLOUD_SAVE_MS,
      "save production"
    );

    if (meta?.userId) {
      const contribution: Contribution = {
        id: `${meta.userId}-production-${toSave.id}-${toSave.updatedAt}`,
        userId: meta.userId,
        userName: meta.userName,
        entityType: "production",
        entityId: toSave.id,
        entityTitle: toSave.title,
        action: meta.isNew ? "create" : "update",
        at: toSave.updatedAt,
        citation: productionCitation,
        sourceNote: productionCitation,
      };
      await withTimeout(
        setDoc(
          doc(db, "contributions", contribution.id),
          asFirestoreDoc(contribution as unknown as Record<string, unknown>)
        ),
        CLOUD_SAVE_MS,
        "save contribution"
      );
    }
  } catch (error) {
    throw new Error(cloudSaveErrorMessage(error));
  }
}

export async function saveCreditsForProduction(
  productionId: string,
  credits: Credit[],
  meta?: {
    userId?: string;
    userName?: string;
    entityTitle?: string;
    citation?: string;
  }
): Promise<void> {
  if (isFirebaseConfigured()) {
    await requireCloudAuth();
    const db = getFirebaseDb();
    if (!db) throw new Error("Firebase is not available");
    const existing = await getDocs(collection(db, "credits"));
    const batch = writeBatch(db);
    for (const d of existing.docs) {
      const c = d.data() as Credit;
      if (c.productionId === productionId) batch.delete(d.ref);
    }
    for (const credit of credits) {
      const id = `${credit.productionId}_${credit.personId}_${credit.role}`;
      batch.set(doc(db, "credits", id), asFirestoreDoc(credit));
    }
    await batch.commit();
  }

  let data =
    typeof window !== "undefined" ? readLocal() : normalize(cloneSeed());
  if (memoryCache?.data) data = structuredClone(memoryCache.data);
  data.credits = [
    ...data.credits.filter((c) => c.productionId !== productionId),
    ...credits,
  ];
  const creditCitation = meta?.citation?.trim() || undefined;
  const now = new Date().toISOString();
  if (meta?.userId) {
    const title =
      meta.entityTitle ||
      data.productions.find((p) => p.id === productionId)?.title ||
      productionId;
    data = pushContribution(data, {
      userId: meta.userId,
      userName: meta.userName,
      entityType: "production",
      entityId: productionId,
      entityTitle: `${title} — קרדיטים`,
      action: "update",
      at: now,
      citation: creditCitation,
      sourceNote: creditCitation,
    });
    if (isFirebaseConfigured()) {
      const db = getFirebaseDb();
      if (db) {
        const contribution: Contribution = {
          id: `${meta.userId}-production-${productionId}-${now}`,
          userId: meta.userId,
          userName: meta.userName,
          entityType: "production",
          entityId: productionId,
          entityTitle: `${title} — קרדיטים`,
          action: "update",
          at: now,
          citation: creditCitation,
          sourceNote: creditCitation,
        };
        await setDoc(
          doc(db, "contributions", contribution.id),
          asFirestoreDoc(contribution as unknown as Record<string, unknown>)
        );
      }
    }
  }
  writeLocal(data);
  memoryCache = { data, at: Date.now() };
}

export type PersonCategoryCreditInput = {
  activity: ActivityCategory;
  role?: CreditRole;
  title: string;
  year?: number;
  characterName?: string;
};

function currentArchive(): ArchiveData {
  if (memoryCache?.data) return structuredClone(memoryCache.data);
  if (typeof window !== "undefined") return readLocal();
  return normalize(cloneSeed());
}

function findProductionByTitle(
  productions: Production[],
  title: string,
  year?: number
): Production | undefined {
  const needle = normalizePersonName(title);
  const slug = makeSlug(title);
  const matches = productions.filter((p) => {
    if (p.id === slug || makeSlug(p.title) === slug) return true;
    return normalizePersonName(p.title) === needle;
  });
  if (year) {
    const byYear = matches.find((p) => p.year === year);
    if (byYear) return byYear;
  }
  return matches[0];
}

export async function saveCreditsForPerson(
  personId: string,
  credits: Credit[]
): Promise<void> {
  if (isFirebaseConfigured()) {
    await requireCloudAuth();
    const db = getFirebaseDb();
    if (!db) throw new Error("Firebase is not available");
    const existing = await getDocs(collection(db, "credits"));
    const toDelete = existing.docs.filter(
      (d) => (d.data() as Credit).personId === personId
    );
    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of toDelete.slice(i, i + 400)) batch.delete(d.ref);
      await batch.commit();
    }
    for (let i = 0; i < credits.length; i += 400) {
      const batch = writeBatch(db);
      for (const credit of credits.slice(i, i + 400)) {
        const id = `${credit.productionId}_${credit.personId}_${credit.role}`;
        batch.set(doc(db, "credits", id), asFirestoreDoc(credit));
      }
      await batch.commit();
    }
  }

  const data = currentArchive();
  data.credits = [
    ...data.credits.filter((c) => c.personId !== personId),
    ...credits,
  ];
  writeLocal(data);
  memoryCache = { data, at: Date.now() };
}

/** יוצר הפקות חסרות ושומר קרדיטים לפי קטגוריה בדף האישיות */
export async function savePersonCategoryCredits(
  personId: string,
  rows: PersonCategoryCreditInput[],
  editedActivities: ActivityCategory[],
  meta?: { userId?: string; userName?: string }
): Promise<void> {
  const data = currentArchive();
  const now = new Date().toISOString();
  const edited = new Set(editedActivities);
  const nextCredits: Credit[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const title = row.title.trim();
    if (!title) continue;
    const year = row.year && row.year > 0 ? row.year : undefined;
    let production = findProductionByTitle(data.productions, title, year);
    if (!production) {
      let id = makeSlug(title);
      if (data.productions.some((p) => p.id === id)) {
        id = year ? `${id}-${year}` : `${id}-${Date.now().toString(36)}`;
      }
      production = {
        id,
        title,
        year: year || new Date().getFullYear(),
        kind: defaultProductionKind(row.activity),
        summary: "",
        genres: [],
        createdAt: now,
        updatedAt: now,
        createdBy: meta?.userId,
        updatedBy: meta?.userId,
      };
      await saveProduction(production, {
        userId: meta?.userId,
        userName: meta?.userName,
        isNew: true,
      });
      data.productions.push(production);
    }

    const credit: Credit = {
      personId,
      productionId: production.id,
      role: row.role || defaultCreditRole(row.activity),
      characterName: row.characterName?.trim() || undefined,
    };
    const key = `${credit.productionId}_${credit.personId}_${credit.role}`;
    if (seen.has(key)) continue;
    seen.add(key);
    nextCredits.push(credit);
  }

  const kept = data.credits.filter((c) => {
    if (c.personId !== personId) return false;
    const production = data.productions.find((p) => p.id === c.productionId);
    if (!production) return true;
    const bucket = primaryActivityForCredit(
      c.role,
      production.kind,
      editedActivities
    );
    return !edited.has(bucket);
  });

  for (const credit of kept) {
    const key = `${credit.productionId}_${credit.personId}_${credit.role}`;
    if (seen.has(key)) continue;
    seen.add(key);
    nextCredits.push(credit);
  }

  await saveCreditsForPerson(personId, nextCredits);
}

export async function deletePerson(id: string): Promise<void> {
  let data =
    typeof window !== "undefined" ? readLocal() : normalize(cloneSeed());
  if (memoryCache?.data) data = structuredClone(memoryCache.data);
  data.people = data.people.filter((p) => p.id !== id);
  data.credits = data.credits.filter((c) => c.personId !== id);
  data.contributions = (data.contributions || []).filter(
    (c) => !(c.entityType === "person" && c.entityId === id)
  );
  writeLocal(data);
  memoryCache = { data, at: Date.now() };

  if (!isFirebaseConfigured()) return;
  try {
    await requireCloudAuth();
    const db = getFirebaseDb();
    if (!db) return;
    await withTimeout(deleteDoc(doc(db, "people", id)), CLOUD_SAVE_MS, "delete person");
    const creditsSnap = await getDocs(collection(db, "credits"));
    const toDelete = creditsSnap.docs.filter(
      (d) => (d.data() as Credit).personId === id
    );
    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of toDelete.slice(i, i + 400)) batch.delete(d.ref);
      await batch.commit();
    }
  } catch (error) {
    console.warn("Cloud delete person failed — removed locally", error);
  }
}

export async function deleteProduction(id: string): Promise<void> {
  let data =
    typeof window !== "undefined" ? readLocal() : normalize(cloneSeed());
  if (memoryCache?.data) data = structuredClone(memoryCache.data);
  data.productions = data.productions.filter((p) => p.id !== id);
  data.credits = data.credits.filter((c) => c.productionId !== id);
  data.contributions = (data.contributions || []).filter(
    (c) => !(c.entityType === "production" && c.entityId === id)
  );
  writeLocal(data);
  memoryCache = { data, at: Date.now() };

  if (!isFirebaseConfigured()) return;
  try {
    await requireCloudAuth();
    const db = getFirebaseDb();
    if (!db) return;
    await withTimeout(
      deleteDoc(doc(db, "productions", id)),
      CLOUD_SAVE_MS,
      "delete production"
    );
    const creditsSnap = await getDocs(collection(db, "credits"));
    const toDelete = creditsSnap.docs.filter(
      (d) => (d.data() as Credit).productionId === id
    );
    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of toDelete.slice(i, i + 400)) batch.delete(d.ref);
      await batch.commit();
    }
  } catch (error) {
    console.warn("Cloud delete production failed — removed locally", error);
  }
}

/**
 * Upload entries created by this user from local cache to Firestore
 * (recover content that was saved only on one computer).
 */
export async function syncMyCreationsToCloud(user: {
  uid: string;
  displayName: string;
}): Promise<{ people: number; productions: number }> {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase לא מוגדר באתר.");
  }
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase is not available");

  const data = memoryCache?.data ?? readLocal();
  const people = data.people.filter((p) => isCreatedByUser(p, user));
  const productions = data.productions.filter((p) => isCreatedByUser(p, user));

  try {
    await requireCloudAuth();
    const ops: { path: string; id: string; data: object }[] = [
      ...people.map((p) => ({ path: "people", id: p.id, data: p })),
      ...productions.map((p) => ({
        path: "productions",
        id: p.id,
        data: p,
      })),
    ];
    if (ops.length === 0) return { people: 0, productions: 0 };
    await withTimeout(commitBatches(db, ops), 60_000, "sync my creations");
    return { people: people.length, productions: productions.length };
  } catch (error) {
    throw new Error(cloudSaveErrorMessage(error));
  }
}

/** True if the logged-in editor created this entity */
export function isCreatedByUser(
  entity: { createdBy?: string },
  user: { uid: string; displayName: string } | null | undefined
): boolean {
  if (!user || !entity.createdBy) return false;
  return (
    entity.createdBy === user.uid ||
    entity.createdBy === `local-${user.displayName}` ||
    entity.createdBy === `editor-${user.uid.replace(/^editor-/, "")}`
  );
}

/** Any signed-in editor may edit or delete any person / production */
export function canEditArchive(
  user: { uid: string } | null | undefined
): boolean {
  return Boolean(user?.uid);
}

export function formatDateHe(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("he-IL", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** Compact ishim.co.il style: 10/8/1953 */
export function formatDateNumeric(iso?: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  if (!y) return iso;
  const day = d ? String(Number(d)) : "";
  const month = m ? String(Number(m)) : "";
  if (day && month) return `${day}/${month}/${y}`;
  if (month) return `${month}/${y}`;
  return y;
}

/** Age in full years from birthDate; if deathDate exists — age at death */
export function calcAge(
  birthDate?: string,
  deathDate?: string,
  now = new Date()
): number | undefined {
  if (!birthDate) return undefined;
  const parts = birthDate.split("-").map(Number);
  const by = parts[0];
  if (!by || Number.isNaN(by)) return undefined;
  const bm = parts[1] && parts[1] >= 1 ? parts[1] : 1;
  const bd = parts[2] && parts[2] >= 1 ? parts[2] : 1;

  let end = now;
  if (deathDate) {
    const dp = deathDate.split("-").map(Number);
    const dy = dp[0];
    if (dy && !Number.isNaN(dy)) {
      end = new Date(dy, (dp[1] || 1) - 1, dp[2] || 1);
    }
  }

  let age = end.getFullYear() - by;
  const month = end.getMonth() + 1;
  const day = end.getDate();
  if (month < bm || (month === bm && day < bd)) age -= 1;
  if (age < 0 || age > 130) return undefined;
  return age;
}

export function ageLabel(birthDate?: string, deathDate?: string): string | undefined {
  const age = calcAge(birthDate, deathDate);
  if (age === undefined) return undefined;
  return `גיל: ${age}`;
}

export function bornToday(people: Person[], date = new Date()): Person[] {
  const m = date.getMonth() + 1;
  const day = date.getDate();
  return people.filter((p) => {
    if (!p.birthDate) return false;
    const [, mm, dd] = p.birthDate.split("-").map(Number);
    return mm === m && dd === day;
  });
}

/** People whose birthday falls in the current week (Sun–Sat), Israel-style. */
export function bornThisWeek(people: Person[], date = new Date()): Person[] {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(date.getDate() - date.getDay()); // Sunday
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return bornBetweenMonthDays(people, start, end, date.getFullYear());
}

/**
 * Birthdays from `daysBack` days ago through `daysForward` days ahead
 * (inclusive). Useful when the calendar week has few/no matches.
 */
export function bornNearby(
  people: Person[],
  date = new Date(),
  daysBack = 3,
  daysForward = 10
): Person[] {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(date.getDate() - daysBack);
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  end.setDate(date.getDate() + daysForward);
  return bornBetweenMonthDays(people, start, end, date.getFullYear());
}

function bornBetweenMonthDays(
  people: Person[],
  start: Date,
  end: Date,
  focusYear: number
): Person[] {
  const years = [focusYear - 1, focusYear, focusYear + 1];
  return people
    .filter((p) => {
      if (!p.birthDate) return false;
      const parts = p.birthDate.split("-").map(Number);
      const mm = parts[1];
      const dd = parts[2];
      if (!mm || !dd) return false;
      // Skip placeholder Jan 1 when it's clearly a year-only guess
      // (keep real Jan 1 birthdays — only skip if month/day both defaulted poorly)
      return years.some((y) => {
        const b = new Date(y, mm - 1, dd);
        // Guard invalid dates like Feb 31
        if (b.getMonth() !== mm - 1 || b.getDate() !== dd) return false;
        return b >= start && b <= end;
      });
    })
    .sort((a, b) => {
      const am = Number(a.birthDate!.slice(5, 7));
      const ad = Number(a.birthDate!.slice(8, 10));
      const bm = Number(b.birthDate!.slice(5, 7));
      const bd = Number(b.birthDate!.slice(8, 10));
      // Sort by upcoming occurrence from `start`
      const key = (mm: number, dd: number) => {
        let y = start.getFullYear();
        let d = new Date(y, mm - 1, dd);
        if (d < start) d = new Date(y + 1, mm - 1, dd);
        return d.getTime();
      };
      return key(am, ad) - key(bm, bd);
    });
}

export type RecentUpdate = {
  id: string;
  kind: "person" | "production";
  title: string;
  href: string;
  at: string;
  action: "create" | "update";
};

/** Latest people/productions by updatedAt (fallback createdAt). */
export function recentUpdates(
  data: { people: Person[]; productions: Production[] },
  limit = 3
): RecentUpdate[] {
  const rows: RecentUpdate[] = [
    ...data.people.map((p) => ({
      id: p.id,
      kind: "person" as const,
      title: p.name,
      href: `/people/${encodeURIComponent(p.id)}`,
      at: p.updatedAt || p.createdAt,
      action:
        p.createdAt && p.updatedAt && p.createdAt === p.updatedAt
          ? ("create" as const)
          : ("update" as const),
    })),
    ...data.productions.map((p) => ({
      id: p.id,
      kind: "production" as const,
      title: formatProductionTitle(p),
      href: `/productions/${encodeURIComponent(p.id)}`,
      at: p.updatedAt || p.createdAt,
      action:
        p.createdAt && p.updatedAt && p.createdAt === p.updatedAt
          ? ("create" as const)
          : ("update" as const),
    })),
  ];

  return rows
    .filter((r) => r.at)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

