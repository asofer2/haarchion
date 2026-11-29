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

const NOW = "2026-11-29T00:00:00.000Z";
/**
 * הבובודים (2002). עמוד הופ תמיר בשם הזה מציג את צוות פוקהונטס 2,
 * ולכן הליהוק נשען על ארכיון אישים: גמדים בספינה מעופפת.
 */
export const HBOBODIM_2002_ID = "ht-hbvbvdym";
const TITLE = "הבובודים";
const YEAR = 2002;
const SOURCE_NOTE = "אישים";

type CreditRow = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
};

/** ליהוק מארכיון אישים. בלי דמות — השם מופיע ברשימת ההפקה בלי שיוך. */
const CREDITS: CreditRow[] = [
  { personName: "ניקו בר", role: "dub_director", heading: "בימוי דיבוב" },
  { personName: "אורית יואלי סנה", role: "producer", heading: "הפקת דיבוב" },
  { personName: "יעקב בוך", role: "dubber", heading: "מדבבים", character: "קפטן בוב / דמויות שונות" },
  { personName: "שמעון כהן", role: "dubber", heading: "מדבבים", character: "קורניליוס / דמויות שונות" },
  { personName: "גיא פרידמן", role: "dubber", heading: "מדבבים" },
  { personName: "טליה גיחון", role: "dubber", heading: "מדבבים" },
  { personName: "מיכל לוי", role: "dubber", heading: "מדבבים", character: "פטרונלה" },
  { personName: "עדי וייס", role: "dubber", heading: "מדבבים" },
  { personName: "רוברט הניג", role: "dubber", heading: "מדבבים", character: "פריץ / איין / רב בוב / דמויות שונות" },
  { personName: "איילת קורץ", role: "dubber", heading: "מדבבים" },
  { personName: "ניקו בר", role: "dubber", heading: "מדבבים", character: "ד\"ר בוב / מספר" },
  { personName: "רמה מסינגר", role: "singer", heading: "מוזיקה", character: "שיר פתיחה (ביצוע)" },
  { personName: "שמוליק טנא", role: "composer", heading: "מוזיקה", character: "שיר פתיחה (ניהול מוזיקלי)" },
  { personName: "עמרי כהן", role: "singer", heading: "מוזיקה" },
];

const PRODUCTION: Production = {
  id: HBOBODIM_2002_ID,
  title: TITLE,
  year: YEAR,
  kind: "series_dubbed_foreign",
  summary: "הבובודים הם חבורת גמדים שמפליגה על ספינה מעופפת אי שם ברחבי החלל",
  genres: ["אנימציה", "הרפתקאות", "ילדים", "מדובב - זר", "קומדיה"],
  ishimClassic: true,
  imageUrl: portrait(TITLE),
  sourceNote: SOURCE_NOTE,
  createdAt: NOW,
  updatedAt: NOW,
};

function isThisProduction(production: Production): boolean {
  if (production.id === HBOBODIM_2002_ID) return true;
  if (production.title !== TITLE || production.year !== YEAR) return false;
  return production.endYear == null || production.endYear === YEAR;
}

function activitiesFor(role: CreditRole): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === "series" ? ["series"] : [activity, "series"];
}

function stubPerson(name: string, role: CreditRole): Person {
  const canonical = canonicalPersonName(name);
  return {
    id: `ht-${slugify(canonical) || "person"}`,
    name: canonical,
    nicknames: [],
    bio: "",
    tags: ["דיבוב"],
    activities: activitiesFor(role),
    sourceNote: SOURCE_NOTE,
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
  const existing = byName.get(normalizePersonName(name));
  if (existing) return existing.id;

  let person = stubPerson(name, role);
  if (byId.has(person.id) && byId.get(person.id)!.name !== person.name) {
    person = { ...person, id: `${person.id}-${slugify(person.name).slice(0, 8)}` };
  }
  if (!byId.has(person.id)) {
    people.push(person);
    byId.set(person.id, person);
    byName.set(normalizePersonName(person.name), person);
  }
  return person.id;
}

/** הבובודים (2002) — מעדכן את ערך הארכיון ומחליף ליהוק פוקהונטס שנכנס מעמוד הופ שגוי. */
export function applyIshimHbobodim2002(data: ArchiveData): ArchiveData {
  const productions = [...data.productions];
  const duplicateIds = new Set<string>();

  for (let i = 0; i < productions.length; i++) {
    const production = productions[i];
    if (!isThisProduction(production)) continue;
    if (production.id !== HBOBODIM_2002_ID) duplicateIds.add(production.id);
    productions[i] = {
      ...production,
      ...PRODUCTION,
      id: HBOBODIM_2002_ID,
      imageUrl: production.imageUrl || PRODUCTION.imageUrl,
      createdAt: production.createdAt || NOW,
      updatedAt: NOW,
    };
  }

  if (!productions.some((production) => production.id === HBOBODIM_2002_ID)) {
    productions.push(PRODUCTION);
  }

  const keptProductions = productions.filter(
    (production) =>
      production.id === HBOBODIM_2002_ID || !duplicateIds.has(production.id)
  );

  const people = [...data.people];
  const byId = new Map(people.map((person) => [person.id, person]));
  const byName = new Map(
    people.map((person) => [normalizePersonName(person.name), person] as const)
  );

  const credits: Credit[] = assignBillingOrders(
    CREDITS.map((row) => ({
      personId: resolvePersonId(row.personName, row.role, people, byName, byId),
      productionId: HBOBODIM_2002_ID,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: YEAR,
    }))
  );

  return {
    ...data,
    people,
    productions: keptProductions,
    credits: [
      ...data.credits.filter((credit) => {
        if (credit.productionId === HBOBODIM_2002_ID) return false;
        return !duplicateIds.has(credit.productionId);
      }),
      ...credits,
    ],
  };
}
