/** Classic Ishim slugs that now have a Hop Tamir catalog page. */
export const LEGACY_PRODUCTION_IDS: Record<string, string> = {
  "ishim-tynkrbl": "ht-tynkrbl-2008",
  "ishim-tynkrbl-vhavtsr-habvd": "ht-tynkrbl-vhavtsr-hbvd",
  "ishim-tynkrbl-vhsvd-hksvm": "ht-tynkrbl-vhsvd-hksvm",
  "ishim-knpy-hram-srt": "ishim-knpy-hram",
  "ishim-kyph-advmh-hsypvr-hamyty": "ht-kyph-advmh",
  "bambi-he": "ishim-bmby",
  "ishim-aladyn-2-shvbv-shl-gapr": "ht-aladyn-2",
  "ishim-aladyn-3-aladyn-vmlk-hgnbym": "ht-aladyn-3",
  "ishim-msavt-gvlybr": "ht-msavt-gvlybr",
  "ishim-ayty-chbr-mkvkb-achr": "ht-ayty-chbr-mkvkb-achr",
  "ishim-amyl-vhblshym": "ht-amyl-vhblshym",
  "ishim-alpa-vavmgh": "ht-alpa-vavmgh",
  "ishim-antvny-hnmlh": "ht-antvny-hnmlh",
  "ht-bnnvt-bpygmvvt": "ishim-bnnvt-bpygmvt",
  "ishim-nbchrt-gybvry-hal": "ht-nbchrt-gybvry-hal",
  "ishim-byt-spr-lpyvt": "ht-byt-spr-lpyvt",
  /**
   * פיטר פן בשנים 1989, 1990 ו-1991 — כולם אל הסדרה 1990–1991.
   * המחזמר (1989), הסרט (1990) והחינוכית (1991).
   * לא ishim-pytr-pn (אין לו שנה, והוא לא הדף הזה) ולא 2013.
   */
  "ishim-pytr-pn-hmchzmr-1989": "ht-peter-pan-adventures",
  "ishim-pytr-pn-1990": "ht-peter-pan-adventures",
  "ishim-pytr-pn-chynvkyt": "ht-peter-pan-adventures",
  "ishim-pytr-pn-arvts-hyldym": "ht-pytr-pn-2013",
};

/** Exact classic titles whose role pages should link at the catalog id. */
export const CANONICAL_PRODUCTION_ID_BY_TITLE: Record<string, string> = {
  טינקרבל: "ht-tynkrbl-2008",
  "טינקרבל והאוצר האבוד": "ht-tynkrbl-vhavtsr-hbvd",
  "טינקרבל והסוד הקסום": "ht-tynkrbl-vhsvd-hksvm",
  "כיפה אדומה - הסיפור האמיתי": "ht-kyph-advmh",
  במבי: "ishim-bmby",
  "במבי 2": "ishim-bmby-2",
  "מסעות גוליבר": "ht-msavt-gvlybr",
  "אי.טי. - חבר מכוכב אחר": "ht-ayty-chbr-mkvkb-achr",
  "אמיל והבלשים": "ht-amyl-vhblshym",
  "אלפא ואומגה": "ht-alpa-vavmgh",
  "בית ספר לפיות": "ht-byt-spr-lpyvt",
  "אלאדין 2 - שובו של ג'אפר": "ht-aladyn-2",
  "אלאדין 3 - אלאדין ומלך הגנבים": "ht-aladyn-3",
  "אגדת טרזן": "ishim-agdt-trzn",
  "נבחרת גיבורי העל": "ht-nbchrt-gybvry-hal",
  "ג'ורג' מלך הג'ונגל": "ishim-gvrg-mlk-hgvngl",
  "קטעים עם מיקי והחבר'ה": "ishim-ktaym-am-myky-vhchbrh",
};

export function canonicalProductionId(id: string): string {
  return LEGACY_PRODUCTION_IDS[id] || id;
}
