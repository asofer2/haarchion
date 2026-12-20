import nuritJson from "@/data/nurit-cohen.json";
import ladyTrampJson from "@/data/lady-tramp-1989.json";
import dumboJson from "@/data/dumbo-flying-1989.json";
import emperorJson from "@/data/emperors-new-clothes-2004.json";
import danJson from "@/data/dan-scientist.json";
import loraxJson from "@/data/lorax-2012.json";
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

const NOW = "2026-12-20T00:00:00.000Z";

export const NURIT_COHEN_ID = "nvryt-khn";
export const LADY_TRAMP_1989_FALLBACK_ID = "ishim-hyphpyyh-vhychpn";
export const DUMBO_FLYING_1989_FALLBACK_ID = "ishim-dmbv-hpyl-hmavpf";
export const EMPEROR_CLOTHES_2004_FALLBACK_ID = "ishim-bgdy-hmlk-hchdshym";
export const DAN_SCIENTIST_FALLBACK_ID = "ishim-dn-mdan";
export const LORAX_ID = "lorax-he";

const NURIT_URL =
  "https://web.archive.org/web/20210506002635/https://www.ishim.co.il/p.php?s=%D7%A0%D7%95%D7%A8%D7%99%D7%AA+%D7%9B%D7%94%D7%9F%23%D7%A9%D7%97%D7%A7%D7%A0%D7%99%D7%AA";
const LADY_TRAMP_URL =
  "https://web.archive.org/web/20210807181756/https://www.ishim.co.il/m.php?s=%D7%94%D7%99%D7%A4%D7%94%D7%A4%D7%99%D7%99%D7%94+%D7%95%D7%94%D7%99%D7%97%D7%A4%D7%9F";
const DUMBO_URL =
  "https://web.archive.org/web/20210806202923/https://www.ishim.co.il/m.php?s=%D7%93%D7%9E%D7%91%D7%95+%D7%94%D7%A4%D7%99%D7%9C+%D7%94%D7%9E%D7%A2%D7%95%D7%A4%D7%A3";
const EMPEROR_URL =
  "https://web.archive.org/web/20210806202743/https://www.ishim.co.il/m.php?s=%D7%91%D7%92%D7%93%D7%99+%D7%94%D7%9E%D7%9C%D7%9A+%D7%94%D7%97%D7%93%D7%A9%D7%99%D7%9D";
const DAN_URL =
  "https://web.archive.org/web/20210727223124/https://www.ishim.co.il/m.php?s=%D7%93%D7%9F+%D7%9E%D7%93%D7%A2%D7%9F";
const LORAX_URL =
  "https://web.archive.org/web/20210614053539/https://www.ishim.co.il/m.php?s=%D7%94%D7%9C%D7%95%D7%A8%D7%A7%D7%A1";

const PREFERRED_PERSON_ID: Record<string, string> = {
  "נורית כהן": NURIT_COHEN_ID,
  "לירון לב": "liron-lev",
  "שמעון כהן": "ht-shmavn-khn",
  "יעל בן ארי": "yael-ben-aryeh",
  "יעל בן אריה": "yael-ben-aryeh",
  "רותי הולצמן": "ht-rvty-hvltzmn",
  "הדס מוזס": "ht-hds-mvzs",
  "נועה גורן": "ht-nva-gvrn",
  "אמנון וולף": "amnvn-vvlf",
  "אורי יניב": "avry-ynyb",
  "אברהם מור": "abrhm-mvr",
  "נורית בנאי קורן": "ht-nvryt-bnay-kvrn",
  "ליליאן ברטו": "ht-lylyan-brtv",
  "אפי בן ישראל": "ht-apy-bn-yshral",
};

const PREFERRED_PRODUCTION_BY_S: Record<string, string> = {
  הלורקס: LORAX_ID,
  "מולאן#1998": "mulan-he",
  "קטעים עם מיקי והחבר'ה": "ishim-ktaym-am-myky-vhchbrh",
};

type PersonCreditRow = {
  role: CreditRole;
  heading: string;
  year?: number;
  title: string;
  s?: string;
  character?: string;
};

type ProductionCreditRow = {
  personName: string;
  personS?: string;
  role: CreditRole;
  heading: string;
  character?: string;
  year?: number;
};

type ProductionPage = {
  title: string;
  originalTitle?: string;
  year: number;
  endYear?: number;
  kind: ProductionKind;
  summary: string;
  genres: string[];
  runtimeMinutes?: number;
  ishimKeys?: string[];
  ishimNotes?: { heading: string; items: string[] }[];
  channel?: string;
  entryAuthors?: string[];
  credits: ProductionCreditRow[];
};

const NURIT_CREDITS = nuritJson.credits as PersonCreditRow[];

function activitiesFor(role: CreditRole): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === "film" ? ["film"] : [activity, "film"];
}

function stubPerson(name: string, role: CreditRole, sourceUrl: string): Person {
  const canonical = canonicalPersonName(name);
  return {
    id: slugify(canonical) || `ishim-${slugify(name) || "person"}`,
    name: canonical,
    nicknames: [],
    bio: "",
    tags: ["אישים"],
    activities: activitiesFor(role),
    ishimClassic: true,
    sourceNote: ISHIM_CLASSIC_SOURCE,
    sourceUrl,
    imageUrl: portrait(canonical),
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function indexPeople(people: Person[]) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const byName = new Map<string, Person>();
  for (const person of people) {
    const keys = [
      normalizePersonName(person.name),
      normalizePersonName(canonicalPersonName(person.name)),
    ];
    for (const key of keys) {
      if (key && !byName.has(key)) byName.set(key, person);
    }
    for (const nick of person.nicknames || []) {
      const key = normalizePersonName(nick);
      if (key && !byName.has(key)) byName.set(key, person);
    }
  }
  return { byId, byName };
}

function resolvePersonId(
  name: string,
  role: CreditRole,
  sourceUrl: string,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  const preferred = PREFERRED_PERSON_ID[name] || PREFERRED_PERSON_ID[canonicalPersonName(name)];
  if (preferred && byId.has(preferred)) return preferred;

  const key = normalizePersonName(canonicalPersonName(name));
  const existing = key ? byName.get(key) : undefined;
  if (existing) return existing.id;

  let person = stubPerson(name, role, sourceUrl);
  if (byId.has(person.id) && byId.get(person.id)!.name !== person.name) {
    person = { ...person, id: `ishim-${person.id}` };
  }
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

function kindForPersonCredit(role: CreditRole): ProductionKind {
  if (role === "actor") return "tv_series";
  return "film_dubbed_foreign";
}

function fragmentYear(fragment: string): number | undefined {
  return /^\d{4}$/.test(fragment) ? Number(fragment) : undefined;
}

function resolvePersonProduction(
  row: PersonCreditRow,
  productions: Production[],
  byId: Map<string, Production>
): string {
  const s = row.s || row.title;
  const preferred = PREFERRED_PRODUCTION_BY_S[s] || PREFERRED_PRODUCTION_BY_S[row.title];
  if (preferred && byId.has(preferred)) return preferred;

  const fragment = s.includes("#") ? s.split("#")[1] || "" : "";
  const fragYear = fragmentYear(fragment);
  const titleMatches = productions.filter((production) => production.title === row.title);

  const narrowed = titleMatches.filter((production) => {
    if (row.title === "היפהפייה והיחפן" && production.year !== 1989) return false;
    if (row.title === "דמבו" || production.title === "דמבו") return false;
    if (row.title === "דן מדען" && production.title !== "דן מדען") return false;
    if (fragYear && production.year !== fragYear) return false;
    if (fragment && !fragYear && production.channel && production.channel !== fragment) {
      return production.year === row.year;
    }
    return true;
  });

  const pool = narrowed.length ? narrowed : titleMatches;
  const year = fragYear || row.year;
  const match =
    (year ? pool.find((production) => production.year === year) : undefined) ||
    (pool.length === 1 ? pool[0] : undefined) ||
    (year
      ? pool.find((production) => Math.abs(production.year - year) <= 2)
      : undefined) ||
    pool[0];
  if (match) return match.id;

  const created: Production = {
    id: `ishim-${slugify(row.title) || "prod"}`,
    title: row.title,
    year: row.year || 0,
    kind: kindForPersonCredit(row.role),
    summary: "",
    genres: [],
    createdAt: NOW,
    updatedAt: NOW,
  };
  let id = created.id;
  if (byId.has(id) && byId.get(id)!.title !== row.title) {
    id = `${created.id}-${row.year || "x"}`;
  }
  if (!byId.has(id)) {
    const production = { ...created, id };
    productions.push(production);
    byId.set(id, production);
  }
  return id;
}

function productionRecord(
  page: ProductionPage,
  id: string,
  sourceUrl: string,
  existing?: Production
): Production {
  return {
    ...existing,
    id,
    title: page.title,
    originalTitle: page.originalTitle || existing?.originalTitle,
    year: page.year,
    endYear: page.endYear,
    kind: page.kind,
    summary: page.summary,
    genres: page.genres,
    runtimeMinutes: page.runtimeMinutes,
    ishimKeys: page.ishimKeys,
    ishimNotes: page.ishimNotes,
    channel: page.channel || existing?.channel,
    ishimClassic: true,
    imageUrl: existing?.imageUrl || portrait(page.title, page.originalTitle, { kind: "film" }),
    entryAuthors: page.entryAuthors,
    sourceNote: ISHIM_CLASSIC_SOURCE,
    sourceUrl,
    createdAt: existing?.createdAt || NOW,
    updatedAt: NOW,
  };
}

function replaceMatchedProduction(
  productions: Production[],
  page: ProductionPage,
  fallbackId: string,
  sourceUrl: string,
  matches: (production: Production) => boolean
): { productions: Production[]; id: string; replacedIds: Set<string> } {
  const found = productions.filter(matches);
  const preferred =
    found.find((production) => production.id === fallbackId) ||
    found.find((production) => production.id === LORAX_ID && page.title === "הלורקס") ||
    found[0];
  const id = preferred?.id || fallbackId;
  const imageUrl = found.find((production) => production.imageUrl)?.imageUrl;
  const createdAt = found.find((production) => production.createdAt)?.createdAt;
  const record = productionRecord(page, id, sourceUrl, preferred);
  if (imageUrl) record.imageUrl = imageUrl;
  if (createdAt) record.createdAt = createdAt;
  const replacedIds = new Set(found.map((production) => production.id));
  replacedIds.add(id);
  return {
    productions: [...productions.filter((production) => !matches(production)), record],
    id,
    replacedIds,
  };
}

function creditsForProduction(
  page: ProductionPage,
  productionId: string,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>,
  sourceUrl: string
): Credit[] {
  return assignBillingOrders(
    page.credits.map((row) => ({
      personId: resolvePersonId(row.personName, row.role, sourceUrl, people, byName, byId),
      productionId,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: row.year ?? page.year,
    }))
  );
}

function applyNuritCohenPerson(data: ArchiveData): ArchiveData {
  const productions = [...data.productions];
  const prodById = new Map(productions.map((production) => [production.id, production]));
  const people = [...data.people];
  const { byId, byName } = indexPeople(people);

  const personId =
    (byId.has(NURIT_COHEN_ID) && NURIT_COHEN_ID) ||
    byName.get(normalizePersonName("נורית כהן"))?.id ||
    NURIT_COHEN_ID;

  const credits: Credit[] = NURIT_CREDITS.map((row) => ({
    personId,
    productionId: resolvePersonProduction(row, productions, prodById),
    role: row.role,
    heading: row.heading,
    characterName: row.character,
    year: row.year,
  }));

  let found = false;
  const nextPeople = people.map((person) => {
    if (person.id !== personId && person.name !== "נורית כהן") return person;
    found = true;
    return {
      ...person,
      id: person.id,
      name: "נורית כהן",
      birthDate: nuritJson.birthDate,
      deathDate: nuritJson.deathDate,
      tags: [...new Set([...(person.tags || []), ...(nuritJson.keys || [])])],
      activities: [
        ...new Set<ActivityCategory>([
          ...(person.activities || []),
          "acting",
          "dubbing",
          "film",
          "series",
        ]),
      ],
      ishimClassic: true,
      ishimNotes: nuritJson.ishimNotes,
      entryAuthors: nuritJson.entryAuthors,
      sourceNote: ISHIM_CLASSIC_SOURCE,
      sourceUrl: NURIT_URL,
      createdAt: person.createdAt || NOW,
      updatedAt: NOW,
    };
  });

  if (!found) {
    nextPeople.push({
      id: NURIT_COHEN_ID,
      name: "נורית כהן",
      nicknames: [],
      birthDate: nuritJson.birthDate,
      deathDate: nuritJson.deathDate,
      bio: "",
      tags: nuritJson.keys || [],
      activities: ["acting", "dubbing", "film", "series"] as ActivityCategory[],
      ishimClassic: true,
      ishimNotes: nuritJson.ishimNotes,
      entryAuthors: nuritJson.entryAuthors,
      sourceNote: ISHIM_CLASSIC_SOURCE,
      sourceUrl: NURIT_URL,
      imageUrl: portrait("נורית כהן"),
      createdAt: NOW,
      updatedAt: NOW,
    });
  }

  return {
    ...data,
    people: nextPeople,
    productions,
    credits: [...data.credits.filter((credit) => credit.personId !== personId), ...credits],
  };
}

function applyProductionPage(
  data: ArchiveData,
  page: ProductionPage,
  fallbackId: string,
  sourceUrl: string,
  matches: (production: Production) => boolean
): ArchiveData {
  const people = [...data.people];
  const { byId, byName } = indexPeople(people);
  const replaced = replaceMatchedProduction(
    data.productions,
    page,
    fallbackId,
    sourceUrl,
    matches
  );
  return {
    ...data,
    people,
    productions: replaced.productions,
    credits: [
      ...data.credits.filter((credit) => !replaced.replacedIds.has(credit.productionId)),
      ...creditsForProduction(page, replaced.id, people, byName, byId, sourceUrl),
    ],
  };
}

function isLadyTramp1989(production: Production): boolean {
  if (production.title !== "היפהפייה והיחפן") return false;
  if (production.year === 2022) return false;
  return production.year === 1989 || production.id === LADY_TRAMP_1989_FALLBACK_ID;
}

function isDumboFlying1989(production: Production): boolean {
  return production.title === "דמבו הפיל המעופף" && production.year === 1989;
}

function isEmperorClothes2004(production: Production): boolean {
  if (production.title !== "בגדי המלך החדשים") return false;
  if (production.channel === "קנון") return false;
  return production.year === 2004 || production.id === EMPEROR_CLOTHES_2004_FALLBACK_ID;
}

function isDanScientist(production: Production): boolean {
  return production.title === "דן מדען";
}

function isLorax2012(production: Production): boolean {
  if (production.id === LORAX_ID) return true;
  return production.title === "הלורקס" && production.year === 2012;
}

/** נורית כהן + חמש הפקות מדפי אישים בארכיון. מעדכן במקום, בלי כפילויות. */
export function applyIshimNuritCohenPages(data: ArchiveData): ArchiveData {
  const withPerson = applyNuritCohenPerson(data);
  const withLady = applyProductionPage(
    withPerson,
    ladyTrampJson as ProductionPage,
    LADY_TRAMP_1989_FALLBACK_ID,
    LADY_TRAMP_URL,
    isLadyTramp1989
  );
  const withDumbo = applyProductionPage(
    withLady,
    dumboJson as ProductionPage,
    DUMBO_FLYING_1989_FALLBACK_ID,
    DUMBO_URL,
    isDumboFlying1989
  );
  const withEmperor = applyProductionPage(
    withDumbo,
    emperorJson as ProductionPage,
    EMPEROR_CLOTHES_2004_FALLBACK_ID,
    EMPEROR_URL,
    isEmperorClothes2004
  );
  const withDan = applyProductionPage(
    withEmperor,
    danJson as ProductionPage,
    DAN_SCIENTIST_FALLBACK_ID,
    DAN_URL,
    isDanScientist
  );
  return applyProductionPage(
    withDan,
    loraxJson as ProductionPage,
    LORAX_ID,
    LORAX_URL,
    isLorax2012
  );
}
