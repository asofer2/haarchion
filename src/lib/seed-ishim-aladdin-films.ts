import filmsJson from "@/data/aladdin-films.json";
import { canonicalPersonName } from "./aliases";
import { assignBillingOrders } from "./credit-order";
import { normalizePersonName } from "./dedupe";
import { slugify } from "./ids";
import { ISHIM_CLASSIC_SOURCE } from "./ishim-import";
import { portrait } from "./portrait";
import type {
  ActivityCategory,
  ArchiveData,
  Credit,
  CreditRole,
  Person,
  Production,
  ProductionKind,
} from "./types";
import { roleToActivity } from "./types";

const NOW = "2026-11-25T00:00:00.000Z";

/** הסדרה (1996–1997) והפקות אחרות בשם דומה — לא הסרט מ-1993. */
const SKIP_IDS = new Set([
  "ishim-aladyn",
  "aladdin-2019-he",
  "aladdin-musical-il",
  "ht-aladyn-vysmyn",
]);

const SERIES_KINDS = new Set<ProductionKind>([
  "series",
  "series_dubbed_foreign",
  "tv_series",
  "tv_program",
  "series_israeli_foreign_dubbed",
]);

/** שמות עם יותר מערך אחד בארכיון. */
const PREFERRED_PERSON_ID: Record<string, string> = {
  "שפרירה זכאי": "shafrira-zachai",
  "אלון אופיר": "alon-ofir",
  "טוביה צפיר": "tuvia-tsafir",
  "רמה מסינגר": "rama-messinger",
  "אלי גורנשטיין": "eli-gorenstein",
  "שמעון כהן": "shmavn-khn-mdbb",
  "יובל זמיר": "yvbl-zmyr",
  "דב רייזר": "dov-reiber",
  "מומי לוי": "mvmy-lvy",
  "רוני וייס": "ht-rvny-vyys",
  "ששי קשת": "shasi-keshet",
};

type Row = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
};

type Film = {
  id: string;
  title: string;
  originalTitle?: string;
  year: number;
  matchYears?: number[];
  kind: ProductionKind;
  summary: string;
  runtimeMinutes: number;
  genres: string[];
  ishimNotes?: Production["ishimNotes"];
  entryAuthors?: string[];
  sourceUrl: string;
  credits: Row[];
};

const FILMS = filmsJson as Film[];

function normTitle(value: string): string {
  return value
    .replace(/['׳״"“”]/g, "")
    .replace(/[-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSeriesLike(production: Production): boolean {
  if (SKIP_IDS.has(production.id)) return true;
  if (SERIES_KINDS.has(production.kind)) return true;
  return production.endYear != null && production.endYear !== production.year;
}

function matches(production: Production, film: Film): boolean {
  if (production.id === film.id) return true;
  if (isSeriesLike(production)) return false;
  if (normTitle(production.title) !== normTitle(film.title)) return false;
  if (film.id === "aladdin-he") {
    const years = film.matchYears || [film.year];
    return years.includes(production.year);
  }
  return true;
}

function storedImage(url?: string): url is string {
  return Boolean(
    url &&
      (/^https?:\/\//i.test(url) ||
        url.startsWith("/images/") ||
        url.startsWith("data:")) &&
      !url.includes("/api/portrait") &&
      !url.includes("/api/wiki-image")
  );
}

function productionFrom(film: Film, previous?: Production): Production {
  const imageUrl = storedImage(previous?.imageUrl)
    ? previous.imageUrl
    : previous?.imageUrl ||
      portrait(film.title, film.originalTitle, { kind: "film", productionId: film.id });
  return {
    ...previous,
    id: film.id,
    title: film.title,
    originalTitle: film.originalTitle || previous?.originalTitle,
    year: film.year,
    endYear: undefined,
    kind: film.kind,
    summary: film.summary,
    runtimeMinutes: film.runtimeMinutes,
    genres: film.genres,
    ishimNotes: film.ishimNotes,
    entryAuthors: film.entryAuthors,
    ishimClassic: true,
    dubbingStudio: previous?.dubbingStudio,
    channel: undefined,
    episodeCount: undefined,
    imageUrl,
    sourceNote: ISHIM_CLASSIC_SOURCE,
    sourceUrl: film.sourceUrl,
    createdAt: previous?.createdAt || NOW,
    updatedAt: NOW,
  };
}

function activitiesFor(role: CreditRole): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === "film" ? ["film"] : [activity, "film"];
}

function stubPerson(name: string, role: CreditRole, film: Film): Person {
  const canonical = canonicalPersonName(name);
  return {
    id: `ht-${slugify(canonical) || "person"}`,
    name: canonical,
    nicknames: [],
    bio: "",
    tags: ["דיבוב"],
    activities: activitiesFor(role),
    sourceNote: ISHIM_CLASSIC_SOURCE,
    sourceUrl: film.sourceUrl,
    imageUrl: portrait(canonical),
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function resolvePersonId(
  name: string,
  role: CreditRole,
  film: Film,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  const preferred = PREFERRED_PERSON_ID[name];
  if (preferred && byId.has(preferred)) return preferred;
  const key = normalizePersonName(canonicalPersonName(name));
  const existing = key ? byName.get(key) : undefined;
  if (existing) return existing.id;
  let person = stubPerson(name, role, film);
  if (byId.has(person.id) && byId.get(person.id)!.name !== person.name) {
    person = { ...person, id: `${person.id}-2` };
  }
  if (!byId.has(person.id)) {
    people.push(person);
    byId.set(person.id, person);
    byName.set(normalizePersonName(person.name), person);
  }
  return person.id;
}

/** שלושת סרטי אלאדין מדפי אישים. לא נוגע בסדרה ishim-aladyn. */
export function applyIshimAladdinFilms(data: ArchiveData): ArchiveData {
  const people = [...data.people];
  const byId = new Map(people.map((person) => [person.id, person]));
  const byName = new Map<string, Person>();
  for (const person of people) {
    byName.set(normalizePersonName(person.name), person);
    byName.set(normalizePersonName(canonicalPersonName(person.name)), person);
    for (const nick of person.nicknames || []) {
      const key = normalizePersonName(nick);
      if (key && !byName.has(key)) byName.set(key, person);
    }
  }

  let productions = [...data.productions];
  let credits = [...data.credits];

  for (const film of FILMS) {
    const found = productions.filter((production) => matches(production, film));
    const previous = found.find((production) => production.id === film.id) || found[0];
    const next = productionFrom(film, previous);
    const replaced = new Set(found.map((production) => production.id));
    productions = productions.filter((production) => !replaced.has(production.id));
    productions.push(next);
    const added = assignBillingOrders(
      film.credits.map((row) => ({
        personId: resolvePersonId(row.personName, row.role, film, people, byName, byId),
        productionId: next.id,
        role: row.role,
        heading: row.heading,
        characterName: row.character,
        year: film.year,
      }))
    );
    credits = [...credits.filter((credit) => !replaced.has(credit.productionId)), ...added];
  }

  return { ...data, people, productions, credits };
}
