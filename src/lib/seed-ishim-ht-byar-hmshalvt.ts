import { canonicalPersonName } from "./aliases";
import { normalizePersonName } from "./dedupe";
import type { ArchiveData } from "./types";

/**
 * מדבבים between the Hop Tamir page h1 and the next h1, in that page's order.
 * «ילדות נוספות» has no name on the page. מדבבים אורחים and מוזיקה stay as they are.
 * https://sites.google.com/view/hoptamir/הרפתקאות-ביער-המשאלות-2026-אישים
 */
const DUBBER_ORDER = [
  "שמעון כהן",
  "דב רייזר",
  "אור אזולאי",
  "אורלי קטן",
  "אסף קורמן",
  "ירון דגן",
] as const;

function nameKey(name: string): string {
  return normalizePersonName(canonicalPersonName(name));
}

function isWishForest(production: { title: string }): boolean {
  const title = production.title.replace(/\s+/g, " ").replace(/אישים/g, "").trim();
  return title === "הרפתקאות ביער המשאלות";
}

/**
 * Reorder existing dubber credits on «הרפתקאות ביער המשאלות» (1992).
 * Does not add a production, person, or credit. Other roles stay untouched.
 * A no-op on the lean seed, before the classic archive has attached the cast.
 */
export function applyIshimWishForestDubberOrder(data: ArchiveData): ArchiveData {
  const matches = data.productions.filter(isWishForest);
  if (!matches.length) return data;
  const production =
    matches.find((item) => item.year === 1992) ||
    matches.find((item) => item.id === "ishim-hrptkavt-byar-hmshalvt") ||
    matches[0]!;

  const byId = new Map(data.people.map((person) => [person.id, person]));
  const pageIndex = new Map(DUBBER_ORDER.map((name, index) => [nameKey(name), index]));
  const dubbers = data.credits
    .map((credit, index) => ({ credit, index }))
    .filter(
      (row) => row.credit.productionId === production.id && row.credit.role === "dubber"
    );
  if (!dubbers.length) return data;

  const ranked = dubbers.map((row) => {
    const person = byId.get(row.credit.personId);
    const key = person ? nameKey(person.name) : "";
    return {
      index: row.index,
      page: key ? pageIndex.get(key) : undefined,
      billing: row.credit.billingOrder ?? Number.MAX_SAFE_INTEGER,
    };
  });
  const onPage = ranked
    .filter((row) => row.page !== undefined)
    .sort((a, b) => a.page! - b.page! || a.billing - b.billing || a.index - b.index);
  const offPage = ranked
    .filter((row) => row.page === undefined)
    .sort((a, b) => a.billing - b.billing || a.index - b.index);

  const credits = data.credits.slice();
  let changed = false;
  let order = 0;
  for (const row of [...onPage, ...offPage]) {
    const credit = credits[row.index]!;
    if (credit.billingOrder !== order) {
      credits[row.index] = { ...credit, billingOrder: order };
      changed = true;
    }
    order += 1;
  }
  if (!changed) return data;
  return { ...data, credits };
}
