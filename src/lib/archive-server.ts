import "server-only";

import { collection, getDocs, limit, query } from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "@/lib/firebase";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { liveCatalogFromCloud, personFilmographyFromCatalog } from "@/lib/live-catalog";
import type { ArchiveData, Contribution, Credit, Person, Production } from "@/lib/types";

/** Live Firestore catalog. Seed is not merged in, so a missing doc stays gone. */
function hydrateFromFirestore(cloud: ArchiveData): ArchiveData {
  return liveCatalogFromCloud(cloud);
}

export const ARCHIVE_CACHE_TAG = "archive";
export const ARCHIVE_REVALIDATE_SECONDS = 3600;

/** Full live catalog reads can exceed the old 9s overlay budget after import. */
const FIRESTORE_READ_TIMEOUT_MS = 45_000;
/** After a failed refresh, wait this long before retrying in the background. */
const REFRESH_RETRY_MS = 60_000;

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `Firestore ${label} read timed out after ${FIRESTORE_READ_TIMEOUT_MS}ms`
        )
      );
    }, FIRESTORE_READ_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function isModerationContribution(
  c: Contribution & { isChangeRequest?: boolean }
): boolean {
  return Boolean(c.isChangeRequest) || (typeof c.id === "string" && c.id.startsWith("cr-"));
}

async function readArchiveViaAdmin(): Promise<ArchiveData | null> {
  const db = getFirebaseAdminDb();
  if (!db) return null;

  const [peopleSnap, productionsSnap, creditsSnap, contributionsSnap] =
    await Promise.all([
      withTimeout(db.collection("people").get(), "people"),
      withTimeout(db.collection("productions").get(), "productions"),
      withTimeout(db.collection("credits").get(), "credits"),
      withTimeout(db.collection("contributions").get(), "contributions"),
    ]);

  return hydrateFromFirestore({
    people: peopleSnap.docs.map((d) => d.data() as Person),
    productions: productionsSnap.docs.map((d) => d.data() as Production),
    credits: creditsSnap.docs.map((d) => d.data() as Credit),
    contributions: contributionsSnap.docs
      .map((d) => d.data() as Contribution)
      .filter((c) => !isModerationContribution(c)),
  });
}

async function readArchiveViaClientSdk(): Promise<ArchiveData> {
  const db = getFirebaseDb();
  if (!db) {
    throw new Error("Firestore is not available");
  }

  const [peopleSnap, productionsSnap, creditsSnap, contributionsSnap] =
    await Promise.all([
      withTimeout(getDocs(collection(db, "people")), "people"),
      withTimeout(getDocs(collection(db, "productions")), "productions"),
      withTimeout(getDocs(collection(db, "credits")), "credits"),
      withTimeout(getDocs(collection(db, "contributions")), "contributions"),
    ]);

  return hydrateFromFirestore({
    people: peopleSnap.docs.map((d) => d.data() as Person),
    productions: productionsSnap.docs.map((d) => d.data() as Production),
    credits: creditsSnap.docs.map((d) => d.data() as Credit),
    contributions: contributionsSnap.docs
      .map((d) => d.data() as Contribution)
      .filter((c) => !isModerationContribution(c)),
  });
}

/**
 * Uncached Firestore archive read (Admin SDK preferred, public client SDK
 * fallback). Returns null when Firestore is configured but every read
 * failed or timed out, so callers can keep a stale live copy.
 * Does not fall back to the bundled seed.
 */
async function readFirestoreArchiveOrNull(): Promise<ArchiveData | null> {
  if (!isFirebaseConfigured()) {
    return null;
  }

  try {
    const viaAdmin = await readArchiveViaAdmin();
    if (viaAdmin) return viaAdmin;
  } catch (error) {
    console.warn("Admin Firestore archive read failed — trying client SDK", error);
  }

  try {
    return await readArchiveViaClientSdk();
  } catch (error) {
    console.warn("Client SDK archive read failed", error);
    return null;
  }
}

/**
 * Process memory, not `unstable_cache`: the catalog is ~40MB and the cache
 * rejects entries over 2MB, which made `/api/archive` return 500 and left
 * search with only the small seed (so «כנפי הרעם» was missing).
 */
let memoryArchive: { at: number; data: ArchiveData } | null = null;

/** Uncached live Firestore archive read. Throws when the catalog cannot be read. */
export async function readFirestoreArchiveServer(): Promise<ArchiveData> {
  const data = await readFirestoreArchiveOrNull();
  if (data) return data;
  if (memoryArchive) return memoryArchive.data;
  throw new Error("Live catalog unavailable");
}

/** Singleflight: at most one full catalog load per process at a time. */
let archiveLoadPromise: Promise<ArchiveData> | null = null;
let lastRefreshFailureAt = 0;

function loadArchive(): Promise<ArchiveData> {
  if (archiveLoadPromise) return archiveLoadPromise;

  const promise = (async (): Promise<ArchiveData> => {
    const data = await readFirestoreArchiveOrNull();
    if (data) {
      memoryArchive = { at: Date.now(), data };
      return data;
    }
    // Firestore failed/timed out: keep serving the stale live copy if we have
    // one. Do not fall back to the seed — that would resurrect deleted rows.
    lastRefreshFailureAt = Date.now();
    if (memoryArchive) return memoryArchive.data;
    throw new Error("Live catalog unavailable");
  })();

  archiveLoadPromise = promise;
  void promise
    .catch(() => undefined)
    .finally(() => {
      if (archiveLoadPromise === promise) archiveLoadPromise = null;
    });
  return promise;
}

export async function getCachedFirestoreArchive(): Promise<ArchiveData> {
  const now = Date.now();
  if (memoryArchive) {
    if (now - memoryArchive.at < ARCHIVE_REVALIDATE_SECONDS * 1000) {
      return memoryArchive.data;
    }
    // Stale-while-revalidate: serve the stale copy immediately and refresh
    // once in the background, instead of blocking a burst of requests on
    // parallel full-catalog loads (the 31x 504 pattern).
    if (now - lastRefreshFailureAt >= REFRESH_RETRY_MS) {
      void loadArchive().catch((error) => {
        console.warn("Background archive refresh failed", error);
      });
    }
    return memoryArchive.data;
  }
  // Cold instance: concurrent requests share the single load.
  return loadArchive();
}

/** One person's roles from the live catalog. Missing person → null. */
export async function getPersonFilmography(rawId: string): Promise<{
  person: Person;
  credits: Credit[];
  productions: Production[];
} | null> {
  const archive = await getCachedFirestoreArchive();
  return personFilmographyFromCatalog(archive, rawId);
}

/** People from the live catalog, without rebuilding from the Ishim seed. */
export async function getClassicPeople(): Promise<Person[]> {
  const archive = await getCachedFirestoreArchive();
  return archive.people;
}

/** Lightweight Admin/Firestore warm check for /api/ping cold-start warming. */
export async function warmFirebaseConnection(): Promise<{
  ok: boolean;
  mode: "admin" | "client" | "unset";
}> {
  if (!isFirebaseConfigured()) {
    return { ok: true, mode: "unset" };
  }

  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    await adminDb.collection("people").limit(1).get();
    return { ok: true, mode: "admin" };
  }

  const db = getFirebaseDb();
  if (!db) return { ok: true, mode: "unset" };
  await getDocs(query(collection(db, "people"), limit(1)));
  return { ok: true, mode: "client" };
}
