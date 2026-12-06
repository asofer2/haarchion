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

const NOW = "2026-12-05T00:00:00.000Z";
const SOURCE_NOTE = "ערוץ הופ תמיר";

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

const PRINCE_URL =
  "https://sites.google.com/view/hoptamir/%D7%94%D7%A0%D7%A1%D7%99%D7%9A-%D7%95%D7%A1%D7%99%D7%A0%D7%93%D7%A8%D7%9C%D7%94-2023-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const DOG_URL =
  "https://sites.google.com/view/hoptamir/%D7%94%D7%9B%D7%9C%D7%91-%D7%95%D7%94%D7%97%D7%AA%D7%95%D7%9C%D7%94-2023-%D7%90%D7%99%D7%A9%D7%99%D7%9D";

const PRINCE: Production = {
  id: "ht-hnsykh-vsyndrlh",
  title: "הנסיך וסינדרלה",
  year: 2023,
  kind: "film_dubbed_foreign",
  summary: "",
  genres: [],
  ishimClassic: true,
  ishimNotes: [
    {
      heading: "מאחורי הקלעים",
      items: [
        "בישראל, הסרט יצא לאקרנים ביוני 1998, שלושה חודשים לפני מותה של הזמרת והבדרנית נחמה הנדל שדיבבה את סבתא פא",
      ],
    },
    { heading: "קישורים", items: ["מולאן 2"] },
  ],
  imageUrl: portrait("הנסיך וסינדרלה"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: PRINCE_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

const PRINCE_CREDITS: CreditRow[] = [
  lead("שרון כהן", "dub_director", "בימוי דיבוב"),
  lead("לני כהן", "dub_director", "בימוי דיבוב"),
  lead("לני כהן", "producer", "הפקת דיבוב"),
  lead("שרון כהן", "producer", "הפקת דיבוב"),
  dub("מיכל מוכתר"),
  dub("שרון שחל"),
  dub("כדי קולובסקי"),
  dub("שרון כהן"),
  dub("שפרירה זכאי"),
  lead("שפרירה זכאי", "producer", "הפקת דיבוב"),
  dub("רינת גבאי", "פה מולאן"),
  dub("תומר שרון", "מושו"),
  dub("ליאור אשכנזי", "קפטן לי שאנג"),
  dub("חיים צינוביץ'", "יאו"),
  dub("יוסי טולדו"),
  lead("לני כהן", "dub_director", "בימוי דיבוב"),
  lead("שרון כהן", "dub_director", "בימוי דיבוב"),
  lead("שרון כהן", "producer", "הפקת דיבוב"),
  lead("לני כהן", "producer", "הפקת דיבוב"),
  dub("אליאנה תדהר"),
  dub("רועי ויינברג"),
  dub("לני כהן"),
  dub("יעל עמית"),
  dub("אלברט כהן"),
  dub("שרון כהן"),
  dub("ליאור זוהר", "צ'יאן-פו"),
  dub("אוהד שחר", "שאן-יו"),
  dub("יהודה אפרוני", "פא-זו"),
  dub("יעל פרל בקר", "פא-לי"),
  dub("נחמה הנדל", "סבתא פא"),
  dub("נורית כהן", "שדכנית"),
  dub("דב רייזר", "אב קדמון / שומר חומה סינית"),
  dub("יהויכין פרידלנדר", "צ'י-פו"),
  dub("איציק סיידוף", "הקיסר / אחד מהאבות הקדמונים"),
  dub("ניר רון", "הגנרל לי צ'ונג"),
  dub("דורון אורן", "קולות רקע"),
  dub("דבי בסרגליק", "קולות רקע"),
  dub("מומי לוי", "קולות רקע"),
  dub("עפרון אטקין", "קולות רקע"),
  dub("שמוליק טנא", "אחד מהאבות הקדמונים"),
  dub("שפרירה זכאי", "קולות רקע"),
  sing("יהודית רביץ", "שירה"),
  sing("יסמין גמליאל", "שירה"),
  sing("מומי לוי", "לינג (שירה)"),
  sing("רוני וייס", "ניהול מוזיקלי"),
];

const DOG: Production = {
  id: "ht-hklb-vhchtvlh",
  title: "הכלב והחתולה",
  year: 2023,
  kind: "film_dubbed_foreign",
  summary: "",
  genres: ["אנימציה", "ילדים", "מדובב - זר", "פנטזיה", "קומדיה"],
  ishimKeys: ["סדרת סרטים", "ספין אוף"],
  ishimClassic: true,
  ishimNotes: [
    {
      heading: "קישורים",
      items: ["בית ספר לקיסר המתחיל", "הקיסר נפל על הראש 2"],
    },
  ],
  imageUrl: portrait("הכלב והחתולה"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: DOG_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

const DOG_CREDITS: CreditRow[] = [
  lead("שפרירה זכאי", "dub_director", "בימוי דיבוב"),
  lead("שפרירה זכאי", "producer", "הפקת דיבוב"),
  dub("עידו מוסרי", "קוזקו"),
  dub("נתן דטנר", "פאצ'ה"),
  dub("יעל עמית", "איזמה"),
  dub("משה בקר", "קרונק"),
  dub("יעל פרל בקר", "צ'יצ'ה"),
  dub("שירלי ורטהיימר", "צ'אקה"),
  dub("אלון ברנד", "טיפו"),
  dub("ליליאן ברטו", "מלצרית / גננת"),
  dub("אוהד שחר", "טבח / שומר"),
  dub("מומי לוי", "קולות רקע"),
  dub("שמוליק טנא", "רודי / קולות רקע"),
  dub("אילן ליבוביץ", "קולות רקע"),
  dub("דורון אורן", "קולות רקע"),
  dub("יסמין עיון", "קולות רקע"),
  dub("עפרון אטקין", "קולות רקע"),
  sing("שרונה נסטוביץ'", "שירה"),
  sing("גבי שושן", "ניהול מוזיקלי"),
  sing("רוני וייס"),
];

function activitiesFor(role: CreditRole): ActivityCategory[] {
  const activity = roleToActivity(role);
  return activity === "film" ? ["film"] : [activity, "film"];
}

function stubPerson(name: string, role: CreditRole, sourceUrl: string): Person {
  return {
    id: `ht-${slugify(name) || "person"}`,
    name,
    nicknames: [],
    bio: "",
    tags: ["דיבוב", "הופ תמיר"],
    activities: activitiesFor(role),
    sourceNote: SOURCE_NOTE,
    sourceUrl,
    imageUrl: portrait(name),
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function resolvePersonId(
  name: string,
  role: CreditRole,
  sourceUrl: string,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  const existing = byName.get(normalizePersonName(name));
  if (existing) return existing.id;
  let person = stubPerson(name, role, sourceUrl);
  if (byId.has(person.id) && byId.get(person.id)!.name !== name) {
    person = { ...person, id: `${person.id}-${slugify(name).slice(0, 8)}` };
  }
  if (!byId.has(person.id)) {
    people.push(person);
    byId.set(person.id, person);
    byName.set(normalizePersonName(name), person);
  }
  return person.id;
}

function applyShow(
  data: ArchiveData,
  production: Production,
  rows: CreditRow[]
): ArchiveData {
  const match = (item: Production) =>
    item.id === production.id ||
    (item.title === production.title && item.year === production.year);
  const productions = [...data.productions];
  const previous = productions.find(match);
  const kept = productions.filter((item) => !match(item));
  kept.push({
    ...production,
    imageUrl: previous?.imageUrl || production.imageUrl,
    createdAt: previous?.createdAt || NOW,
    updatedAt: NOW,
  });
  const replacedIds = new Set(
    productions.filter(match).map((item) => item.id)
  );
  replacedIds.add(production.id);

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
    rows.map((row) => ({
      personId: resolvePersonId(
        row.personName,
        row.role,
        production.sourceUrl || "",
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

/** הנסיך וסינדרלה והכלב והחתולה (2023) — מעמודי הופ תמיר. */
export function applyIshimHop2023Pages(data: ArchiveData): ArchiveData {
  return applyShow(applyShow(data, PRINCE, PRINCE_CREDITS), DOG, DOG_CREDITS);
}
