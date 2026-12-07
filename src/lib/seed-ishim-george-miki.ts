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

const NOW = "2026-12-07T00:00:00.000Z";

/** ג'ורג' מלך הג'ונגל (2008–2015) — מעמוד הופ תמיר. */
export const GEORGE_JUNGLE_ID = "ishim-gvrg-mlk-hgvngl";
/** קטעים עם מיקי והחבר'ה (1989–2013) — מדף אישים. */
export const MIKI_CLIPS_ID = "ishim-ktaym-am-myky-vhchbrh";

const GEORGE_TITLE = "ג'ורג' מלך הג'ונגל";
const MIKI_TITLE = "קטעים עם מיקי והחבר'ה";

const GEORGE_URL =
  "https://sites.google.com/view/hoptamir/%D7%92%D7%95%D7%A8%D7%92-%D7%9E%D7%9C%D7%9A-%D7%94%D7%92%D7%95%D7%A0%D7%92%D7%9C-2008-2015";
const MIKI_URL =
  "https://web.archive.org/web/20211022004802/https://www.ishim.co.il/m.php?s=%D7%A7%D7%98%D7%A2%D7%99%D7%9D+%D7%A2%D7%9D+%D7%9E%D7%99%D7%A7%D7%99+%D7%95%D7%94%D7%97%D7%91%D7%A8%27%D7%94";

type Row = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
  year?: number;
  endYear?: number;
};

/** שמות עם כפילות ידועה בארכיון. */
const PREFERRED_PERSON_ID: Record<string, string> = {
  "שפרירה זכאי": "shafrira-zachai",
  "אלי גורנשטיין": "eli-gorenstein",
  "יובל זמיר": "yvbl-zmyr",
  "יורם יוספסברג": "yoram-yosefsberg",
  "שמעון כהן": "shmavn-khn-mdbb",
  "מומי לוי": "mvmy-lvy",
  "דב רייזר": "dov-reiber",
  "מיכה אוזין סליאן": "mykh-avzyn-slyan",
  "איציק סיידוף": "aytsyk-syydvf",
};

function lead(
  personName: string,
  role: CreditRole,
  heading: string,
  year?: number,
  endYear?: number
): Row {
  return { personName, role, heading, year, endYear };
}

function dub(
  personName: string,
  character?: string,
  year?: number,
  endYear?: number
): Row {
  return { personName, role: "dubber", heading: "מדבבים", character, year, endYear };
}

function sing(
  personName: string,
  character: string,
  year?: number,
  endYear?: number
): Row {
  return { personName, role: "singer", heading: "מוזיקה", character, year, endYear };
}

const GEORGE: Production = {
  id: GEORGE_JUNGLE_ID,
  title: GEORGE_TITLE,
  originalTitle: "George of the Jungle",
  year: 2008,
  endYear: 2015,
  kind: "series_dubbed_foreign",
  summary:
    "עלילותיו של ג'ורג' - מלך הג'ונגל הידידותי והלא חכם במיוחד המגן על בעלי החיים ועל חבריו האנושיים בחיי היומיום",
  genres: ["אנימציה", "ילדים", "מדובב - זר", "קומדיה"],
  channel: "לוגי",
  runtimeMinutes: 22,
  episodeCount: 26,
  ishimClassic: true,
  imageUrl: portrait(GEORGE_TITLE, "George of the Jungle"),
  sourceNote: "ערוץ הופ תמיר",
  sourceUrl: GEORGE_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

/** סדר העמוד: בימוי, הפקה, מדבב מול דמות ושנת דיבוב, ואז מוזיקה. */
const GEORGE_CREDITS: Row[] = [
  lead("אפי בן ישראל", "dub_director", "בימוי דיבוב"),
  lead("ענבר שטגר עזרא", "producer", "הפקת דיבוב"),
  dub("צביקה פורמן", "ג'ורג'"),
  dub("יהויכין פרידלנדר", '"קוף"'),
  dub("מיכל רשף", "אורסולה סקוט", 2008),
  dub("עדן גמליאל", "אורסולה סקוט", 2015),
  dub("אתי קסטרו", "מאנגוליה"),
  dub("אלי לולאי", "דוקטור טוואל סקוט", 2008),
  dub("גדי לוי", "דוקטור טוואל סקוט", 2015),
  dub("יואב בר לב", "מכשף אליל / דמויות שונות", 2008),
  dub("שמחה ברבירו", "טוקי טוקי / המספר / דמויות שונות"),
  dub("לירון לב", "מיץ' הגדול / דמויות שונות", 2008),
  dub("מירון אהרונוביץ'", undefined, 2008),
  dub("אפי בן ישראל"),
  dub("סער בדישי", undefined, 2015),
  dub("תמיר סופר", undefined, 2015),
  dub("דניאל מגון", undefined, 2015),
  dub("מיכאל עינב", "ים", 2008),
  sing("צביקה פורמן", "שיר פתיחה (ביצוע)", 2008),
  sing("סער בדישי", "שיר פתיחה (ביצוע)", 2015),
];

const MIKI: Production = {
  id: MIKI_CLIPS_ID,
  title: MIKI_TITLE,
  year: 1989,
  endYear: 2013,
  kind: "series_dubbed_foreign",
  summary: "מיטב הסרטים של מיקי מאוס, דונלד דאק, גופי, פלוטו ואחרים",
  genres: ["אנימציה", "מדובב - זר", "קומדיה"],
  channel: "ערוץ דיסני",
  runtimeMinutes: 7,
  episodeCount: 208,
  ishimNotes: [
    {
      heading: "כללי",
      items: [
        "עד 2006 כל הסרטונים יצאו על גבי קלטות וידאו ו-DVD בלבד",
        "החל מ-2010 הם משודרים גם בערוץ דיסני",
      ],
    },
  ],
  entryAuthors: ["Nir Bassan", "ברק חננאל", "Yonatan Starobinsky", "תמיר סופר"],
  ishimClassic: true,
  imageUrl: portrait(MIKI_TITLE),
  sourceNote: "אישים",
  sourceUrl: MIKI_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

/** סדר העמוד באישים, כולל טווחי השנים שליד כל קרדיט. */
const MIKI_CREDITS: Row[] = [
  lead("שפרירה זכאי", "dub_director", "בימוי דיבוב", 1989, 2006),
  lead("שרון כהן", "dub_director", "בימוי דיבוב", 2010, 2011),
  lead("עמיחי בר טוב", "dub_director", "בימוי דיבוב", 2012),
  lead("תומר שביט", "dub_director", "בימוי דיבוב", 2013),
  lead("שפרירה זכאי", "producer", "הפקת דיבוב", 1989, 2006),
  lead("הדס מוזס", "producer", "הפקת דיבוב", 2010, 2013),
  dub("אוהד שחר", "מיקי מאוס / דמויות שונות"),
  dub("יוסי טימן", "דונלד דאק", 1989, 1991),
  dub("שי נובלמן", "דונלד דאק", 1992, 2006),
  dub("ניר נדיר", "דונלד דאק / יואי דאק / דיואי דאק / לואי דאק", 2010, 2013),
  dub("עמי מנדלמן", "גופי / דמויות שונות", 1989, 2012),
  dub("שרון כהן", "גופי / פלוטו / דמויות שונות", 2010, 2013),
  dub("יורם יוספסברג", "גופי / מורטימר / דמויות שונות", 2006, 2013),
  dub("דני ליטני", "פיט", 1990),
  dub("אריה מוסקונה", "פיט / מורטימר", 1989),
  dub("שמעון כהן", "פיט / דמויות שונות", 1989, 2006),
  dub("מיכה אוזין סליאן", "פיט / דמויות שונות", 2006, 2013),
  dub("ליליאן ברטו", "מיני מאוס / שירלי טמפל / דמויות שונות", 1989, 1993),
  dub("לימור שפירא", "מיני מאוס", 2005, 2006),
  dub("נועה גורן", "מיני מאוס", 2010, 2013),
  dub("סיון שביט", "דייזי דאק", 2005, 2006),
  dub("שפרירה זכאי", "קריינות / דייזי דאק / דמויות שונות", 1989, 2006),
  dub("שרית וינו אלעד", "צ'יפ / דייל / דמויות שונות", 1992, 2006),
  dub("הדר שחף-מעיין", "צ'יפ / דייל / דמויות שונות", 2005, 2013),
  dub("משה טימור", "קריינות / דמויות שונות", 1990, 2013),
  dub("יהויכין פרידלנדר", "דמויות שונות", 1992, 2006),
  dub("אלי גורנשטיין", "דמויות שונות", 1990, 2006),
  dub("גיורא קנת", "דמויות שונות", 2005, 2006),
  dub("דב רייזר", "דמויות שונות", 1989, 2005),
  dub("דור צויגנבום", "דמויות שונות", 2005, 2006),
  dub("יובל זמיר", "דמויות שונות", 1990, 2006),
  dub("יסמין גמליאל", "דמויות שונות", 2005, 2006),
  dub("מומי לוי", "דמויות שונות", 1993, 2006),
  dub("עפרון אטקין", "דמויות שונות", 1989, 2006),
  dub("איציק סיידוף", "דמויות שונות", 1992),
  dub("אלברט כהן", "דמויות שונות", 1992, 2010),
  dub("גיל זמק", "דמויות שונות", 1992, 2006),
  dub("יעקב בוך", "דמויות שונות", 1989, 1993),
  dub("מיכאל הנגבי", "דמויות שונות", 1992),
  dub("רותי הולצמן", "דמויות שונות", 1989, 1993),
  dub("נורית כהן", "דמויות שונות", 1989, 1990),
  dub("גלעד קלטר", "דמויות שונות", 2010),
  dub("דינה דורון", "דמויות שונות", 2011),
  dub("שי זורניצר", "דמויות שונות", 1991),
  dub("עדי קוזלובסקי", "דמויות שונות", 2011),
  dub("יואב כהן", "קולות רקע", 2013),
  sing("רוני וייס", "ניהול מוסיקלי", 1989, 2006),
  sing("רותי הולצמן", "שיר הפתיחה של דונלד דאק (שירה)", 1989),
  sing("לימור שפירא", "שיר הפתיחה של דונלד דאק (שירה)", 2005),
];

function normTitle(title: string): string {
  return title
    .replace(/['׳״"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matches(production: Production, id: string, title: string): boolean {
  if (production.id === id) return true;
  return normTitle(production.title) === normTitle(title);
}

function activitiesFor(role: CreditRole): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === "series" ? ["series"] : [activity, "series"];
}

function stubPerson(name: string, role: CreditRole, production: Production): Person {
  const canonical = canonicalPersonName(name);
  return {
    id: `ht-${slugify(canonical) || "person"}`,
    name: canonical,
    nicknames: [],
    bio: "",
    tags: ["דיבוב", production.sourceNote === "אישים" ? "אישים" : "הופ תמיר"],
    activities: activitiesFor(role),
    sourceNote: production.sourceNote,
    sourceUrl: production.sourceUrl,
    imageUrl: portrait(canonical),
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function resolvePersonId(
  name: string,
  role: CreditRole,
  production: Production,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  const canonical = canonicalPersonName(name);
  const preferred = PREFERRED_PERSON_ID[name] || PREFERRED_PERSON_ID[canonical];
  if (preferred && byId.has(preferred)) return preferred;

  const key = normalizePersonName(canonical);
  const existing = key ? byName.get(key) : undefined;
  if (existing) return existing.id;

  let person = stubPerson(name, role, production);
  if (byId.has(person.id) && byId.get(person.id)!.name !== person.name) {
    person = { ...person, id: `${person.id}-2` };
  }
  if (!byId.has(person.id)) {
    people.push(person);
    byId.set(person.id, person);
    if (key) byName.set(key, person);
  }
  return person.id;
}

function replaceProduction(
  productions: Production[],
  next: Production,
  title: string
): { productions: Production[]; replacedIds: Set<string> } {
  const found = productions.filter((production) => matches(production, next.id, title));
  const replacedIds = new Set(found.map((production) => production.id));
  replacedIds.add(next.id);
  const imageUrl = found.find((production) => production.imageUrl)?.imageUrl;
  const createdAt = found.find((production) => production.createdAt)?.createdAt;
  return {
    productions: [
      ...productions.filter((production) => !matches(production, next.id, title)),
      {
        ...next,
        imageUrl: imageUrl || next.imageUrl,
        createdAt: createdAt || next.createdAt,
        updatedAt: NOW,
      },
    ],
    replacedIds,
  };
}

function creditsFor(
  rows: Row[],
  production: Production,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): Credit[] {
  return assignBillingOrders(
    rows.map((row) => ({
      personId: resolvePersonId(
        row.personName,
        row.role,
        production,
        people,
        byName,
        byId
      ),
      productionId: production.id,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: row.year,
      endYear: row.endYear,
    }))
  );
}

/** ג'ורג' מלך הג'ונגל וקטעים עם מיקי והחבר'ה — לפי סדר דפי המקור. */
export function applyIshimGeorgeAndMiki(data: ArchiveData): ArchiveData {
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

  const george = replaceProduction(data.productions, GEORGE, GEORGE_TITLE);
  const miki = replaceProduction(george.productions, MIKI, MIKI_TITLE);
  const replacedIds = new Set<string>([...george.replacedIds, ...miki.replacedIds]);

  return {
    ...data,
    people,
    productions: miki.productions,
    credits: [
      ...data.credits.filter((credit) => !replacedIds.has(credit.productionId)),
      ...creditsFor(GEORGE_CREDITS, GEORGE, people, byName, byId),
      ...creditsFor(MIKI_CREDITS, MIKI, people, byName, byId),
    ],
  };
}
