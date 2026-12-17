import { assignBillingOrders } from "./credit-order";
import { canonicalPersonName } from "./aliases";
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
/** פיטר פן (1990–1991) — The Adventures of Peter Pan — מעמוד הופ תמיר. */
export const PETER_PAN_1990_ID = "ht-peter-pan-adventures";
const TITLE = "פיטר פן";
const YEAR = 1990;
const END_YEAR = 1991;
const SOURCE_URL =
  "https://sites.google.com/view/hoptamir/%D7%A4%D7%99%D7%98%D7%A8-%D7%A4%D7%9F-2026-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const SOURCE_NOTE = "ערוץ הופ תמיר";

type CreditRow = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
  year?: number;
};

/**
 * עמוד הופ תמיר, מה-h1 ועד סוף העמוד (אין h1 נוסף).
 * סדר השורות כמו בעמוד. «בולי» נשאר ככתוב בעמוד (השם והדמות באותה פסקה).
 * [1990] / [1991] נשמרים כשנת קרדיט, כדי שהתצוגה לא תכפיל את הסוגריים.
 */
const CREDITS: CreditRow[] = [
  { personName: "חנה דרורי קשי", role: "dub_director", heading: "בימוי דיבוב" },
  { personName: "חסיה ורטהיים", role: "producer", heading: "הפקת דיבוב" },
  { personName: "רותי הולצמן", role: "dubber", heading: "מדבבים", character: "פיטר פן" },
  { personName: "אורנה לביא פלינט", role: "dubber", heading: "מדבבים", character: "טינקרבל" },
  {
    personName: "חני נחמיאס",
    role: "dubber",
    heading: "מדבבים",
    character: "וונדי דרלינג / ג'יין דרלינג",
  },
  { personName: "כנרת טריפון רשף", role: "dubber", heading: "מדבבים", character: "ג'ון דרלינג" },
  { personName: "פזית נוני", role: "dubber", heading: "מדבבים", character: "מייקל דרלינג" },
  { personName: "תמי אשל", role: "dubber", heading: "מדבבים", character: "קפיצי" },
  { personName: "נורית בנאי קורן", role: "dubber", heading: "מדבבים", character: "טובי" },
  {
    personName: "ליליאן ברטו",
    role: "dubber",
    heading: "מדבבים",
    character: "בולי / לונה / פנדורה / דמויות שונות",
  },
  {
    personName: "אפי בן ישראל",
    role: "dubber",
    heading: "מדבבים",
    character: "לילי נמר / אליזבת דרלינג / בתולת ים",
    year: 1990,
  },
  { personName: "שמעון כהן", role: "dubber", heading: "מדבבים", character: "קפטן הוק" },
  { personName: "אלי גורנשטיין", role: "dubber", heading: "מדבבים", character: "סמי / דון בלבוש" },
  {
    personName: "עודד מנשה",
    role: "dubber",
    heading: "מדבבים",
    character: "ביל / משרת של פנדורה",
  },
  {
    personName: "שחר צרפתי",
    role: "dubber",
    heading: "מדבבים",
    character: "אלף / משרת של פנדורה",
  },
  {
    personName: "שמוליק יפרח",
    role: "dubber",
    heading: "מדבבים",
    character:
      "שארקי (קול ראשון) / רובר (קול שני) / ג'ורג' דארלינג / צ'יף אינדיאני / מקס / דמויות שונות",
  },
  {
    personName: "יורם גל",
    role: "dubber",
    heading: "מדבבים אורחים",
    character: "שארקי (קול שני) / רובר (קול ראשון) / צ'יקו / דמויות שונות",
  },
  {
    personName: "חנה דרורי קשי",
    role: "dubber",
    heading: "מדבבים אורחים",
    character: "מלכת הפיות",
    year: 1991,
  },
  {
    personName: "רותי הולצמן",
    role: "singer",
    heading: "מוזיקה",
    character: "שיר פתיחה וסיום (ביצוע)",
  },
  { personName: "שמעון כהן", role: "singer", heading: "מוזיקה", character: "שיר סיום (ביצוע)" },
  { personName: "ליליאן ברטו", role: "singer", heading: "מוזיקה", character: "שיר סיום (ביצוע)" },
  {
    personName: "רוני וייס",
    role: "composer",
    heading: "מוזיקה",
    character: "שיר פתיחה וסיום (ניהול מוזיקלי)",
  },
  { personName: "לאה נאור", role: "composer", heading: "מוזיקה", character: "שיר פתיחה (תרגום)" },
  {
    personName: "חנה דרורי קשי",
    role: "composer",
    heading: "מוזיקה",
    character: "שיר סיום (תרגום)",
  },
];

const PRODUCTION: Production = {
  id: PETER_PAN_1990_ID,
  title: TITLE,
  originalTitle: "The Adventures of Peter Pan / ピーターパンの冒険",
  year: YEAR,
  endYear: END_YEAR,
  kind: "series_dubbed_foreign",
  summary:
    "פיטר פן, הילד הנצחי, לוקח את ילדי משפחת דארלינג להרפתקה קסומה בארץ לעולם לא",
  genres: ["אנימציה", "ילדים", "מדובב - זר"],
  channel: "חינוכית",
  runtimeMinutes: 24,
  episodeCount: 39,
  ishimKeys: [],
  ishimNotes: [
    {
      heading: "כללי",
      items: ["* לתשומת לבך: קיים עוד פיטר פן"],
    },
    {
      heading: "מאחורי הקלעים",
      items: [
        "שניים מפרקי הסדרה אבדו ולא שודרו בטלוויזיה מאז השידור הראשון (1991)",
      ],
    },
    {
      heading: "טריוויה לא מעניינת",
      items: ["תאריך השידור המקורי: 5/09/1990"],
    },
  ],
  ishimClassic: true,
  imageUrl: portrait(TITLE, "The Adventures of Peter Pan"),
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

/** הסדרה 1990–1991, וגם דפי הארכיון של 1989, 1990 ו-1991. לא דיסני 1992 ולא 2013. */
function isThisShow(production: Production): boolean {
  if (production.year === 2013 || production.year === 2014) return false;
  if (production.id === "ishim-pytr-pn-dysny") return false;
  if (production.id === "ishim-pytr-pn-arvts-hyldym") return false;
  if (production.id === "ishim-pytr-pn-1990") return true;
  if (production.id === "ishim-pytr-pn-hmchzmr-1989") return true;
  if (production.id === PETER_PAN_1990_ID) {
    return production.year === YEAR || production.year === END_YEAR;
  }
  if (production.id === "ishim-pytr-pn-chynvkyt") return true;
  if (normTitle(production.title) !== normTitle(TITLE)) return false;
  if (production.endYear === END_YEAR && production.year === YEAR) return true;
  return (
    production.year === END_YEAR &&
    (production.kind === "tv_series" ||
      production.kind === "series" ||
      production.kind === "series_dubbed_foreign")
  );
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

/** פיטר פן (1990–1991) — מעמוד הופ תמיר. מעדכן את ההפקה הקיימת, בלי כפילות. */
export function applyIshimPeterPan1990(data: ArchiveData): ArchiveData {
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
      productionId: PETER_PAN_1990_ID,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: row.year,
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
