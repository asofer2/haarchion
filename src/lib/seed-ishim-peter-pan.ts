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

const NOW = "2026-12-17T00:00:00.000Z";
/** פיטר פן (2013) — ערוץ הילדים. לא הסדרה החינוכית 1990–1991. */
export const PETER_PAN_ID = "ht-pytr-pn-2013";
const TITLE = "פיטר פן";
const YEAR = 2013;
const SOURCE_URL =
  "https://sites.google.com/view/hoptamir/%D7%A4%D7%99%D7%98%D7%A8-%D7%A4%D7%9F-2013";
const SOURCE_NOTE = "ערוץ הופ תמיר";

type CreditRow = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
};

/**
 * עמוד הופ תמיר, מה-h1 «פיטר פן (2013)» ועד סוף העמוד.
 * «ליאור חקון» מודגש בשני מקטעים («לי» + «אור חקון») וזה השם שמוצג.
 */
const CREDITS: CreditRow[] = [
  { personName: "אפי בן ישראל", role: "dub_director", heading: "בימוי דיבוב" },
  { personName: "ענבר שטגר עזרא", role: "producer", heading: "הפקת דיבוב" },
  { personName: "דניאל מורשת", role: "dubber", heading: "מדבבים", character: "פיטר פן" },
  { personName: "שירה נאור", role: "dubber", heading: "מדבבים", character: "וונדי דארלינג" },
  { personName: "אייל לייבין", role: "dubber", heading: "מדבבים", character: "ג'ון דארלינג" },
  { personName: "שקד פרסי", role: "dubber", heading: "מדבבים", character: "מייקל דארלינג" },
  { personName: "ספיר דרמון", role: "dubber", heading: "מדבבים", character: "טינקרבל" },
  {
    personName: "טליה ברקאי",
    role: "dubber",
    heading: "מדבבים",
    character: "טייגר לילי / בייבי",
  },
  { personName: "עדן גמליאל", role: "dubber", heading: "מדבבים", character: "סינתיה" },
  { personName: "איטן גרינברג", role: "dubber", heading: "מדבבים", character: "צ'אבס" },
  { personName: "מייה קדוש", role: "dubber", heading: "מדבבים", character: "מירה" },
  { personName: "שחר קדוש", role: "dubber", heading: "מדבבים", character: "מאיה" },
  {
    personName: "גיא רושיניאק",
    role: "dubber",
    heading: "מדבבים",
    character: "סטרינגבין / אסבג'ורן",
  },
  { personName: "ענת ניב", role: "dubber", heading: "מדבבים", character: "גברת דארלינג" },
  { personName: "צביקה פורמן", role: "dubber", heading: "מדבבים", character: "קפטן הוק" },
  { personName: "יואב בר לב", role: "dubber", heading: "מדבבים", character: "סמי" },
  { personName: "ליאור חקון", role: "dubber", heading: "מדבבים", character: "ג'ייק" },
  { personName: "דניאל מגון", role: "dubber", heading: "מדבבים", character: "דאגאן" },
  { personName: "סער בדישי", role: "dubber", heading: "מדבבים", character: "צ'ולון" },
  { personName: "תמיר סופר", role: "dubber", heading: "מדבבים", character: "ג'ארו" },
  {
    personName: "ספיר דרמון",
    role: "singer",
    heading: "מוזיקה",
    character: "שיר פתיחה (ביצוע)",
  },
  {
    personName: "אפי בן ישראל",
    role: "composer",
    heading: "מוזיקה",
    character: "שיר פתיחה (ניהול מוזיקלי)",
  },
];

const PRODUCTION: Production = {
  id: PETER_PAN_ID,
  title: TITLE,
  year: YEAR,
  kind: "series_dubbed_foreign",
  summary:
    "פיטר פן, הילד הנצחי, לוקח את ילדי משפחת דארלינג להרפתקה קסומה בארץ לעולם לא",
  genres: ["אנימציה", "הרפתקאות", "ילדים", "מדובב - זר"],
  channel: "ערוץ הילדים",
  runtimeMinutes: 23,
  episodeCount: 26,
  ishimNotes: [
    {
      heading: "כללי",
      items: ["* לתשומת לבך: קיים עוד פיטר פן"],
    },
  ],
  ishimClassic: true,
  imageUrl: portrait(TITLE, "Peter Pan"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: SOURCE_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

function normTitle(title: string): string {
  return title
    .replace(/['׳:]/g, "")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** פיטר פן 2013 בלבד. לא נוגעים ב-ht-peter-pan-adventures (1990–1991). */
function isThisShow(production: Production): boolean {
  if (production.id === "ht-peter-pan-adventures") return false;
  if (production.id === "ishim-pytr-pn-chynvkyt") return false;
  if (production.id === "ishim-pytr-pn-1990") return false;
  if (production.id === "ishim-pytr-pn-dysny") return false;
  if (production.id === PETER_PAN_ID) return true;
  if (production.id === "ishim-pytr-pn-arvts-hyldym") return true;
  if (normTitle(production.title) !== normTitle(TITLE)) return false;
  return production.year === YEAR;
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
  const key = normalizePersonName(canonicalPersonName(name));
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

/** פיטר פן (2013) — מעמוד הופ תמיר. מעדכן הפקה קיימת של אותה שנה, בלי כפילות. */
export function applyIshimPeterPan(data: ArchiveData): ArchiveData {
  const productions = [...data.productions];
  let imageUrl: string | undefined;
  let createdAt: string | undefined;

  for (const production of productions) {
    if (!isThisShow(production)) continue;
    if (production.imageUrl) imageUrl = imageUrl || production.imageUrl;
    if (production.createdAt) createdAt = createdAt || production.createdAt;
  }

  const replacedIds = new Set(
    productions.filter(isThisShow).map((production) => production.id)
  );
  const kept = productions.filter((production) => !isThisShow(production));
  kept.push({
    ...PRODUCTION,
    imageUrl: imageUrl || PRODUCTION.imageUrl,
    createdAt: createdAt || NOW,
    updatedAt: NOW,
  });

  const people = [...data.people];
  const byId = new Map(people.map((person) => [person.id, person]));
  const byName = new Map<string, Person>();
  for (const person of people) {
    const key = normalizePersonName(person.name);
    if (key && !byName.has(key)) byName.set(key, person);
    const canonical = normalizePersonName(canonicalPersonName(person.name));
    if (canonical && !byName.has(canonical)) byName.set(canonical, person);
    for (const nick of person.nicknames || []) {
      const nickKey = normalizePersonName(nick);
      if (nickKey && !byName.has(nickKey)) byName.set(nickKey, person);
    }
  }

  const credits: Credit[] = assignBillingOrders(
    CREDITS.map((row) => ({
      personId: resolvePersonId(row.personName, row.role, people, byName, byId),
      productionId: PETER_PAN_ID,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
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
