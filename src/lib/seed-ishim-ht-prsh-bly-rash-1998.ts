import { canonicalPersonName } from "./aliases";
import { assignBillingOrders } from "./credit-order";
import { normalizePersonName } from "./dedupe";
import { slugify } from "./ids";
import { portrait } from "./portrait";
import type {
  ActivityCategory,
  ArchiveData,
  Credit,
  CreditRole,
  Person,
  Production,
} from "./types";
import { roleToActivity } from "./types";

const NOW = "2026-12-15T00:00:00.000Z";
const SOURCE_NOTE = "ערוץ הופ תמיר";
const SOURCE_URL =
  "https://sites.google.com/view/hoptamir/%D7%A4%D7%A8%D7%A9-%D7%91%D7%9C%D7%99-%D7%A8%D7%90%D7%A9-1998-%D7%90%D7%99%D7%A9%D7%99%D7%9D";

/** «פרש בלי ראש (1998)» — עמוד הופ תמיר. */
export const HEADLESS_HORSEMAN_1998_ID = "ht-prsh-bly-rash";

type CreditRow = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
};

function lead(personName: string, role: CreditRole, heading: string): CreditRow {
  return { personName, role, heading };
}

function dub(personName: string, character?: string): CreditRow {
  return { personName, role: "dubber", heading: "מדבבים", character };
}

const SHOW: Production = {
  id: HEADLESS_HORSEMAN_1998_ID,
  title: "פרש בלי ראש",
  year: 1998,
  kind: "film_dubbed_foreign",
  summary:
    "איקאבוד קריין המורה הכחוש חולם לכבוש את לבה של קטרינה החמודה עד שברום בונס מנסה לגנוב אותה ממנו.",
  runtimeMinutes: 25,
  genres: ["אנימציה", "ילדים", "מדובב - זר", "מוזיקלי", "קומדיה"],
  ishimClassic: true,
  imageUrl: portrait("פרש בלי ראש"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: SOURCE_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

/** סדר העמוד: בימוי דיבוב, הפקת דיבוב, ואז מדבבים (מספר — אלי גורנשטיין). */
const CREDITS: CreditRow[] = [
  lead("שפרירה זכאי", "dub_director", "בימוי דיבוב"),
  lead("שפרירה זכאי", "producer", "הפקת דיבוב"),
  dub("אלי גורנשטיין", "מספר"),
];

function activitiesFor(role: CreditRole): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === "film" ? ["film"] : [activity, "film"];
}

function stubPerson(name: string, role: CreditRole): Person {
  const canonical = canonicalPersonName(name);
  return {
    id: `ht-${slugify(canonical) || "person"}`,
    name: canonical,
    nicknames: [],
    bio: "",
    tags: ["דיבוב", "הופ תמיר"],
    activities: activitiesFor(role),
    sourceNote: SOURCE_NOTE,
    sourceUrl: SOURCE_URL,
    imageUrl: portrait(canonical),
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function resolvePersonId(
  name: string,
  role: CreditRole,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  const canonical = canonicalPersonName(name);
  const key = normalizePersonName(canonical);
  const existing = key ? byName.get(key) : undefined;
  if (existing) return existing.id;
  let person = stubPerson(name, role);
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

function isShow(production: Production): boolean {
  if (production.id === HEADLESS_HORSEMAN_1998_ID) return true;
  const title = production.title.replace(/\s+/g, " ").replace(/אישים/g, "").trim();
  return title === "פרש בלי ראש" && production.year === 1998;
}

/** פרש בלי ראש (1998) — מעמוד הופ תמיר. */
export function applyIshimHeadlessHorseman1998(data: ArchiveData): ArchiveData {
  const productions = [...data.productions];
  const found = productions.filter(isShow);
  const previous = found.find((item) => item.id === SHOW.id) || found[0];
  const kept = productions.filter((item) => !isShow(item));
  kept.push({
    ...SHOW,
    imageUrl: previous?.imageUrl || SHOW.imageUrl,
    createdAt: previous?.createdAt || NOW,
    updatedAt: NOW,
  });

  const people = [...data.people];
  const byId = new Map(people.map((person) => [person.id, person]));
  const byName = new Map<string, Person>();
  for (const person of people) {
    byName.set(normalizePersonName(person.name), person);
    byName.set(normalizePersonName(canonicalPersonName(person.name)), person);
    for (const nick of person.nicknames || []) {
      const nickKey = normalizePersonName(nick);
      if (nickKey && !byName.has(nickKey)) byName.set(nickKey, person);
    }
  }

  const replacedIds = new Set(found.map((item) => item.id));
  replacedIds.add(SHOW.id);
  const credits: Credit[] = assignBillingOrders(
    CREDITS.map((row) => ({
      personId: resolvePersonId(row.personName, row.role, people, byName, byId),
      productionId: SHOW.id,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: SHOW.year,
    }))
  );

  return {
    ...data,
    people,
    productions: kept,
    credits: [
      ...data.credits.filter((credit) => !replacedIds.has(credit.productionId)),
      ...credits,
    ],
  };
}
