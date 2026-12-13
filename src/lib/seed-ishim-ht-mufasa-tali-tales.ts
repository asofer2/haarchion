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

const NOW = "2026-12-13T00:00:00.000Z";
const SOURCE_NOTE = "ערוץ הופ תמיר";

const MUFASA_URL =
  "https://sites.google.com/view/hoptamir/%D7%9E%D7%95%D7%A4%D7%90%D7%A1%D7%94-%D7%9E%D7%9C%D7%9A-%D7%94%D7%90%D7%A8%D7%99%D7%95%D7%AA-2024-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const TALI_URL =
  "https://sites.google.com/view/hoptamir/%D7%98%D7%9C%D7%99-%D7%98%D7%9C-2003-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const TALES_URL =
  "https://sites.google.com/view/hoptamir/%D7%90%D7%92%D7%93%D7%95%D7%AA-%D7%9E%D7%A8%D7%A7%D7%93%D7%95%D7%AA-0200-%D7%90%D7%99%D7%A9%D7%99%D7%9D";

/** «מופאסה מלך האריות (2024)». בכותרת העמוד כתוב 20244; הסלאג וכותרת הדפדפן 2024. */
export const MUFASA_2024_ID = "ht-mvpash-mlk-haryvt";
/** «טלי טל» — ערך ארכיון אישים הקיים, מעודכן לעמוד 2003. */
export const TALI_TAL_ID = "ishim-tly-tl";
/** «אגדות מרקדות». הסלאג 0200; הכותרת בעמוד היא 2000. */
export const DANCING_TALES_ID = "ht-agdvt-mrkdvt";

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

function sing(personName: string, character?: string): CreditRow {
  return { personName, role: "singer", heading: "מוזיקה", character };
}

const MUFASA: Production = {
  id: MUFASA_2024_ID,
  title: "מופאסה מלך האריות",
  year: 2024,
  kind: "film_dubbed_foreign",
  summary: "",
  genres: [],
  ishimClassic: true,
  imageUrl: portrait("מופאסה מלך האריות"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: MUFASA_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

/**
 * עמוד עמודה אחת. «לירון לב סימבה» הוא שם ודמות באותה שורה.
 * «לני כהן» כתוב פעמיים ברצף תחת בימוי דיבוב.
 * «גלכעד קלטר» בעמוד — גלעד קלטר.
 */
const MUFASA_CREDITS: CreditRow[] = [
  lead("שרון כהן", "dub_director", "בימוי דיבוב"),
  lead("לני כהן", "dub_director", "בימוי דיבוב"),
  lead("לני כהן", "dub_director", "בימוי דיבוב"),
  lead("שרון כהן", "producer", "הפקת דיבוב"),
  dub("לירון לב", "סימבה"),
  dub("ערן מור"),
  dub("דב רייזר"),
  dub("גלעד קלטר"),
  dub("יובל גרבד"),
  dub("רובי מוסקוביץ"),
  dub("דני לשמן"),
  dub("אלונה אלכסנדר"),
  dub("עידו מוסרי"),
  dub("יורם יוספסברג"),
];

const TALI: Production = {
  id: TALI_TAL_ID,
  title: "טלי טל",
  year: 2003,
  kind: "series_dubbed_foreign",
  summary: "הכ עלילוחשל טלי הילדה וחברה ג'ק העורב",
  genres: ["אנימציה", "ילדים", "מדובב - זר"],
  channel: "חינוכית",
  runtimeMinutes: 5,
  episodeCount: 26,
  ishimClassic: true,
  imageUrl: portrait("טלי טל"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: TALI_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

const TALI_CREDITS: CreditRow[] = [
  lead("ניקו בר", "dub_director", "בימוי דיבוב"),
  lead("אורית יואלי סנה", "producer", "הפקת דיבוב"),
  dub("שירן לגזיאל", "טלי טל"),
  dub("ניקו בר", "ג'ק העורב / קריין שם פרק"),
  dub("גיא פרידמן", "המספר"),
  sing("טלי אורן", "שיר פתיחה (ביצוע)"),
];

const TALES: Production = {
  id: DANCING_TALES_ID,
  title: "אגדות מרקדות",
  year: 2000,
  kind: "series_dubbed_foreign",
  summary: "עלילות של בובות בממלכה שרוקדות שאנחנו ישנים",
  genres: ["הרפתקאות", "חינוכי", "ילדים", "מדובב - זר", "מוזיקלי", "פנטזיה", "קומדיה"],
  channel: "הופ!",
  runtimeMinutes: 8,
  ishimClassic: true,
  imageUrl: portrait("אגדות מרקדות"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: TALES_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

/**
 * סדר העמוד.
 * הבלוק הראשון כותב «גימוי דיבוב» — הכותרת בקטלוג היא בימוי דיבוב.
 * אחרי חיים פנירי העמוד ממשיך בלי כותרת חדשה אל שפרירה זכאי, ואז «הפקת דיבוב»
 * וצוות שני (דמויות פוקהונטס). השם בלי כותרת נרשם כבימוי דיבוב, מיד לפני ההפקה.
 * «שפרירה זכאי» חוזרת פעם נוספת תחת הפקת דיבוב.
 * בגברת ג'נקינס / ילד: העמודה הימנית היא אפי בן ישראל מול גברת ג'נקינס,
 * והשורה שמתחת היא גיל סגל מול ילד.
 */
const TALES_CREDITS: CreditRow[] = [
  lead("ניקו בר", "dub_director", "בימוי דיבוב"),
  lead("אורית יואלי סנה", "producer", "הפקת דיבוב"),
  dub("גיא פרידמן", "המספר"),
  dub("ניקו בר", "קריינות פתיחה"),
  sing("חיים פנירי", "ביצוע שיר פתיחה"),
  lead("שפרירה זכאי", "dub_director", "בימוי דיבוב"),
  lead("שפרירה זכאי", "producer", "הפקת דיבוב"),
  lead("שפרירה זכאי", "producer", "הפקת דיבוב"),
  dub("רמה מסינגר", "פוקהונטס"),
  dub("אלון אופיר", "ג'ון רולף"),
  dub("יגאל שדה", "ג'ון סמית"),
  dub("דני ליטני", "המושל רטקליף"),
  dub("דב רייזר", "צ'יף פוהאטאן"),
  dub("שרית וינו אלעד", "נאקומה"),
  dub("נחמה הנדל", "סבתא-רבא"),
  dub("איציק סיידוף", "המלך ג'יימס"),
  dub("יעל פרל בקר", "המלכה אן"),
  dub("אפי בן ישראל", "גברת ג'נקינס"),
  dub("גיל סגל", "ילד"),
  dub("עפרון אטקין", "גוגונאס"),
  dub("גיל זמק", "דמויות שונות"),
  dub("יובל זמיר", "דמויות שונות"),
  dub("מומי לוי", "דמויות שונות"),
  dub("שמוליק טנא", "דמויות שונות"),
  dub("שמעון כהן", "דמויות שונות"),
  dub("שפרירה זכאי", "דמויות שונות"),
  sing("רוני וייס", "ניהול מוזיקלי"),
];

function activitiesFor(role: CreditRole, surface: "film" | "series"): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === surface ? [surface] : [activity, surface];
}

function stubPerson(
  name: string,
  role: CreditRole,
  sourceUrl: string,
  surface: "film" | "series"
): Person {
  const canonical = canonicalPersonName(name);
  return {
    id: `ht-${slugify(canonical) || "person"}`,
    name: canonical,
    nicknames: [],
    bio: "",
    tags: ["דיבוב", "הופ תמיר"],
    activities: activitiesFor(role, surface),
    sourceNote: SOURCE_NOTE,
    sourceUrl,
    imageUrl: portrait(canonical),
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function resolvePersonId(
  name: string,
  role: CreditRole,
  sourceUrl: string,
  surface: "film" | "series",
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  const canonical = canonicalPersonName(name);
  const key = normalizePersonName(canonical);
  const existing = key ? byName.get(key) : undefined;
  if (existing) return existing.id;
  let person = stubPerson(name, role, sourceUrl, surface);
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

function applyShow(
  data: ArchiveData,
  production: Production,
  rows: CreditRow[],
  match: (item: Production) => boolean,
  surface: "film" | "series"
): ArchiveData {
  const productions = [...data.productions];
  const found = productions.filter(match);
  const previous = found.find((item) => item.id === production.id) || found[0];
  const kept = productions.filter((item) => !match(item));
  kept.push({
    ...production,
    imageUrl: previous?.imageUrl || production.imageUrl,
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
  replacedIds.add(production.id);
  const sourceUrl = production.sourceUrl || "";
  const credits: Credit[] = assignBillingOrders(
    rows.map((row) => ({
      personId: resolvePersonId(
        row.personName,
        row.role,
        sourceUrl,
        surface,
        people,
        byName,
        byId
      ),
      productionId: production.id,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: production.year,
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

function isMufasa(production: Production): boolean {
  if (production.id === MUFASA_2024_ID) return true;
  return production.title.replace(/\s+/g, " ").trim().startsWith("מופאסה מלך האריות");
}

function isTali(production: Production): boolean {
  if (production.id === TALI_TAL_ID || production.id === "ht-tly-tl") return true;
  return production.title.replace(/\s+/g, " ").replace(/אישים/g, "").trim() === "טלי טל";
}

function isTales(production: Production): boolean {
  if (production.id === DANCING_TALES_ID) return true;
  return production.title.replace(/אישים/g, "").replace(/\s+/g, " ").trim().startsWith("אגדות מרקדות");
}

/** מופאסה מלך האריות (2024), טלי טל (2003) ואגדות מרקדות (2000) — מעמודי הופ תמיר. */
export function applyIshimHopMufasaTaliTales(data: ArchiveData): ArchiveData {
  return applyShow(
    applyShow(
      applyShow(data, MUFASA, MUFASA_CREDITS, isMufasa, "film"),
      TALI,
      TALI_CREDITS,
      isTali,
      "series"
    ),
    TALES,
    TALES_CREDITS,
    isTales,
    "series"
  );
}
