import {
  normalizeSearchText,
  searchIndexedArchive,
  type SearchIndex,
  type SearchResults,
} from "./search";
import {
  ACTIVITY_LABELS,
  ACTIVITY_SEARCH_ALIASES,
  productionKindLabel,
  type ActivityCategory,
  type AirStatus,
  type ArchiveData,
  type Person,
  type Production,
  type ProductionKind,
} from "./types";

/**
 * Stage 3: slim search snapshot served from CDN, searched on the client.
 *
 * The full catalog is ~40MB and every /api/search call used to scan it in
 * a serverless function. This snapshot keeps only what search results
 * need to render (cards) plus the prebuilt normalized search blobs and
 * folded credit character names, as compact tuples:
 *
 *   person:     [id, name, nameOriginal, birthDate, deathDate, image,
 *                activityDictIdx[], tagDictIdx[], extraBlob]
 *   production: [id, title, originalTitle, year, endYear, kindDictIdx,
 *                genreDictIdx[], image, dubbingStudioDictIdx, airStatus,
 *                extraBlob]
 *   character:  [normalizedName, [personIdx, productionIdx, ...]]
 *
 * image is 1 for the derivable /api/portrait?name=... URL (the common
 * case), a full URL string otherwise, or null. extraBlob holds only the
 * search text that cannot be rebuilt from the tuple fields themselves
 * (bio/notes/nicknames for people, summary/channel/studio for
 * productions); the full normalized blob is rebuilt on load.
 * Optional fields are null when absent. The shared archive itself is
 * untouched: /api/archive, /api/ping and the daily agents keep using it.
 */
export const SEARCH_SNAPSHOT_VERSION = 1;

/** Client falls back to /api/search when the snapshot is older than this. */
export const SEARCH_SNAPSHOT_MAX_AGE_MS = 2 * 60 * 60 * 1000;

type ImageField = string | 1 | null;

type PersonTuple = [
  string,
  string,
  string | null,
  string | null,
  string | null,
  ImageField,
  number[],
  number[],
  string,
];

type ProductionTuple = [
  string,
  string,
  string | null,
  number,
  number | null,
  number,
  number[],
  ImageField,
  number | null,
  AirStatus | null,
  string,
];

type CharacterTuple = [string, number[]];

export interface SearchSnapshot {
  version: number;
  generatedAt: string;
  hash: string;
  dict: string[];
  people: PersonTuple[];
  productions: ProductionTuple[];
  characters: CharacterTuple[];
}

/** Small stable hash (cyrb53) — enough to version the snapshot file. */
function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

function portraitImageField(
  imageUrl: string | undefined,
  name: string,
  idParam: "personId" | "productionId",
  id: string
): ImageField {
  if (!imageUrl) return null;
  const derivable = `/api/portrait?name=${encodeURIComponent(name).replace(/%20/g, "+")}&${idParam}=${encodeURIComponent(id)}`;
  return imageUrl === derivable ? 1 : imageUrl;
}

function expandImageField(
  image: ImageField,
  name: string,
  idParam: "personId" | "productionId",
  id: string
): string | undefined {
  if (image === null) return undefined;
  if (image === 1) {
    return `/api/portrait?name=${encodeURIComponent(name).replace(/%20/g, "+")}&${idParam}=${encodeURIComponent(id)}`;
  }
  return image;
}

export function buildSearchSnapshot(
  data: ArchiveData,
  generatedAt = new Date().toISOString()
): SearchSnapshot {
  const personIndexById = new Map(data.people.map((p, i) => [p.id, i]));
  const productionIndexById = new Map(
    data.productions.map((p, i) => [p.id, i])
  );

  const dict: string[] = [];
  const dictIndexByValue = new Map<string, number>();
  const dictIdx = (value: string): number => {
    let idx = dictIndexByValue.get(value);
    if (idx === undefined) {
      idx = dict.length;
      dict.push(value);
      dictIndexByValue.set(value, idx);
    }
    return idx;
  };

  const people: PersonTuple[] = data.people.map((person) => [
    person.id,
    person.name,
    person.nameOriginal || null,
    person.birthDate || null,
    person.deathDate || null,
    portraitImageField(person.imageUrl, person.name, "personId", person.id),
    (person.activities || []).map(dictIdx),
    (person.tags || []).map(dictIdx),
    normalizeSearchText(
      [
        ...(person.nicknames || []),
        person.bio,
        ...(person.ishimNotes || []).flatMap((n) => n.items),
      ]
        .filter(Boolean)
        .join(" ")
    ),
  ]);

  const productions: ProductionTuple[] = data.productions.map(
    (production) => [
      production.id,
      production.title,
      production.originalTitle || null,
      production.year,
      production.endYear ?? null,
      dictIdx(production.kind),
      (production.genres || []).map(dictIdx),
      portraitImageField(
        production.imageUrl,
        production.title,
        "productionId",
        production.id
      ),
      production.dubbingStudio ? dictIdx(production.dubbingStudio) : null,
      production.airStatus || null,
      normalizeSearchText(
        [production.summary, production.channel, production.studio]
          .filter(Boolean)
          .join(" ")
      ),
    ]
  );

  const characterPairsByName = new Map<string, number[]>();
  const seenCharacters = new Set<string>();
  for (const credit of data.credits) {
    if (!credit.characterName) continue;
    const personIndex = personIndexById.get(credit.personId);
    const productionIndex = productionIndexById.get(credit.productionId);
    if (personIndex === undefined || productionIndex === undefined) continue;
    const name = normalizeSearchText(credit.characterName);
    const key = `${name}|${personIndex}|${productionIndex}`;
    if (seenCharacters.has(key)) continue;
    seenCharacters.add(key);
    const pairs = characterPairsByName.get(name) || [];
    pairs.push(personIndex, productionIndex);
    characterPairsByName.set(name, pairs);
  }
  const characters: CharacterTuple[] = [...characterPairsByName.entries()];

  const body = JSON.stringify({ dict, people, productions, characters });
  return {
    version: SEARCH_SNAPSHOT_VERSION,
    generatedAt,
    hash: hashText(body),
    dict,
    people,
    productions,
    characters,
  };
}

export interface LoadedSearchSnapshot {
  generatedAt: string;
  hash: string;
  data: ArchiveData;
  index: SearchIndex;
}

/** Rehydrate a snapshot into slim entities plus the prebuilt index. */
export function loadSearchSnapshot(
  snapshot: SearchSnapshot
): LoadedSearchSnapshot {
  if (snapshot.version !== SEARCH_SNAPSHOT_VERSION) {
    throw new Error(`Unsupported search snapshot version ${snapshot.version}`);
  }
  const dict = snapshot.dict || [];
  const fromDict = (idx: number) => dict[idx] || "";

  const people: Person[] = snapshot.people.map((tuple) => ({
    id: tuple[0],
    name: tuple[1],
    nameOriginal: tuple[2] || undefined,
    birthDate: tuple[3] || undefined,
    deathDate: tuple[4] || undefined,
    imageUrl: expandImageField(tuple[5], tuple[1], "personId", tuple[0]),
    activities: (tuple[6] || []).map(
      (idx) => fromDict(idx) as ActivityCategory
    ),
    tags: (tuple[7] || []).map(fromDict),
    nicknames: [],
    bio: "",
    createdAt: "",
    updatedAt: "",
  }));

  const productions: Production[] = snapshot.productions.map((tuple) => ({
    id: tuple[0],
    title: tuple[1],
    originalTitle: tuple[2] || undefined,
    year: tuple[3],
    endYear: tuple[4] ?? undefined,
    kind: fromDict(tuple[5]) as ProductionKind,
    genres: (tuple[6] || []).map(fromDict),
    imageUrl: expandImageField(tuple[7], tuple[1], "productionId", tuple[0]),
    dubbingStudio: tuple[8] === null ? undefined : fromDict(tuple[8]),
    airStatus: tuple[9] || undefined,
    summary: "",
    createdAt: "",
    updatedAt: "",
  }));

  const data: ArchiveData = {
    people,
    productions,
    credits: [],
    contributions: [],
  };

  const creditCharacters: SearchIndex["creditCharacters"] = [];
  for (const [name, pairs] of snapshot.characters) {
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      const person = people[pairs[i]];
      const production = productions[pairs[i + 1]];
      if (!person || !production) continue;
      creditCharacters.push({
        name,
        personId: person.id,
        productionId: production.id,
      });
    }
  }

  const index: SearchIndex = {
    personById: new Map(people.map((p) => [p.id, p])),
    productionById: new Map(productions.map((p) => [p.id, p])),
    // Rebuild the full normalized blob from tuple fields + extra text,
    // mirroring personSearchBlob/productionSearchBlob in search.ts.
    personBlobs: snapshot.people.map((tuple, i) =>
      normalizeSearchText(
        [
          people[i].name,
          people[i].nameOriginal,
          ...people[i].tags,
          ...people[i].activities.map((a) => ACTIVITY_LABELS[a] || a),
          ...people[i].activities.flatMap(
            (a) => ACTIVITY_SEARCH_ALIASES[a] || []
          ),
          tuple[8],
        ]
          .filter(Boolean)
          .join(" ")
      )
    ),
    productionBlobs: snapshot.productions.map((tuple, i) =>
      normalizeSearchText(
        [
          productions[i].title,
          productions[i].originalTitle,
          productions[i].dubbingStudio,
          String(productions[i].year || ""),
          productions[i].endYear ? String(productions[i].endYear) : "",
          productionKindLabel(productions[i].kind),
          ...productions[i].genres,
          tuple[10],
        ]
          .filter(Boolean)
          .join(" ")
      )
    ),
    creditCharacters,
  };

  return {
    generatedAt: snapshot.generatedAt,
    hash: snapshot.hash,
    data,
    index,
  };
}

export function searchSnapshot(
  loaded: LoadedSearchSnapshot,
  query: string
): SearchResults {
  return searchIndexedArchive(loaded.data, loaded.index, query);
}

export function isSearchSnapshotFresh(
  generatedAt: string,
  now = Date.now()
): boolean {
  const generated = Date.parse(generatedAt);
  if (!Number.isFinite(generated)) return false;
  return now - generated <= SEARCH_SNAPSHOT_MAX_AGE_MS;
}
