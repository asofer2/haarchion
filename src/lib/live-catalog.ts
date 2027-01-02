import type { ArchiveData, Credit, Person, Production } from "@/lib/types";
import { findById } from "@/lib/ids";

export function emptyArchive(): ArchiveData {
  return { people: [], productions: [], credits: [], contributions: [] };
}

/** Live Firestore snapshot. Missing ids stay missing — seed is not gap-filled. */
export function liveCatalogFromCloud(cloud: ArchiveData): ArchiveData {
  return {
    people: cloud.people || [],
    productions: cloud.productions || [],
    credits: cloud.credits || [],
    contributions: cloud.contributions || [],
  };
}

export function personFilmographyFromCatalog(
  data: ArchiveData,
  rawId: string
): {
  person: Person;
  credits: Credit[];
  productions: Production[];
} | null {
  const id = decodeURIComponent(rawId).trim();
  if (!id) return null;
  const person =
    findById(data.people, id) || findById(data.people, id.replace(/-w2$/i, ""));
  if (!person) return null;

  const belongsToPerson = (credit: Credit) =>
    credit.personId === person.id ||
    credit.personId === `${person.id}-w2` ||
    credit.personId.replace(/-w2$/i, "") === person.id;

  const credits = data.credits.filter(belongsToPerson);
  const productionIds = new Set(credits.map((credit) => credit.productionId));
  const productions = data.productions.filter((production) =>
    productionIds.has(production.id)
  );
  return { person, credits, productions };
}

export function creditDocId(credit: Credit): string {
  const raw = [
    credit.productionId,
    credit.personId,
    credit.role,
    credit.characterName || "",
    credit.year || "",
    credit.endYear || "",
    credit.heading || "",
  ].join("_");
  return raw.replace(/[/]/g, "_").slice(0, 700);
}

export function shortCreditDocId(credit: Credit): string {
  return `${credit.productionId}_${credit.personId}_${credit.role}`;
}

export function overlayIsNewer(
  existingUpdatedAt: string | undefined,
  incomingUpdatedAt: string | undefined
): boolean {
  const existing = existingUpdatedAt || "";
  if (!existing) return false;
  const incoming = incomingUpdatedAt || "";
  return !incoming || existing > incoming;
}
