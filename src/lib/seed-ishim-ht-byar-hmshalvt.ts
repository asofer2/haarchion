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

const NOW = "2026-12-17T00:00:00.000Z";
const SOURCE_NOTE = "ערוץ הופ תמיר";
const SOURCE_URL =
  "https://sites.google.com/view/hoptamir/%D7%94%D7%A8%D7%A4%D7%AA%D7%A7%D7%90%D7%95%D7%AA-%D7%91%D7%99%D7%A2%D7%A8-%D7%94%D7%9E%D7%A9%D7%90%D7%9C%D7%95%D7%AA-2026-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const TITLE = "הרפתקאות ביער המשאלות";
export const WISH_FOREST_ID = "ishim-hrptkavt-byar-hmshalvt";

type CreditRow = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
};

/**
 * בין ה-h1 «הרפתקאות ביער המשאלות (1992) אישים» לסוף העמוד.
 * «יעיעקב שם טוב» בעמוד — יעקב שם טוב. «ילדות נוספות» בלי שם.
 * אהרון פררה חותם אחרי הציטוטים, לא תחת מוזיקה.
 */
const CREDITS: CreditRow[] = [
  { personName: "יעקב שם טוב", role: "dub_director", heading: "בימוי דיבוב" },
  { personName: "יעקב שם טוב", role: "producer", heading: "הפקת דיבוב" },
  {
    personName: "שמעון כהן",
    role: "dubber",
    heading: "מדבבים",
    character: "שומר היער / תימסרח / משאלונים נוספים",
  },
  {
    personName: "דב רייזר",
    role: "dubber",
    heading: "מדבבים",
    character: "ערפלף / משאלונים נוספים",
  },
  {
    personName: "אור אזולאי",
    role: "dubber",
    heading: "מדבבים",
    character: "דב-רוני / נבת / מישל / מיטל / משאלונים נוספים",
  },
  {
    personName: "אורלי קטן",
    role: "dubber",
    heading: "מדבבים",
    character: "בונבוני / נבנב / שועלונת / בונת / משאלונים נוספים",
  },
  { personName: "אסף קורמן", role: "dubber", heading: "מדבבים", character: "שועלול" },
  { personName: "ירון דגן", role: "dubber", heading: "מדבבים", character: "ילדים נוספים" },
  {
    personName: "טל שם טוב",
    role: "dubber",
    heading: "מדבבים אורחים",
    character: "משאלונים נוספים",
  },
  {
    personName: "אורנה כץ",
    role: "singer",
    heading: "מוזיקה",
    character: "שיר פתיחה (ביצוע)",
  },
];

const PRODUCTION: Production = {
  id: WISH_FOREST_ID,
  title: TITLE,
  year: 1992,
  kind: "series_dubbed_foreign",
  summary:
    "סיפורם של ילדים עם משאלות שמבקרים ביער המשאלות הקסום כדי להגשים אותם",
  genres: ["אנימציה", "הרפתקאות", "חינוכי", "ילדים", "מדובב - זר", "מוזיקלי", "פנטזיה"],
  originalTitle: "Sylvanian Families",
  channel: "ערוץ הילדים",
  runtimeMinutes: 22,
  episodeCount: 13,
  ishimClassic: true,
  ishimNotes: [
    {
      heading: "ציטוטים",
      items: [
        '"הביעו משאלה לפני השינה, ואולישלום לכם גזםשלום יל אתם תבקרו ביער המשאלות" - שומר היער בתחילת הפתיח',
        '"אתה קטן, קטנטן, פיצפון" - שומר היער',
        '"וכך מסתיים לו מסע נוסף אל יער המשאלות, וביקור נוסף אצל המשאלונים החמודים. להתראות לכם, ושכל חלומותיכם תתגשמנה" - שומר היער לקראת סוף כל פרק',
      ],
    },
  ],
  entryAuthors: ["אהרון פררה"],
  imageUrl: portrait(TITLE),
  sourceNote: SOURCE_NOTE,
  sourceUrl: SOURCE_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

function activitiesFor(role: CreditRole): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === "film" ? ["film"] : [activity, "film"];
}

function stubPerson(name: string, role: CreditRole): Person {
  return {
    id: `ht-${slugify(name) || "person"}`,
    name,
    nicknames: [],
    bio: "",
    tags: ["דיבוב", "הופ תמיר"],
    activities: activitiesFor(role),
    sourceNote: SOURCE_NOTE,
    sourceUrl: SOURCE_URL,
    imageUrl: portrait(name),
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
  if (byId.has(person.id) && byId.get(person.id)!.name !== name) {
    person = { ...person, id: `${person.id}-2` };
  }
  if (!byId.has(person.id)) {
    people.push(person);
    byId.set(person.id, person);
    byName.set(normalizePersonName(name), person);
  }
  return person.id;
}

function isWishForest(production: Production): boolean {
  if (production.id === WISH_FOREST_ID) return true;
  const title = production.title.replace(/\s+/g, " ").replace(/אישים/g, "").trim();
  return title === TITLE;
}

/** הרפתקאות ביער המשאלות (1992) — סנכרון לעמוד הופ תמיר. כתובת העמוד אומרת 2026. */
export function applyIshimWishForestDubberOrder(data: ArchiveData): ArchiveData {
  const productions = [...data.productions];
  const found = productions.filter(isWishForest);
  const previous =
    found.find((item) => item.id === WISH_FOREST_ID) ||
    found.find((item) => item.year === 1992) ||
    found[0];
  const kept = productions.filter((item) => !isWishForest(item));
  kept.push({
    ...PRODUCTION,
    imageUrl: previous?.imageUrl || PRODUCTION.imageUrl,
    createdAt: previous?.createdAt || NOW,
    updatedAt: NOW,
  });
  const replacedIds = new Set(found.map((item) => item.id));
  replacedIds.add(WISH_FOREST_ID);

  const people = [...data.people];
  const byId = new Map(people.map((person) => [person.id, person]));
  const byName = new Map<string, Person>();
  for (const person of people) {
    byName.set(normalizePersonName(person.name), person);
    for (const nick of person.nicknames || []) {
      const key = normalizePersonName(nick);
      if (key && !byName.has(key)) byName.set(key, person);
    }
  }

  const credits: Credit[] = assignBillingOrders(
    CREDITS.map((row) => ({
      personId: resolvePersonId(row.personName, row.role, people, byName, byId),
      productionId: WISH_FOREST_ID,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: 1992,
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
