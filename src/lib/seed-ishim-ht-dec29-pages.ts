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
  ProductionKind,
} from "./types";
import { roleToActivity } from "./types";

const NOW = "2026-12-29T00:00:00.000Z";
const SOURCE_NOTE = "ערוץ הופ תמיר";

const LYLE_URL =
  "https://sites.google.com/view/hoptamir/%D7%A7%D7%A8%D7%95%D7%A7%D7%95%D7%93%D7%99%D7%9C-%D7%9C%D7%99%D7%99%D7%9C-2022-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const DC_GIRLS_URL =
  "https://sites.google.com/view/hoptamir/%D7%92%D7%99%D7%91%D7%95%D7%A8%D7%95%D7%AA-%D7%94%D7%A2%D7%9C-%D7%A9%D7%9C-%D7%93%D7%99-%D7%A1%D7%99-2026-%D7%90%D7%99%D7%A9%D7%99%D7%9D";
const YOUNG_JUSTICE_URL =
  "https://sites.google.com/view/hoptamir/%D7%9C%D7%99%D7%92%D7%AA-%D7%94%D7%A6%D7%93%D7%A7-%D7%94%D7%93%D7%95%D7%A8-%D7%94%D7%91%D7%90-2013-2026";
const JL_ACTION_URL =
  "https://sites.google.com/view/hoptamir/%D7%9C%D7%99%D7%92%D7%AA-%D7%94%D7%A6%D7%93%D7%A7-%D7%91%D7%A4%D7%A2%D7%95%D7%9C%D7%94-2017-2018";

/** ערך הארכיון «קרוקודייל לייל»; כותרת העמוד: קרוקודיל לייל. */
export const LYLE_2022_ID = "ishim-krvkvdyyl-lyyl";
/** h1: גיבורות-העל של די סי ( -2025); הסלאג אומר 2026. */
export const DC_GIRLS_ID = "ht-gybvrvt-hal-shl-dy-sy";
export const YOUNG_JUSTICE_ID = "ishim-lygt-htsdk-hdvr-hba";
export const JL_ACTION_ID = "ishim-lygt-htsdk-bpavlh";

const PREFERRED_PERSON_ID: Record<string, string> = {
  "שפרירה זכאי": "shafrira-zachai",
  "שרון כהן": "sharon-cohen",
  "לני כהן": "lny-khn",
  "לירון לב": "liron-lev",
  "גלעד קלטר": "gilad-kelter",
  "אלברט כהן": "albrt-khn",
  "אפי בן ישראל": "efi-ben-israel",
  "ענבר שטגר עזרא": "anvr-shtgr-azra",
  "אביטל אברג'ל": "abytl-abrgl",
  "אור אלטמן": "avr-altmn",
  "מיכל רשף": "michal-reshef",
  "מיה אלון": "myh-alvn",
  "שירלי לילו": "shyrly-lylv",
  "טליה בקראי": "talya-barkai",
  "טליה ברקאי": "talya-barkai",
  "עינת אזולאי": "einat-azoulay",
  "סער בדישי": "sar-bdyshy",
  "אלי לולאי": "aly-lvlay",
  "צביקה פורמן": "tsvika-furman",
  "רונה בקרמן": "rona-bakerman",
  "יואב בר לב": "yvab-br-lb",
  "יואב בר-לב": "yvab-br-lb",
  "שרון שחל": "shrvn-shchl",
  "דור סרוגו": "dvr-srvgv",
  "אורלי תגר": "avrly-tgr",
  "ענת ניב": "ant-nyb",
  "מירון אהרונוביץ'": "myrvn-ahrvnvbyts",
  "תמיר סופר": "tmyr-svpr",
  "אורלי קטן": "orly-katan",
  "דניאל מגון": "daniel-magon",
  "תומר גלר": "tvmr-glr",
  "תום שוורצברג": "tvm-shvvrtsbrg",
  "איטן גרינברג": "aytn-grynbrg",
  "לורן סביר": "lvrn-sbyr",
  "שירה נאור": "shira-naor",
  "מאי יעקובסון": "ht-may-yakvbsvn",
  "יובל בינדר": "yvbl-byndr",
  "אורי אומנותי": "avry-avmnvty",
  "ברק ברויטמן": "ht-brk-brvytmn",
  "דולב סלע": "ht-dvlb-sla",
  "אלעד סמוכה": "ht-alad-smvkh",
  "ספיר דרמון": "sapir-dermon",
  "שחר קדוש": "ht-shchr-kdvsh",
  "מיכה אוזין סליאן": "mykh-avzyn-slyan",
  "ניר רון": "nir-ron",
  "מאיה בר שלום": "maya-bar-shalom",
  "צביקה שוורצברג": "tsbykh-shvvrtsbrg",
  "גיא רושיניאק": "gya-rvshynyak",
  "גדי לוי": "gadi-levi",
  "עמי מנדלמן": "ami-mandelman",
  "נורית בנאי קורן": "ht-nvryt-bnay-kvrn",
  "דן קיזלר": "dn-kyzlr",
  "אמנון וולף": "amnvn-vvlf",
  "יורם יוספסברג": "yoram-yosefsberg",
  "לירון ברנס": "lyrvn-brns",
  "יהונתן מגון": "yonatan-magon",
  "יובל סגל": "yuval-segal",
  "הדר שחף-מעיין": "hadar-shahaf-maayan",
  "לין כהן": "lyn-khn",
  "רועי ניב": "rvay-nyb",
  "מאיה מיטלפונקט": "mayh-mytlpvnkt",
  "עדי ארד": "ady-ard",
};

type CreditRow = {
  personName: string;
  role: CreditRole;
  heading: string;
  character?: string;
  year?: number;
  endYear?: number;
};

function lead(
  personName: string,
  role: CreditRole,
  heading: string,
  year?: number,
  endYear?: number
): CreditRow {
  return { personName, role, heading, year, endYear };
}

function dub(
  personName: string,
  character?: string,
  year?: number,
  endYear?: number,
  heading = "מדבבים"
): CreditRow {
  return { personName, role: "dubber", heading, character, year, endYear };
}

function guest(
  personName: string,
  character?: string,
  year?: number,
  endYear?: number
): CreditRow {
  return dub(personName, character, year, endYear, "מדבבים אורחים");
}

const LYLE: Production = {
  id: LYLE_2022_ID,
  title: "קרוקודיל לייל",
  year: 2022,
  kind: "film_dubbed_foreign",
  summary:
    "ג'וש ומשפחתו עוברים לבית חדש, ומגלים שמתגורר איתם גם תנין מיוחד שאוהב לשיר",
  genres: ["הרפתקאות", "ילדים", "מדובב - זר", "מוזיקלי", "קומדיה"],
  ishimClassic: true,
  imageUrl: portrait("קרוקודיל לייל"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: LYLE_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

/** שפרירה זכאי מופיעה אחרי הכותרת בלי כותרת תפקיד, לפני «בימוי דיבוב». */
const LYLE_CREDITS: CreditRow[] = [
  lead("שפרירה זכאי", "dub_director", "בימוי דיבוב"),
  lead("שרון כהן", "dub_director", "בימוי דיבוב"),
  lead("לני כהן", "dub_director", "בימוי דיבוב"),
  lead("שרון כהן", "producer", "הפקת דיבוב"),
  lead("לני כהן", "producer", "הפקת דיבוב"),
  dub("לירון לב"),
  dub("גלעד קלטר"),
  dub("אלברט כהן"),
];

const DC_GIRLS: Production = {
  id: DC_GIRLS_ID,
  title: "גיבורות-העל של די סי",
  year: 2025,
  kind: "series_dubbed_foreign",
  summary:
    "וונדר וומן ושאר גיבורות העל הצעירים לומדים בבית ספר לגיבורי על, ומתמודדים עם חיי ההתבגרות וכוחות העל",
  genres: ["אנימציה", "הרפתקאות", "ילדים", "מדובב - זר", "מדע בדיוני", "קומדיה"],
  originalTitle: "DC Super Hero Girls",
  channel: "אינטרנט",
  runtimeMinutes: 8,
  episodeCount: 52,
  ishimClassic: true,
  imageUrl: portrait("גיבורות-העל של די סי", "DC Super Hero Girls"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: DC_GIRLS_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

const DC_GIRLS_CREDITS: CreditRow[] = [
  lead("אפי בן ישראל", "dub_director", "בימוי דיבוב"),
  lead("ענבר שטגר עזרא", "producer", "הפקת דיבוב"),
  dub("אביטל אברג'ל", "דאינה - וונדר וומן"),
  dub("אור אלטמן", "קארן בריצ'ר - באמבלבי"),
  dub("מיכל רשף", "ברברה גורדון - באטגירל"),
  dub("מיה אלון", "קארה קנט - סופרגירל"),
  dub("שירלי לילו", "ג'ורדן קארל - השומרת הירוקה"),
  dub("טליה בקראי", "זאטאנה / קאטוומן / דמויות שונות"),
  dub("עינת אזולאי", "הארלי קווין"),
  dub("סער בדישי", "לקס לותור / החץ הירוק / דמויות שונות"),
  dub("לירון לב", "האל ג'ורדן / סופרמן / דמויות שונות"),
  dub("אלי לולאי", "ג'יימס גורדון / זאטארה / דמויות שונות"),
  dub("צביקה פורמן", "הוקמן / דמויות שונות"),
  dub("רונה בקרמן", "אמא של דיאנה / אקוולאד / קטאנה / דמויות שונות"),
  dub("יואב בר לב", "קילווג / דמויות שונות"),
  dub("שרון שחל", "ברבי - צ'יטה / פויזן אייבי / דמויות שונות"),
  dub("דור סרוגו", "רובין / פלאש / סטיב / דמויות שונות"),
  dub("אורלי תגר", "כוכב ספיר / לייבוויר / פאט / דמויות שונות"),
  dub("ענת ניב", "ג'יגאנטה / לויס לויין / אורסולה / דמויות שונות"),
  dub("מירון אהרונוביץ'", "דמויות שונות"),
  dub("תמיר סופר", "דמויות שונות"),
];

const YOUNG_JUSTICE: Production = {
  id: YOUNG_JUSTICE_ID,
  title: "ליגת הצדק - הדור הבא",
  year: 2013,
  endYear: 2026,
  kind: "series_dubbed_foreign",
  summary:
    "חבורה של גיבורים צעירים נלחמים בכוחות הרשע, בעוד הם מוכיחים את עצמם כחברים ראויים בליגת הצדק",
  genres: [
    "אנימציה",
    "דרמה",
    "ילדים",
    "מדובב - זר",
    "מדע בדיוני",
    "נוער",
    "פעולה",
  ],
  originalTitle: "Young Justice",
  channel: "ערוץ הילדים",
  runtimeMinutes: 23,
  episodeCount: 72,
  ishimClassic: true,
  imageUrl: portrait("ליגת הצדק - הדור הבא", "Young Justice"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: YOUNG_JUSTICE_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

const YOUNG_JUSTICE_CREDITS: CreditRow[] = [
  lead("אורלי קטן", "dub_director", "בימוי דיבוב", 2013, 2014),
  lead("אפי בן ישראל", "dub_director", "בימוי דיבוב", 2022),
  lead("ענבר שטגר עזרא", "producer", "הפקת דיבוב"),
  dub("דניאל מגון", "דיק גרייסון - רובין / גייסון טוד - רובין"),
  dub("תומר גלר", "דיק גרייסון - נייטווינג", 2014, 2022),
  dub("תום שוורצברג", "קאלאדור - אקוואלאד"),
  dub("לירון לב", "קונר קנט - סופרבוי / קלריון / המוח / דמויות שונות"),
  dub("איטן גרינברג", "וולי ווסט - קיד פלאש"),
  dub("לורן סביר", "מייגן מורז - מיס מארס"),
  dub("שירה נאור", "ארטמיס קרוק", 2013, 2014),
  dub("מאי יעקובסון", "ארטמיס קרוק", 2022),
  dub("טליה ברקאי", "זאטאנה / דמויות שונות"),
  dub("אורי אומנותי", "רוי הרפר - ספידי (רד ארו) / דמויות שונות", 2013, 2014),
  dub("יובל בינדר", "רוי הרפר - ספידי (רד ארו) / דמויות שונות", 2022),
  dub("ברק ברויטמן", "ג'יימי רייס - בלו ביטל / בילי באסטון / גארפילד לוגאן"),
  dub("דולב סלע", "גארפילד לוגאן - ביסטבוי", 2014),
  dub("שחר קדוש", "קאסי סנדסמארק - וונדר גירל / קילר פרוסט / דמויות שונות"),
  dub("אלעד סמוכה", "קארן בריצ'ר - באמבלבי / דמויות שונות", 2013, 2014),
  dub("אור אלטמן", "קארן בריצ'ר - באמבלבי", 2022),
  dub("ספיר דרמון", "ברברה גורדון - באטגירל / דמויות שונות", 2014, 2022),
  dub("מירון אהרונוביץ'", "בארט אלן - אימפולס", 2014, 2022),
  dub("תמיר סופר", "רוי הרפר - ארסנל / שגריר המגיעים / דמויות שונות", 2014, 2022),
  dub("דור סרוגו", "וירג'יל הוקינס - סטטיק / דמויות שונות", 2014, 2022),
  dub("מיכה אוזין סליאן", "ברוס ויין - באטמן / טריביון / דמויות שונות"),
  dub("ניר רון", "קלארק קנט - סופרמן / אייבו / סקרב / סיימון / דמויות שונות"),
  dub("מאיה בר שלום", "וונדר וומן / רוקט / דמויות שונות"),
  dub("צביקה שוורצברג", "אקוואמן / לקס לות'ור / דמויות שונות"),
  dub("אלי לולאי", "פלאש / זאטארה / לובו / דזמונד / הוגו סטריינג' / דמויות שונות"),
  dub(
    "גיא רושיניאק",
    "ג'ון סטיוארט - השומר (עונה 1) / גרין ארו / לאגאן - לאגון בוי / דמויות שונות",
    2013,
    2014
  ),
  dub("גדי לוי", "גרין ארו / לאגאן - לאגון בוי / סייבורג / דמויות שונות", 2022),
  dub(
    "סער בדישי",
    "ג'ון ג'ונס - מרשן מנהאנטר (עונה 1) / אלפרד / קפטן מרוול / מיסטר פריז / דמויות שונות"
  ),
  dub(
    "יואב בר לב",
    "ג'ון ג'ונס - מרשן מנהאנטר (עונה 2) / קפטן אטום / גרין ביטל / מוריס / גורדון גודפרי (המשך עונה 2) / דמויות שונות",
    2014,
    2022
  ),
  dub("עמי מנדלמן", "רד טורנדו / דובילקס / ונדל סאווג' (עונה 2) / דמויות שונות"),
  dub("נורית בנאי קורן", "בלאק קנארי / קאט גראנט / דמויות שונות", 2013, 2014),
  dub("אפי בן ישראל", "בלאק קנארי / קאט גראנט / דמויות שונות", 2022),
  dub("דן קיזלר", "אדם סטריינג' / טאי לונגשדו / דמויות שונות", 2014, 2022),
  dub("אורלי קטן", "קת'רין קוברט / קול מחשב / צ'שייר / דמויות שונות"),
  dub("אמנון וולף", "ואנדל סאווג' / דמויות שונות", 2013),
  dub("צביקה פורמן", "ראס אל גול / ואנדל סאווג' (עונה 2) / פני חימר / דמויות שונות"),
  dub(
    "יורם יוספסברג",
    "הג'וקר / ג'ים הארפר - גארדיאן / מל דאנקן - גארדיאן (עונה 2) / ספורטסמאסטר / בלאק ביטל / דמויות שונות"
  ),
  dub(
    "לירון ברנס",
    "ג'ון סטיוארט - השומר (עונה 2) / גורדון גודפרי / דמויות שונות",
    2013,
    2014
  ),
  dub("ענת ניב", "מדענית המגיעים / דמויות שונות", 2014, 2022),
  dub("יהונתן מגון", "דמויות שונות"),
  dub("עינת אזולאי", "דמויות שונות"),
  dub("יובל סגל", "דמויות שונות", 2013),
  dub("הדר שחף-מעיין", "פויזן אייבי / דמויות שונות", 2013),
  dub("גלעד קלטר", "דמויות שונות", 2013),
  dub("רונה בקרמן", "דמויות שונות", 2013),
  guest("לין כהן", "וונדי האריס (פרק 10) / אמבר ג'ויס", 2013),
];

const JL_ACTION: Production = {
  id: JL_ACTION_ID,
  title: "ליגת הצדק בפעולה",
  year: 2017,
  endYear: 2018,
  kind: "series_dubbed_foreign",
  summary:
    "סופרמן, באטמן, וונדר וומן ושאר חברי ליגת הצדק, מגינים על העולם מפני כוחות הרשע",
  genres: ["אנימציה", "הרפתקאות", "ילדים", "מדובב - זר", "מדע בדיוני", "פעולה"],
  originalTitle: "Justice League Action",
  channel: "ערוץ הילדים",
  runtimeMinutes: 11,
  episodeCount: 52,
  ishimClassic: true,
  imageUrl: portrait("ליגת הצדק בפעולה", "Justice League Action"),
  sourceNote: SOURCE_NOTE,
  sourceUrl: JL_ACTION_URL,
  createdAt: NOW,
  updatedAt: NOW,
};

const JL_ACTION_CREDITS: CreditRow[] = [
  lead("ענת ניב", "dub_director", "בימוי דיבוב"),
  lead("ענבר שטגר עזרא", "producer", "הפקת דיבוב"),
  dub("אמנון וולף", "באטמן / דמויות שונות"),
  dub("גלעד קלטר", "סופרמן / מרלין / הפינגווין / דמויות שונות"),
  dub("רונה בקרמן", "וונדר וומן / דמויות שונות"),
  dub(
    "תמיר סופר",
    "בוסטר גולד / מרטין סטיין / פלאש / אדם השחור / קלריון / דמויות שונות"
  ),
  dub(
    "צביקה פורמן",
    "ג'וקר / הוקמן / מיסטר מיינד / דו-פרצוף / ברייניאק / דארקסייד / מר מיקסיזפטילק / דמויות שונות"
  ),
  dub(
    "סער בדישי",
    "סייבורג / אטריגאן / לובו / לקס לות'ור / ג'ון קונסטנטין / גורילה גרוד / סולומון גראנדי / דמויות שונות"
  ),
  dub("יואב בר לב", "לקס לות'ור / דסאד / הפינגווין / דמויות שונות", 2018),
  dub(
    "אורי אומנותי",
    "ג'ייסון בלאד / פיירסטרום / ג'ון קונסטנטין / חץ ירוק / נהג חלל / שאזאם / דמויות שונות"
  ),
  dub(
    "ענת ניב",
    "זאטאנה / סבתא גודנס / ביג בארדה / לויס ליין / פויזן אייבי / דמויות שונות"
  ),
  dub("רועי ניב", "בלו ביטל / אטום / דמויות שונות"),
  dub("גדי לוי", "פלסטיק מן / פליקס פאוסט / מיסטר פריז / איש החידות / דמויות שונות"),
  dub("עינת אזולאי", "הארלי קווין / סטארגירל / דמויות שונות"),
  dub("מאיה מיטלפונקט", "סטארגיל / סופרגירל / ויקסן / דמויות שונות", 2018),
  guest("מיה אלון", "בראט / ד\"ר פייט הצעיר", 2017),
  guest("דניאל מגון", "סוואמפ ת'ינג (פרק 26)", 2018),
  guest("עדי ארד", "את'נה / ביג בארדה", 2018),
];

function activitiesFor(
  role: CreditRole,
  kind: ProductionKind
): ActivityCategory[] {
  const activity = roleToActivity(role);
  const surface: ActivityCategory =
    kind === "film_dubbed_foreign" ? "film" : "series";
  return activity === surface ? [surface] : [activity, surface];
}

function stubPerson(
  name: string,
  role: CreditRole,
  sourceUrl: string,
  kind: ProductionKind
): Person {
  const canonical = canonicalPersonName(name);
  return {
    id: `ht-${slugify(canonical) || "person"}`,
    name: canonical,
    nicknames: [],
    bio: "",
    tags: ["דיבוב", "הופ תמיר"],
    activities: activitiesFor(role, kind),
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
  kind: ProductionKind,
  people: Person[],
  byName: Map<string, Person>,
  byId: Map<string, Person>
): string {
  const preferred = PREFERRED_PERSON_ID[name];
  if (preferred && byId.has(preferred)) return preferred;

  const canonical = canonicalPersonName(name);
  const key = normalizePersonName(canonical);
  const existing = key ? byName.get(key) : undefined;
  if (existing) return existing.id;

  let person = stubPerson(name, role, sourceUrl, kind);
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
  match: (item: Production) => boolean
): ArchiveData {
  const productions = [...data.productions];
  const found = productions.filter(match);
  const previous =
    found.find((item) => item.id === production.id) || found[0];
  const id = previous?.id || production.id;
  const kept = productions.filter((item) => !match(item));
  kept.push({
    ...production,
    id,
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
  replacedIds.add(id);
  const sourceUrl = production.sourceUrl || "";
  const credits: Credit[] = assignBillingOrders(
    rows.map((row) => ({
      personId: resolvePersonId(
        row.personName,
        row.role,
        sourceUrl,
        production.kind,
        people,
        byName,
        byId
      ),
      productionId: id,
      role: row.role,
      heading: row.heading,
      characterName: row.character,
      year: row.year ?? production.year,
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

function titleKey(title: string): string {
  return title.replace(/אישים/g, "").replace(/\s+/g, " ").trim();
}

function isLyle(production: Production): boolean {
  if (production.id === LYLE_2022_ID || production.id === "ishim-krvkvdyl-lyyl") {
    return true;
  }
  const title = titleKey(production.title);
  return title === "קרוקודיל לייל" || title === "קרוקודייל לייל";
}

function isDcGirls(production: Production): boolean {
  if (production.id === DC_GIRLS_ID) return true;
  const title = titleKey(production.title).replace(/־/g, "-");
  return (
    title.startsWith("גיבורות-העל של די סי") ||
    title.startsWith("גיבורות העל של די סי")
  );
}

function isYoungJustice(production: Production): boolean {
  if (production.id === YOUNG_JUSTICE_ID) return true;
  return titleKey(production.title) === "ליגת הצדק - הדור הבא";
}

function isJlAction(production: Production): boolean {
  if (production.id === JL_ACTION_ID) return true;
  return titleKey(production.title) === "ליגת הצדק בפעולה";
}

/** ארבעה עמודי הופ תמיר: קרוקודיל לייל, גיבורות-העל של די סי, ליגת הצדק. */
export function applyIshimHopDec29Pages(data: ArchiveData): ArchiveData {
  return applyShow(
    applyShow(
      applyShow(
        applyShow(data, LYLE, LYLE_CREDITS, isLyle),
        DC_GIRLS,
        DC_GIRLS_CREDITS,
        isDcGirls
      ),
      YOUNG_JUSTICE,
      YOUNG_JUSTICE_CREDITS,
      isYoungJustice
    ),
    JL_ACTION,
    JL_ACTION_CREDITS,
    isJlAction
  );
}
