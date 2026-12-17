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
  "https://sites.google.com/view/hoptamir/%D7%A8%D7%90%D7%A9-%D7%92%D7%93%D7%95%D7%9C-2004-2009-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const TITLE = "ראש גדול";
export const ROSH_GADOL_ID = "ishim-rash-gdvl";

type CreditRow = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
  year?: number;
  endYear?: number;
};

/**
 * כותרת המסמך: «ראש גדול ([2004-2009) אישים».
 * ה-h1 בעמוד: «ראש גדול- ראש חדש(2017) אישים».
 * הקרדיטים הם הטקסט שבין ה-h1 לסוף העמוד, כולל שגיאות הכתיב.
 */
const CREDITS: CreditRow[] = [
  { personName: "עופר ויצמן", role: "director", heading: "בימוי" },
  { personName: "אפרת שמעיה דרור", role: "producer", heading: "הפקה" },
  { personName: "קרין נוימן", role: "producer", heading: "הפקה" },
  { personName: "אלינור לוי-הראל", role: "producer", heading: "הפקה", character: "[2017]", year: 2017 },
  { personName: "אפרת פוקס זריהן", role: "producer", heading: "הפקה", character: "מפיקת פוסט [2017]", year: 2017 },
  { personName: "שי נשר", role: "producer", heading: "הפקה", character: "מפיק אחראי [2017]", year: 2017 },
  { personName: "עוז וידל", role: "producer", heading: "הפקה", character: "מפיק ראשי [2017]", year: 2017 },
  { personName: "דרי שי", role: "producer", heading: "הפקה", character: "מפיקה אחראית [2017]", year: 2017 },
  { personName: "חיים סלוצקי", role: "producer", heading: "הפקה", character: "מפיק אחראי [2017]", year: 2017 },
  { personName: "רוני פרי", role: "producer", heading: "הפקה", character: "מפיקה ראשית YES [2017]", year: 2017 },
  { personName: "אופיר רבינוביץ'", role: "producer", heading: "הפקה", character: "מפיק אחראי YES [2017]", year: 2017 },
  { personName: "אפרת שמעיה דרור", role: "writer", heading: "עריכה" },
  { personName: "שלומי אליעזר", role: "writer", heading: "עריכה", character: "[2017]", year: 2017 },
  { personName: "דולב מורן", role: "writer", heading: "עריכה", character: "[2017]", year: 2017 },
  { personName: "גיא דגן", role: "writer", heading: "עריכה", character: "[2017]", year: 2017 },
  { personName: "ניב גולדנר", role: "writer", heading: "עריכה", character: "[2017]", year: 2017 },
  { personName: "איתן בראון", role: "writer", heading: "עריכה", character: "עורך ראשי [2017]", year: 2017 },
  { personName: "רינת קליין", role: "writer", heading: "עריכה", character: "עורכת אחראית [2017]", year: 2017 },
  { personName: "דגנית אטיאס גיגי", role: "writer", heading: "עריכה", character: "עורכת אחראית [2017]", year: 2017 },
  { personName: "גל פרידמן", role: "writer", heading: "תסריט", character: "תסריטאי ראשי" },
  { personName: "שירי צוק", role: "writer", heading: "תסריט", character: "[[-2017]", year: 2017 },
  { personName: "דניאלה דורון]", role: "writer", heading: "תסריט" },
  { personName: "רונית סופר פרידמן", role: "writer", heading: "תסריט", character: "תסריטאית ראשית [[-2017]", year: 2017 },
  { personName: "אלונה וינד רז", role: "writer", heading: "תסריט", character: "[2017]", year: 2017 },
  { personName: "אמיר פבלוביץ", role: "writer", heading: "תסריט", character: "[2017]", year: 2017 },
  { personName: "יניב זוהר", role: "writer", heading: "תסריט", character: "[2017]", year: 2017 },
  { personName: "גל פרידמן", role: "writer", heading: "נוצר ע\"י" },
  { personName: "רונית סופר פרידמן", role: "writer", heading: "נוצר ע\"י" },
  { personName: "מיכל קופר קרן", role: "writer", heading: "נוצר ע\"י" },
  { personName: "איציק כהן", role: "actor", heading: "שחקנים" },
  { personName: "אלחנן ברדוגו [", role: "actor", heading: "שחקנים" },
  { personName: "רועי וינברג", role: "actor", heading: "שחקנים", character: "איתי לאופר" },
  { personName: "אלדר ברנטמן", role: "actor", heading: "שחקנים", character: "דניאל גנני [-2017] [", year: 2017 },
  { personName: "חנן סביון", role: "actor", heading: "שחקנים" },
  { personName: "מירון מורונובסקי", role: "actor", heading: "שחקנים", character: "[[-2017]", year: 2017 },
  { personName: "מייקל לואיס", role: "actor", heading: "שחקנים", character: "[[2007-2009]", year: 2007, endYear: 2009 },
  { personName: "מירב פלדמןף", role: "actor", heading: "שחקנים" },
  { personName: "אביגיל אריאלי,].", role: "actor", heading: "שחקנים" },
  { personName: "מיטל מיכאלי[", role: "actor", heading: "שחקנים" },
  { personName: "תומר אופנר", role: "actor", heading: "שחקנים" },
  { personName: "שחר לוין", role: "actor", heading: "שחקנים", character: "[[[-2017] [", year: 2017 },
  { personName: "שרון ענבר", role: "actor", heading: "שחקנים" },
  { personName: "בן רביד", role: "actor", heading: "שחקנים" },
  { personName: "הילי ילון", role: "actor", heading: "שחקנים", character: "יוב" },
  { personName: "ספיר דרמון", role: "actor", heading: "שחקנים", character: "יעל שכטר" },
  { personName: "לימור גולדשטיין", role: "actor", heading: "שחקנים" },
  { personName: "נורית שכטר", role: "actor", heading: "שחקנים", character: "איתמ[[" },
  { personName: "אלה אולמן", role: "actor", heading: "שחקנים" },
  { personName: "אופיר כהן", role: "actor", heading: "שחקנים", character: "ר" },
  { personName: "גיא כהן", role: "actor", heading: "שחקנים", character: "ד" },
  { personName: "ארז בן הרוש", role: "actor", heading: "שחקנים" },
  { personName: "תום גל", role: "actor", heading: "שחקנים", character: "יג" },
  { personName: "תמר שם אור", role: "actor", heading: "שחקנים", character: "מ אדם ה [" },
  { personName: "אלמה בן זאב", role: "actor", heading: "שחקנים" },
  { personName: "ירה פראינט[", role: "actor", heading: "שחקנים" },
  { personName: "ענר מורג", role: "actor", heading: "שחקנים", character: "ל" },
  { personName: "עירית קפלן", role: "actor", heading: "שחקנים" },
  { personName: "אלי אלטוניו", role: "actor", heading: "שחקנים" },
  { personName: "עמית ליאור", role: "actor", heading: "שחקנים" },
  { personName: "גור מורד", role: "actor", heading: "שחקנים", character: "\\" },
  { personName: "שרון דטנר", role: "actor", heading: "שחקנים" },
  { personName: "גיליה שטרן", role: "actor", heading: "שחקנים", character: "יעל" },
  { personName: "יוסי קאנץ", role: "actor", heading: "שחקנים" },
  { personName: "אוהד שחר", role: "actor", heading: "שחקנים" },
  { personName: "ששי סמוכה", role: "actor", heading: "שחקנים" },
  { personName: "עדי שרון", role: "actor", heading: "שחקנים", character: "תכלת" },
  { personName: "יואב רוטמן", role: "actor", heading: "שחקנים", character: "עידו" },
  { personName: "ריף נאמן", role: "actor", heading: "שחקנים", character: "מוריה" },
  { personName: "אייל שיקרצי", role: "actor", heading: "שחקנים", character: "שמר" },
  { personName: "דין הפנר", role: "actor", heading: "שחקנים", character: "אמילי" },
  { personName: "ניב זילברברג", role: "actor", heading: "שחקנים", character: "גילי" },
  { personName: "יאנה יוסף", role: "actor", heading: "שחקנים", character: "דיתי" },
  { personName: "דניאל גל", role: "actor", heading: "שחקנים", character: "יוליה" },
  { personName: "בן קיפריס", role: "actor", heading: "שחקנים", character: "יניב" },
  { personName: "חני נחמיאס", role: "actor", heading: "שחקנים", character: "חניתה" },
  { personName: "אקי אבני", role: "actor", heading: "שחקנים" },
  { personName: "מוטי מוסקט", role: "actor", heading: "שחקנים" },
  { personName: "שלומי טפיארו", role: "actor", heading: "שחקנים", character: "אלמוג" },
  { personName: "חן אלון[", role: "actor", heading: "שחקנים אורחים" },
  { personName: "בת אל בלן", role: "actor", heading: "שחקנים אורחים", character: "בתפקיד עצמה" },
  { personName: "טל שמאי", role: "actor", heading: "שחקנים אורחים", character: "בתפקיד עצמו" },
  { personName: "נתי קלוגר", role: "actor", heading: "שחקנים אורחים", character: "ציפי" },
  { personName: "אביה ברוש", role: "actor", heading: "שחקנים אורחים", character: "עדה" },
  { personName: "לימור פנחס", role: "actor", heading: "שחקנים אורחים", character: "פינחה" },
  { personName: "אמנון וולף", role: "actor", heading: "שחקנים אורחים", character: "אמיר" },
  { personName: "הילה סורג'ון פישר", role: "actor", heading: "שחקנים אורחים", character: "אירית" },
  { personName: "ג'יל בן דוד", role: "actor", heading: "שחקנים אורחים", character: "פרופסור דור" },
  { personName: "קאי פקר", role: "actor", heading: "שחקנים אורחים", character: "תום" },
  { personName: "יאיר פיש", role: "actor", heading: "שחקנים אורחים" },
  { personName: "הדר גלרון", role: "actor", heading: "שחקנים אורחים", character: "רייצ'ל" },
  { personName: "אביטל מטר", role: "actor", heading: "שחקנים אורחים", character: "נעמה" },
  { personName: "מורדי גרשון", role: "actor", heading: "שחקנים אורחים", character: "אילן מוסקט" },
  { personName: "לירון וייסמן", role: "actor", heading: "שחקנים אורחים", character: "אמא של עידו" },
  { personName: "איצ'ו אביטל", role: "actor", heading: "שחקנים אורחים", character: "שלמה ברגר" },
  { personName: "גילי ורנר", role: "actor", heading: "שחקנים אורחים", character: "קובי לוי" },
  { personName: "הילה אברמוביץ", role: "actor", heading: "שחקנים אורחים", character: "יסמין" },
  { personName: "עומר מילר", role: "actor", heading: "שחקנים אורחים", character: "עמית" },
  { personName: "ענבל קופרמן", role: "actor", heading: "שחקנים אורחים" },
  { personName: "זהבית שם טוב", role: "actor", heading: "שחקנים אורחים" },
  { personName: "מיכל אבו", role: "actor", heading: "שחקנים אורחים", character: "אביבית" },
  { personName: "חיים זדרבקו", role: "cinematographer", heading: "צילום" },
  { personName: "שי רז", role: "cinematographer", heading: "צילום" },
  { personName: "רוני קלדרון", role: "cinematographer", heading: "צילום" },
  { personName: "אלי צורן בוזה", role: "cinematographer", heading: "צילום" },
  { personName: "אייל", role: "cinematographer", heading: "צילום" },
  { personName: "ענבל מורן", role: "cinematographer", heading: "צילום" },
  { personName: "חגי מזור", role: "cinematographer", heading: "צילום", character: "ג" },
  { personName: "זיו ביונסקי", role: "cinematographer", heading: "צילום" },
  { personName: "אילן ברדה", role: "cinematographer", heading: "צילום" },
  { personName: "יובל מימון", role: "cinematographer", heading: "צילום" },
  { personName: "אורי פרגו", role: "cinematographer", heading: "צילום" },
  { personName: "רמי סיגאווי", role: "cinematographer", heading: "צילום" },
  { personName: "רם שני", role: "cinematographer", heading: "צילום" },
  { personName: "אילן נחום", role: "cinematographer", heading: "צילום" },
  { personName: "איציק גז", role: "cinematographer", heading: "צילום" },
  { personName: "עודד קירמה", role: "cinematographer", heading: "צילום" },
  { personName: "רזבן טומסקו", role: "cinematographer", heading: "צילום" },
  { personName: "ירון שאול", role: "cinematographer", heading: "צילום" },
  { personName: "עודד הורוביץ", role: "cinematographer", heading: "צילום" },
  { personName: "עמיקם שילה", role: "cinematographer", heading: "צילום" },
  { personName: "אבי אורן", role: "cinematographer", heading: "צילום" },
  { personName: "נבו מזור", role: "cinematographer", heading: "צילום" },
  { personName: "עמוס שם טוב", role: "cinematographer", heading: "צילום" },
  { personName: "עמוס רפאלי", role: "cinematographer", heading: "צילום" },
  { personName: "בועז מסיקה", role: "cinematographer", heading: "צילום" },
  { personName: "זוהר מוטעין", role: "cinematographer", heading: "צילום" },
  { personName: "איתן נדל", role: "cinematographer", heading: "צילום" },
  { personName: "רון מנה", role: "cinematographer", heading: "צילום" },
  { personName: "מתניה טאוסיג", role: "cinematographer", heading: "צילום" },
  { personName: "שירה גבריאלוב", role: "singer", heading: "מוזיקה", character: "שיר פתיחה (ביצוע, \"ראש גדול\")" },
  { personName: "אמיר פז", role: "singer", heading: "מוזיקה", character: "שיר פתיחה (ביצוע, \"ראש גדול\")" },
  { personName: "מיקי גבריאלוב", role: "singer", heading: "מוזיקה", character: "שיר פתיחה (מילים ולחן, \"ראש גדול\")" },
  { personName: "רותי גזית ארגוב", role: "producer", heading: "תפקידים שונים", character: "ליהוק" },
  { personName: "ברוריה אלבק", role: "producer", heading: "תפקידים שונים", character: "ליהוק" },
  { personName: "הילה יובל", role: "producer", heading: "תפקידים שונים", character: "ליהוק" },
  { personName: "אורן שקדי", role: "producer", heading: "תפקידים שונים", character: "ע. במאי" },
  { personName: "דליה היימן", role: "producer", heading: "תפקידים שונים", character: "ע. במאי" },
  { personName: "דפנה ליבשטיין אלון", role: "producer", heading: "תפקידים שונים", character: "ע. במאי" },
  { personName: "עמרי פירר", role: "producer", heading: "תפקידים שונים", character: "ע. במאי" },
  { personName: "גלית אשכול", role: "producer", heading: "תפקידים שונים", character: "ליהוק" },
  { personName: "יובל דקל", role: "producer", heading: "תפקידים שונים", character: "ע. צלם" },
  { personName: "רועי פרג'", role: "producer", heading: "תפקידים שונים", character: "ע. צלם" },
  { personName: "אביתר לביא", role: "producer", heading: "תפקידים שונים", character: "ע. צלם" },
  { personName: "גדי בר לביא", role: "producer", heading: "תפקידים שונים", character: "ליהוק ניצבים וביטים" },
  { personName: "זהר ניב", role: "producer", heading: "תפקידים שונים", character: "טכנאי / פוסט פרודקשיין" },
  { personName: "מני אסיקנד", role: "producer", heading: "תפקידים שונים", character: "טכנאית" },
  { personName: "רונית סופר פרידמן", role: "producer", heading: "תפקידים שונים", character: "עריכת דיאלוגים" },
  { personName: "חיים פירר", role: "producer", heading: "תפקידים שונים", character: "מקליט" },
  { personName: "אלכס ניימן", role: "producer", heading: "תפקידים שונים", character: "עיצוב תמונה" },
  { personName: "אראל מילוא", role: "producer", heading: "תפקידים שונים", character: "עיצוב פסקול" },
  { personName: "עוזי קרין", role: "producer", heading: "תפקידים שונים", character: "סמנכ\"ל הפקות" },
  { personName: "דגנית אטיאס גיגי", role: "producer", heading: "תפקידים שונים", character: "ניהול דרמה" },
  { personName: "אבי פחימה", role: "producer", heading: "תפקידים שונים", character: "עיצוב אומנותי" },
  { personName: "נטי בטיטו", role: "producer", heading: "תפקידים שונים", character: "עיצוב אומנותי" },
  { personName: "מאיה חנוך", role: "producer", heading: "תפקידים שונים", character: "עיצו ב אומנותי" },
];

const PRODUCTION: Production = {
  id: ROSH_GADOL_ID,
  title: TITLE,
  year: 2004,
  endYear: 2009,
  kind: "tv_series",
  summary:
    'סדרת דרמה לילדים ונוער, אשר עוקבת אחרי תלמידי בית ספר "אביבים" בתהליך התבגרותם',
  genres: ["דרמה", "ילדים", "מתח", "נוער", "קומדיה", "רומנטיקה"],
  ishimKeys: ["אהבה", "בית ספר", "חבורת ילדים", "פשע"],
  channel: "yes KidZ",
  runtimeMinutes: 26,
  episodeCount: 44,
  ishimClassic: true,
  ishimNotes: [
    { heading: "קישורים", items: ["ראש גדול - האתר הרשמי"] },
    { heading: "ספין אוף", items: ["של ראש גדו"] },
    {
      heading: "תחרויות ופרסים",
      items: [
        "פרס האקדמיה לטלוויזיה - השחקן הטוב ביותר בסדרת ילדים ונוער אדם הירש (2006)",
        "פרס האקדמיה לטלוויזיה - השחקנית הטובה ביותר בסדרת ילדים ונוער אלמה בן זאב (2006)",
      ],
    },
  ],
  entryAuthors: [
    "אליק פומבה",
    "שמשון פליצקי",
    "עופר לסטר",
    "סטיבן קוזניצוב",
    "סמי אלחנניה",
    "Ben Fraind",
    "סנטה קלאוס",
    "ברק חננאל",
  ],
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
    tags: ["הופ תמיר"],
    activities: activitiesFor(role),
    sourceNote: SOURCE_NOTE,
    sourceUrl: SOURCE_URL,
    imageUrl: portrait(name),
    createdAt: NOW,
    updatedAt: NOW,
  };
}

/** «מירב פלדמןף» וסוגריים תלושים — אותו אדם אם השם בלי הסימן כבר קיים. */
function lookupNames(name: string): string[] {
  const names = [name.trim()];
  let trimmed = name.trim();
  const next = trimmed.replace(/[\s\[\],.]+$/g, "").trim();
  if (next && next !== trimmed) names.push(next);
  trimmed = names[names.length - 1]!;
  if (trimmed.endsWith("ף")) names.push(trimmed.slice(0, -1));
  return names;
}

function resolvePersonId(
  name: string,
  role: CreditRole,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  for (const candidate of lookupNames(name)) {
    const existing = byName.get(normalizePersonName(candidate));
    if (existing) return existing.id;
  }
  let person = stubPerson(name.trim(), role);
  if (
    byId.has(person.id) &&
    normalizePersonName(byId.get(person.id)!.name) !== normalizePersonName(person.name)
  ) {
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
  if (production.id === ROSH_GADOL_ID) return true;
  return production.title.replace(/\s+/g, " ").trim() === TITLE;
}

/** ראש גדול (2004–2009) — סנכרון לעמוד הופ תמיר. */
export function applyIshimRoshGadol(data: ArchiveData): ArchiveData {
  const productions = [...data.productions];
  const found = productions.filter(isShow);
  const previous = found.find((item) => item.id === ROSH_GADOL_ID) || found[0];
  const kept = productions.filter((item) => !isShow(item));
  kept.push({
    ...PRODUCTION,
    imageUrl: previous?.imageUrl || PRODUCTION.imageUrl,
    createdAt: previous?.createdAt || NOW,
    updatedAt: NOW,
  });
  const replacedIds = new Set(found.map((item) => item.id));
  replacedIds.add(ROSH_GADOL_ID);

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
      productionId: ROSH_GADOL_ID,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: row.year,
      endYear: row.endYear,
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
