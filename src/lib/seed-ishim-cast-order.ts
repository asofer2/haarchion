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

const NOW = "2026-12-04T00:00:00.000Z";

const TAMIR_SONG = "תמירוש והדיבובים שלו";
const TAMIR_SONG_URL = "https://suno.com/s/hoLGLbLjw0c6ZUQe";

type Row = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
  year?: number;
  endYear?: number;
};

function dub(
  personName: string,
  character?: string,
  year?: number,
  endYear?: number,
  heading = "מדבבים"
): Row {
  return { personName, role: "dubber", heading, character, year, endYear };
}

function guest(personName: string, character?: string, year?: number, endYear?: number): Row {
  return dub(personName, character, year, endYear, "מדבבים אורחים");
}

function crew(
  personName: string,
  role: CreditRole,
  heading: string,
  year?: number,
  endYear?: number
): Row {
  return { personName, role, heading, year, endYear };
}

const AVATAR_ROWS: Row[] = [
  crew("אורנה כץ", "dub_director", "בימוי דיבוב"),
  crew("נעמה ליס", "producer", "הפקת דיבוב", 2006),
  crew("אלה אלדר", "producer", "הפקת דיבוב", 2006),
  crew("יונית עוזרי מנחם", "producer", "הפקת דיבוב", 2008, 2009),
  dub("תובל שפיר", "אנג"),
  dub("ספיר דרמון", "קטרה"),
  dub("אסף אבידן", "סוקה", 2006),
  dub("דניאל מגון", "סוקה", 2008, 2009),
  dub("עפר שכטר", "הנסיך צוקו", 2006),
  dub("לירון לב", "הנסיך צוקו", 2008, 2009),
  dub("דב רייזר", "דוד איירו"),
  dub("ליאנה עיון", "טופ", 2008, 2009),
  dub("אורנה כץ", "סב-סב / הנסיכה יואה / טאי לי / דמויות שונות"),
  dub("אלי לולאי", "מאסטר האקו / המלך בומי / דמויות שונות"),
  dub("עמי מנדלמן", "שליט האש אוזאי / אוואטר רוקו / דמויות שונות"),
  dub("רונה בקרמן", "אזולה נסיכת האש / דמויות שונות"),
  dub("דינה סנדרסון", "מאי", 2008, 2009),
  dub("שרון שחל", "סוקי", 2008, 2009),
  dub("מיכה אוזין סליאן", "גנרל צאו / סוזין / דמויות שונות"),
  dub("גיורא קנת", "המלך בומי / ג'ונג ג'ונג העריק / שליט האש אוזאי / דמויות שונות", 2006),
  dub("דן תורן", "מלך האדמה / דמויות שונות", 2008, 2009),
  dub("יורם יוספסברג", "ג'ונג ג'ונג העריק / דמויות שונות", 2009),
  guest("אורלי קטן", "האמה", 2009),
  guest("אורי אומנותי", "דמויות שונות", 2009),
  guest("איטן גרינברג", "תיאו", 2009),
  guest("גיא לולאי", "ג'ט", 2006),
  guest("דדי זהר", "באטו", 2006),
  guest("דן שפירא", "דמויות שונות", 2006),
  guest("דן קיזלר", "פרופסור", 2009),
  guest("דניאל ברונפמן", "יון רא / דמויות שונות", 2008, 2009),
  guest("יואב בר לב", "דמויות שונות", 2009),
  guest("לורן סביר", "שחקנית אנג", 2009),
  guest("מיכאל עינב", "הארו / דמויות שונות", 2009),
  guest("נועה קשפיצקי", "שחקנית קטרה", 2009),
  guest("נורית בנאי קורן", "דמויות שונות", 2009),
  guest("עדי קוזלובסקי", "גברת קוואן / און ג'י", 2009),
  guest("עלמא היבש", "דמויות שונות", 2006),
  guest("ענת ניב", "יאנג צ'ן", 2009),
  guest("עפרון אטקין", "דמויות שונות", 2008, 2009),
  guest("שלום שמואלוב", "לונג פיי / דמויות שונות", 2008, 2009),
];

const DORY_ROWS: Row[] = [
  crew("שרית וינו אלעד", "dub_director", "בימוי דיבוב"),
  crew("שרון כהן", "dub_director", "בימוי דיבוב"),
  crew("שרון כהן", "producer", "הפקת דיבוב"),
  crew("גילי אפרת", "producer", "הפקת דיבוב"),
  crew("ענבר שטגר עזרא", "producer", "הפקת דיבוב"),
  crew("עמי אופיר", "producer", "הפקת דיבוב"),
  crew("טל ירדני", "producer", "הפקת דיבוב"),
  dub("טלי אורן", "דורי"),
  dub("ליאור זוהר", "מרלין"),
  dub("אוהד שחר", "האנק"),
  dub("אפיק רוזן", "נמו"),
  dub("רונה בקרמן", "קארמה"),
  dub("יפתח אופיר", "ביילי"),
  dub("ניצה שאול", "ג'ני"),
  dub("דן תורן", "צ'ארלי"),
  dub("יהלי אלעד", "דורי הקטנה"),
  dub("שחר קדוש", "דורי הנערה"),
  dub("יורם יוספסברג", "פלוק"),
  dub("שמחה ברבירו", "רודר / ז'אק"),
  dub("אלחי לויט", "מר ריי"),
  dub("איילת רובינסון", "דגה רעייה / דג-תרנגול"),
  dub("גלעד קלטר", "דג בעל (סטן)"),
  dub("ענת ניב", "מנהלת מ.ח.ת (סיגורני וויבר)"),
  dub("רובי מוסקוביץ", 'הנוסע קארל / דג שמש "צ\'ארלי הלוך וחזור"'),
  dub("אלדד פריבס", "קראש / בלואוט"),
  dub("גבריאל כהן", "סקווירט"),
  dub("שרון כהן", "סרטן בעל (ביל) / גיל"),
  dub("מייה קדוש", "פיץ' / דב (ופלו)"),
  dub("אילנית גרשון"),
  dub("אמנון וולף"),
  dub("דקלה הדר"),
  dub("דן קיזלר"),
  dub("הילה סורג'ון פישר"),
  dub("חננאל אדרי"),
  dub("עינת אזולאי"),
  dub("אייר שטיימן"),
  dub("אוהד יהודאי"),
  dub("כפיר לוי"),
  dub("יגאל מזרחי"),
  dub("עמית ברנר"),
  dub("שירה קניספל"),
  dub("ניר פרץ"),
  dub("שירה פריימן"),
  {
    personName: "שרון כהן",
    role: "singer",
    heading: "מוזיקה",
    character: "ניהול מוזיקלי",
  },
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
    tags: ["דיבוב"],
    activities: activitiesFor(role),
    sourceNote: "אישים",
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

function applyOrderedCast(
  data: ArchiveData,
  match: (production: Production) => boolean,
  preferredId: string,
  productionPatch: Partial<Production>,
  rows: Row[],
  sourceUrl: string
): ArchiveData {
  const productions = [...data.productions];
  const found = productions.filter(match);
  const previous = found.find((production) => production.id === preferredId) || found[0];
  const id = previous?.id || preferredId;
  const kept = productions.filter((production) => !match(production));
  kept.push({
    id,
    title: productionPatch.title || previous?.title || "",
    year: productionPatch.year || previous?.year || 0,
    kind: productionPatch.kind || previous?.kind || "film_dubbed_foreign",
    summary: productionPatch.summary || previous?.summary || "",
    genres: productionPatch.genres || previous?.genres || [],
    ...previous,
    ...productionPatch,
    id,
    imageUrl: previous?.imageUrl || productionPatch.imageUrl,
    createdAt: previous?.createdAt || NOW,
    updatedAt: NOW,
  });

  const replacedIds = new Set(found.map((production) => production.id));
  replacedIds.add(id);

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
      personId: resolvePersonId(row.personName, row.role, sourceUrl, people, byName, byId),
      productionId: id,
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

/** אוואטר (2006–2009) — סדר הקרדיטים לפי דף אישים מדצמבר 2021. */
export function applyIshimAvatar(data: ArchiveData): ArchiveData {
  return applyOrderedCast(
    data,
    (production) => production.title === "אוואטר",
    "ishim-avatr",
    {
      title: "אוואטר",
      originalTitle: "Avatar: The Last Airbender",
      year: 2006,
      endYear: 2009,
      kind: "series_dubbed_foreign",
      summary: "אנג האוואטר צריך לגבור על אומת האש ולהציל את העולם מכיבושם",
      genres: ["אנימציה", "ילדים", "מדובב - זר", "נוער", "פנטזיה"],
      channel: "ניקולודיאון",
      runtimeMinutes: 23,
      episodeCount: 61,
      ishimClassic: true,
      ishimNotes: [{ heading: "קישורים", items: ["האגדה של קורה"] }],
      sourceNote: "אישים",
      sourceUrl:
        "https://web.archive.org/web/20211226032047/https://www.ishim.co.il/m.php?s=%D7%90%D7%95%D7%95%D7%90%D7%98%D7%A8",
    },
    AVATAR_ROWS,
    "https://web.archive.org/web/20211226032047/https://www.ishim.co.il/m.php?s=%D7%90%D7%95%D7%95%D7%90%D7%98%D7%A8"
  );
}

/** מוצאים את דורי (2016) — סדר הקרדיטים לפי דף אישים מינואר 2022. */
export function applyIshimFindingDory(data: ArchiveData): ArchiveData {
  return applyOrderedCast(
    data,
    (production) => production.title === "מוצאים את דורי" && production.year === 2016,
    "nemo-dory-he",
    {
      title: "מוצאים את דורי",
      originalTitle: "Finding Dory",
      year: 2016,
      kind: "film_dubbed_foreign",
      summary: "דורי הדגה המבולבלת נזכרת שיש לה משפחה, והיא מנסה למצוא אותם אך הולכת לאיבוד",
      genres: ["אנימציה", "הרפתקאות", "ילדים", "מדובב - זר"],
      runtimeMinutes: 103,
      ishimKeys: ["ים"],
      ishimClassic: true,
      ishimNotes: [
        {
          heading: "כללי",
          items: [
            "דיבוב הסרט הוקדש לזכרה של רמה מסינגר, שדיבבה את דורי (דוגי) במוצאים את נמו",
          ],
        },
        {
          heading: "מאחורי הקלעים",
          items: [
            "בדיבוב המקורי, שמה של קארמה היא דסטיני (Destiny)",
            "בטריילר הראשון, אלברט כהן דיבב את האנק",
          ],
        },
      ],
      sourceNote: "אישים",
      sourceUrl:
        "https://web.archive.org/web/20220116141512/https://www.ishim.co.il/m.php?s=%D7%9E%D7%95%D7%A6%D7%90%D7%99%D7%9D+%D7%90%D7%AA+%D7%93%D7%95%D7%A8%D7%99",
    },
    DORY_ROWS,
    "https://web.archive.org/web/20220116141512/https://www.ishim.co.il/m.php?s=%D7%9E%D7%95%D7%A6%D7%90%D7%99%D7%9D+%D7%90%D7%AA+%D7%93%D7%95%D7%A8%D7%99"
  );
}

/** השיר של תמיר סופר — תמירוש והדיבובים שלו. */
export function applyTamirSoferSong(data: ArchiveData): ArchiveData {
  const song = {
    title: TAMIR_SONG,
    year: 2026,
    kind: "סינגל",
    note: "תמירוש",
  };
  const people = data.people.map((person) => {
    if (person.id !== "tmyr-svpr" && person.name !== "תמיר סופר") return person;
    const discography = person.discography || [];
    if (discography.some((item) => item.title === TAMIR_SONG)) return person;
    return { ...person, discography: [...discography, song] };
  });
  const person = people.find((item) => item.id === "tmyr-svpr" || item.name === "תמיר סופר");
  const productions = data.productions.map((production) => {
    if (production.title !== TAMIR_SONG) return production;
    return {
      ...production,
      year: 2026,
      summary: "שיר של תמיר סופר על תמירוש והדיבובים שלו.",
      sourceNote: "Suno",
      sourceUrl: TAMIR_SONG_URL,
    };
  });
  const credits = data.credits.map((credit) => {
    if (!person || credit.personId !== person.id) return credit;
    const production = productions.find((item) => item.id === credit.productionId);
    if (production?.title !== TAMIR_SONG || credit.role !== "singer") return credit;
    return { ...credit, characterName: "תמירוש", heading: "מוזיקה", year: 2026 };
  });
  return { ...data, people, productions, credits };
}
