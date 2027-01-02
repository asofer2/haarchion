import { kindMatchesActivity } from "./filmography";
import { canonicalProductionId } from "./production-aliases";
import {
  HOODWINKED_2006_ID,
  hoodwinked2006Production,
} from "./seed-ishim-ht-kyph-advmh";
import {
  ACTIVITY_LABELS,
  ACTIVITY_SEARCH_ALIASES,
  productionKindLabel,
  type ActivityCategory,
  type ArchiveData,
  type Person,
  type Production,
  type ProductionKind,
} from "./types";

/** היקף חיפוש — אישים, סדרות, סרטים, ושאר הפקות */
export type SearchScope =
  | "all"
  | "people"
  | "series"
  | "films"
  | "productions";

export const SEARCH_SCOPE_LABELS: Record<SearchScope, string> = {
  all: "הכול",
  people: "אישים",
  series: "סדרות",
  films: "סרטים",
  productions: "הפקות",
};

export const SEARCH_SCOPE_LIST = Object.keys(
  SEARCH_SCOPE_LABELS
) as SearchScope[];

export type SearchResults = {
  people: Person[];
  series: Production[];
  films: Production[];
  productions: Production[];
};

/** Slim person row stored in the static search index. */
export type SearchIndexPerson = {
  id: string;
  name: string;
  nameOriginal?: string;
  nicknames: string[];
  tags: string[];
  activities: ActivityCategory[];
  birthDate?: string;
  deathDate?: string;
  imageUrl?: string;
  ishimClassic?: boolean;
  createdAt: string;
  updatedAt: string;
  /** Normalized search blob. */
  q: string;
};

/** Slim production row stored in the static search index. */
export type SearchIndexProduction = {
  id: string;
  title: string;
  originalTitle?: string;
  year: number;
  endYear?: number;
  kind: ProductionKind;
  genres: string[];
  channel?: string;
  dubbingStudio?: string;
  imageUrl?: string;
  ishimClassic?: boolean;
  createdAt: string;
  updatedAt: string;
  /** Normalized search blob. */
  q: string;
};

export type SearchIndexCharacter = {
  n: string;
  personId: string;
  productionId: string;
};

/** Prebuilt catalog search index written to `/search-index.json`. */
export type CatalogSearchIndex = {
  v: 1;
  people: SearchIndexPerson[];
  productions: SearchIndexProduction[];
  characters: SearchIndexCharacter[];
};

/** נרמול טקסט לחיפוש עברי (ניקוד, מקפים, גרשיים) */
export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/[\u05BE\u2013\u2014\-־]+/g, " ")
    .replace(/['׳״"„]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * Prebuilt search index for one archive snapshot: normalized text blobs
 * computed once when the archive is first searched, instead of rebuilding
 * and re-normalizing every person's/production's blob on every query
 * (the main CPU cost of /api/search on the ~40MB catalog).
 * Keyed by the archive object itself, so a refreshed catalog (new object)
 * gets a fresh index and the old one is garbage-collected with it.
 */
type SearchIndex = {
  personById: Map<string, Person>;
  productionById: Map<string, Production>;
  /** Normalized blob per person, parallel to data.people. */
  personBlobs: string[];
  /** Normalized blob per production, parallel to data.productions. */
  productionBlobs: string[];
  /** Normalized character names from credits, with their entity ids. */
  creditCharacters: { name: string; personId: string; productionId: string }[];
};

const searchIndexCache = new WeakMap<ArchiveData, SearchIndex>();

function getSearchIndex(data: ArchiveData): SearchIndex {
  const cached = searchIndexCache.get(data);
  if (cached) return cached;

  const index: SearchIndex = {
    personById: new Map(data.people.map((p) => [p.id, p])),
    productionById: new Map(data.productions.map((p) => [p.id, p])),
    personBlobs: data.people.map((person) =>
      normalizeSearchText(personSearchBlob(person))
    ),
    productionBlobs: data.productions.map((production) =>
      normalizeSearchText(productionSearchBlob(production))
    ),
    creditCharacters: data.credits
      .filter((credit) => credit.characterName)
      .map((credit) => ({
        name: normalizeSearchText(credit.characterName as string),
        personId: credit.personId,
        productionId: credit.productionId,
      })),
  };
  searchIndexCache.set(data, index);
  return index;
}

export function isSeriesProduction(p: Production): boolean {
  return kindMatchesActivity(p.kind, "series");
}

export function isFilmProduction(p: Production): boolean {
  const kind = p.kind as ProductionKind;
  return (
    kind === "film" ||
    kind === "documentary" ||
    kind === "film_cinema" ||
    kind === "film_dubbed_foreign" ||
    kind === "film_student"
  );
}

export function personSearchBlob(person: Person): string {
  const activities = person.activities || [];
  const activityLabels = activities.map(
    (a: ActivityCategory) => ACTIVITY_LABELS[a] || a
  );
  const aliases = activities.flatMap(
    (a: ActivityCategory) => ACTIVITY_SEARCH_ALIASES[a] || []
  );
  const noteText = (person.ishimNotes || [])
    .flatMap((n) => n.items)
    .join(" ");
  return [
    person.name,
    person.nameOriginal,
    ...(person.nicknames || []),
    ...(person.tags || []),
    person.bio,
    noteText,
    ...activityLabels,
    ...aliases,
  ]
    .filter(Boolean)
    .join(" ");
}

export function productionSearchBlob(production: Production): string {
  return [
    production.title,
    production.originalTitle,
    production.summary,
    production.channel,
    production.studio,
    production.dubbingStudio,
    String(production.year || ""),
    production.endYear ? String(production.endYear) : "",
    productionKindLabel(production.kind),
    ...(production.genres || []),
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * חיפוש מאוחד בכל סוגי הערכים: אישים + סדרות + סרטים + שאר הפקות.
 * כולל שמות דמויות מקרדיטים.
 */
export function searchArchive(data: ArchiveData, query: string): SearchResults {
  const term = normalizeSearchText(query);
  const empty: SearchResults = {
    people: [],
    series: [],
    films: [],
    productions: [],
  };
  if (!term) return empty;

  const index = getSearchIndex(data);
  const { personById, productionById } = index;

  const matchedPeople = new Set<string>();
  const matchedProductions = new Set<string>();

  for (let i = 0; i < data.people.length; i++) {
    if (index.personBlobs[i].includes(term)) {
      matchedPeople.add(data.people[i].id);
    }
  }

  for (let i = 0; i < data.productions.length; i++) {
    if (index.productionBlobs[i].includes(term)) {
      matchedProductions.add(data.productions[i].id);
    }
  }

  // קרדיטים: שם דמות — מושך גם את האישיות וגם את ההפקה
  for (const credit of index.creditCharacters) {
    if (!credit.name.includes(term)) continue;
    if (personById.has(credit.personId)) matchedPeople.add(credit.personId);
    if (productionById.has(credit.productionId)) {
      matchedProductions.add(credit.productionId);
    }
  }

  const byYearThenTitle = (a: Production, b: Production) =>
    b.year - a.year || a.title.localeCompare(b.title, "he");

  const people = data.people
    .filter((p) => matchedPeople.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));

  const series: Production[] = [];
  const films: Production[] = [];
  const productions: Production[] = [];
  const shownIds = new Set<string>();

  const productionForResult = (production: Production): Production => {
    const canonicalId = canonicalProductionId(production.id);
    if (canonicalId === production.id) return production;
    const canonical = productionById.get(canonicalId);
    if (canonical) return canonical;
    if (canonicalId === HOODWINKED_2006_ID) return { ...hoodwinked2006Production() };
    return production;
  };

  for (const production of data.productions) {
    if (!matchedProductions.has(production.id)) continue;
    const shown = productionForResult(production);
    if (shownIds.has(shown.id)) continue;
    shownIds.add(shown.id);
    if (isSeriesProduction(shown)) series.push(shown);
    else if (isFilmProduction(shown)) films.push(shown);
    else productions.push(shown);
  }

  series.sort(byYearThenTitle);
  films.sort(byYearThenTitle);
  productions.sort(byYearThenTitle);

  return { people, series, films, productions };
}

function indexPersonToPerson(person: SearchIndexPerson): Person {
  return {
    id: person.id,
    name: person.name,
    nameOriginal: person.nameOriginal,
    nicknames: person.nicknames || [],
    bio: "",
    tags: person.tags || [],
    activities: person.activities || [],
    birthDate: person.birthDate,
    deathDate: person.deathDate,
    imageUrl: person.imageUrl,
    ishimClassic: person.ishimClassic,
    createdAt: person.createdAt || "",
    updatedAt: person.updatedAt || "",
  };
}

function indexProductionToProduction(
  production: SearchIndexProduction
): Production {
  return {
    id: production.id,
    title: production.title,
    originalTitle: production.originalTitle,
    year: production.year,
    endYear: production.endYear,
    kind: production.kind,
    summary: "",
    genres: production.genres || [],
    channel: production.channel,
    dubbingStudio: production.dubbingStudio,
    imageUrl: production.imageUrl,
    ishimClassic: production.ishimClassic,
    createdAt: production.createdAt || "",
    updatedAt: production.updatedAt || "",
  };
}

/** Build the static search index from a full catalog snapshot. */
export function buildCatalogSearchIndex(data: ArchiveData): CatalogSearchIndex {
  return {
    v: 1,
    people: data.people.map((person) => ({
      id: person.id,
      name: person.name,
      nameOriginal: person.nameOriginal,
      nicknames: person.nicknames || [],
      tags: person.tags || [],
      activities: person.activities || [],
      birthDate: person.birthDate,
      deathDate: person.deathDate,
      imageUrl: person.imageUrl,
      ishimClassic: person.ishimClassic,
      createdAt: person.createdAt,
      updatedAt: person.updatedAt,
      q: normalizeSearchText(personSearchBlob(person)),
    })),
    productions: data.productions.map((production) => ({
      id: production.id,
      title: production.title,
      originalTitle: production.originalTitle,
      year: production.year,
      endYear: production.endYear,
      kind: production.kind,
      genres: production.genres || [],
      channel: production.channel,
      dubbingStudio: production.dubbingStudio,
      imageUrl: production.imageUrl,
      ishimClassic: production.ishimClassic,
      createdAt: production.createdAt,
      updatedAt: production.updatedAt,
      q: normalizeSearchText(productionSearchBlob(production)),
    })),
    characters: data.credits
      .filter((credit) => credit.characterName)
      .map((credit) => ({
        n: normalizeSearchText(credit.characterName as string),
        personId: credit.personId,
        productionId: credit.productionId,
      })),
  };
}

/**
 * Search a prebuilt catalog index with the same normalize + substring
 * rules as `searchArchive`, without loading the full archive.
 */
export function searchCatalogIndex(
  index: CatalogSearchIndex,
  query: string
): SearchResults {
  const term = normalizeSearchText(query);
  const empty: SearchResults = {
    people: [],
    series: [],
    films: [],
    productions: [],
  };
  if (!term) return empty;

  const personById = new Map(index.people.map((person) => [person.id, person]));
  const productionById = new Map(
    index.productions.map((production) => [production.id, production])
  );

  const matchedPeople = new Set<string>();
  const matchedProductions = new Set<string>();

  for (const person of index.people) {
    if (person.q.includes(term)) matchedPeople.add(person.id);
  }

  for (const production of index.productions) {
    if (production.q.includes(term)) matchedProductions.add(production.id);
  }

  for (const credit of index.characters) {
    if (!credit.n.includes(term)) continue;
    if (personById.has(credit.personId)) matchedPeople.add(credit.personId);
    if (productionById.has(credit.productionId)) {
      matchedProductions.add(credit.productionId);
    }
  }

  const byYearThenTitle = (a: Production, b: Production) =>
    b.year - a.year || a.title.localeCompare(b.title, "he");

  const people = index.people
    .filter((person) => matchedPeople.has(person.id))
    .map(indexPersonToPerson)
    .sort((a, b) => a.name.localeCompare(b.name, "he"));

  const series: Production[] = [];
  const films: Production[] = [];
  const productions: Production[] = [];
  const shownIds = new Set<string>();

  const productionForResult = (
    production: SearchIndexProduction
  ): Production => {
    const canonicalId = canonicalProductionId(production.id);
    if (canonicalId === production.id) {
      return indexProductionToProduction(production);
    }
    const canonical = productionById.get(canonicalId);
    if (canonical) return indexProductionToProduction(canonical);
    if (canonicalId === HOODWINKED_2006_ID) {
      return { ...hoodwinked2006Production() };
    }
    return indexProductionToProduction(production);
  };

  for (const production of index.productions) {
    if (!matchedProductions.has(production.id)) continue;
    const shown = productionForResult(production);
    if (shownIds.has(shown.id)) continue;
    shownIds.add(shown.id);
    if (isSeriesProduction(shown)) series.push(shown);
    else if (isFilmProduction(shown)) films.push(shown);
    else productions.push(shown);
  }

  series.sort(byYearThenTitle);
  films.sort(byYearThenTitle);
  productions.sort(byYearThenTitle);

  return { people, series, films, productions };
}

export function isCatalogSearchIndex(
  value: unknown
): value is CatalogSearchIndex {
  if (!value || typeof value !== "object") return false;
  const index = value as CatalogSearchIndex;
  return (
    index.v === 1 &&
    Array.isArray(index.people) &&
    Array.isArray(index.productions) &&
    Array.isArray(index.characters)
  );
}

/** Add Firestore hits that the cached catalog snapshot does not contain yet. */
export function mergeCloudSearch(
  base: SearchResults,
  cloud: { people: Person[]; productions: Production[] }
): SearchResults {
  const peopleIds = new Set(base.people.map((person) => person.id));
  const people = [...base.people];
  for (const person of cloud.people) {
    if (!person?.id || !person.name || peopleIds.has(person.id)) continue;
    peopleIds.add(person.id);
    people.push(person);
  }

  const series = [...base.series];
  const films = [...base.films];
  const productions = [...base.productions];
  const productionIds = new Set(
    [...series, ...films, ...productions].map((production) => production.id)
  );
  const titleKeys = new Set(
    [...series, ...films, ...productions].map(
      (production) => `${production.year}|${production.title.trim()}`
    )
  );
  for (const production of cloud.productions) {
    if (!production?.id || !production.title || productionIds.has(production.id)) {
      continue;
    }
    const titleKey = `${production.year}|${production.title.trim()}`;
    if (titleKeys.has(titleKey)) continue;
    productionIds.add(production.id);
    if (isSeriesProduction(production)) series.push(production);
    else if (isFilmProduction(production)) films.push(production);
    else productions.push(production);
  }

  return { people, series, films, productions };
}

export function searchResultCount(results: SearchResults): number {
  return (
    results.people.length +
    results.series.length +
    results.films.length +
    results.productions.length
  );
}
