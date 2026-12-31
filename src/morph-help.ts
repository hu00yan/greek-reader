// Plain-English explanations for the Morpheus parse codes shown under every
// word: POS, case/gender/number/tense/mood/voice/person, dialect tags and
// the terse stem-type codes ("is_ews", "os_h_on", "w_stem,reg_conj").
// Pure and DOM-free so it can be unit-tested and reused by the help modal.
import type { Parse } from "./api";

export type LegendRow = readonly [code: string, meaning: string];

export const POS_LEGEND: readonly LegendRow[] = [
  ["N", "noun"],
  ["V", "verb"],
  ["P", "participle"],
  ["A", "adjective"],
  ["D", "adverb"],
  ["C", "conjunction"],
  ["R", "preposition"],
  ["X", "pronoun"],
  ["L", "article"],
  ["G", "particle"],
  ["M", "numeral"],
  ["E", "interjection"],
  ["I", "interjection"],
];

export const FEATURE_LEGEND: readonly LegendRow[] = [
  ["nom", "nominative"],
  ["gen", "genitive"],
  ["dat", "dative"],
  ["acc", "accusative"],
  ["voc", "vocative"],
  ["abl", "ablative"],
  ["masc", "masculine"],
  ["fem", "feminine"],
  ["neut", "neuter"],
  ["sg", "singular"],
  ["pl", "plural"],
  ["dual", "dual"],
  ["pres", "present"],
  ["imperf", "imperfect"],
  ["impf", "imperfect"],
  ["fut", "future"],
  ["aor", "aorist"],
  ["perf", "perfect"],
  ["plup", "pluperfect"],
  ["futperf", "future perfect"],
  ["ind", "indicative"],
  ["subj", "subjunctive"],
  ["opt", "optative"],
  ["imperat", "imperative"],
  ["inf", "infinitive"],
  ["part", "participle"],
  ["act", "active"],
  ["mid", "middle"],
  ["pass", "passive"],
  ["mp", "middle/passive"],
  ["1st", "1st person"],
  ["2nd", "2nd person"],
  ["3rd", "3rd person"],
  ["comp", "comparative"],
  ["superl", "superlative"],
  ["indeclform", "indeclinable"],
  ["adverbial", "adverbial"],
  ["enclitic", "enclitic"],
];

// Dialect labels and style/usage qualifiers that ride in the x field.
export const DIALECT_LEGEND: readonly LegendRow[] = [
  ["epic", "epic dialect"],
  ["homeric", "Homeric dialect"],
  ["attic", "Attic dialect"],
  ["doric", "Doric dialect"],
  ["ionic", "Ionic dialect"],
  ["aeolic", "Aeolic dialect"],
  ["koine", "Koine Greek"],
  ["common", "common dialect"],
  ["poetic", "poetic usage"],
  ["prose", "prose usage"],
  ["contr", "contracted form"],
  ["unaugmented", "without augment"],
  ["redupl", "reduplicated"],
  ["attic_redupl", "Attic reduplication"],
  ["pres_redupl", "reduplicated present"],
  ["nu_movable", "movable nu (-ν)"],
  ["syll_augment", "syllabic augment"],
  ["syncope", "syncopated stem"],
  ["apocope", "apocopated stem"],
  ["raw_preverb", "preverb kept uncontracted"],
  ["unasp_preverb", "preverb with de-aspiration"],
  ["short_subj", "short subjunctive"],
  ["late", "late form"],
  ["later", "later form"],
  ["rare", "rare"],
  ["enclitic", "enclitic"],
  ["iterative", "iterative"],
  ["frequentat", "frequentative"],
  ["causal", "causal"],
  ["diminutive", "diminutive"],
  ["adverb", "adverbial"],
  ["adverbial", "adverbial"],
  ["geog_name", "place name"],
  ["a_priv", "privative ἀ-/ἀν-"],
  ["art_adj", "article or adjective"],
];

// Noun/adjective declension and verb stem formations.
export const STEM_LEGEND: readonly LegendRow[] = [
  ["os_h_on", "1st/2nd-decl. adjective (-ος, -η, -ον)"],
  ["os_on", "2nd-declension (-ος, -ον)"],
  ["os_ou", "2nd-declension (-ος, -ου)"],
  ["h_hs", "1st-declension feminine (-η, -ης)"],
  ["hs_ou", "1st-declension masculine (-ης, -ου)"],
  ["hs_es", "3rd-declension (-ης, -ες)"],
  ["hs_eos", "3rd-declension s-stem (-ης, -εος)"],
  ["is_ews", "3rd-declension i-stem (-ις, -εως)"],
  ["is_idos", "3rd-declension (-ις, -ιδος)"],
  ["a_hs", "1st-declension masculine (-α, -ης)"],
  ["ma_matos", "3rd-declension (-μα, -ματος)"],
  ["eus_ews", "3rd-declension (-εύς, -έως)"],
  ["wn_onos", "3rd-declension (-ων, -ονος)"],
  ["wn_ontos", "3rd-declension (-ων, -οντος)"],
  ["wn_on", "comparative (-ων, -ον)"],
  ["wn_on_comp", "comparative (-ων, -ον)"],
  ["n_nos", "3rd-declension ν-stem (-ν, -νος)"],
  ["r_ros", "3rd-declension (-ρ, -ρος)"],
  ["wr_oros", "3rd-declension (-ωρ, -ορος)"],
  ["us_uos", "3rd-declension (-υς, -υος)"],
  ["us_eia_u", "3rd-decl. adjective (-υς, -εῖα, -ύ)"],
  ["eis_essa", "3rd-decl. adjective (-εις, -εσσα, -εν)"],
  ["oos_oon", "contracted 2nd-decl. adjective (-οος, -οον)"],
  ["eos_eh_eon", "3rd-decl. adjective (-εος, -εη, -εον)"],
  ["klehs_kleous", "3rd-decl. name (-κλῆς, -κλέους)"],
  ["c_kos", "3rd-declension (-ξ, -κος)"],
  ["c_gos", "3rd-declension (-ξ, -γος)"],
  ["s_tos", "verbal adjective (-τος)"],
  ["verb_adj1", "verbal adjective (-τέος)"],
  ["verb_adj2", "verbal adjective (-τός)"],
  ["irreg_decl3", "irregular 3rd-declension"],
  ["indeclform", "indeclinable"],
  ["w_stem", "ω-conjugation (thematic) stem"],
  ["reg_conj", "regular conjugation"],
  ["ew_pr", "ε-contract present (-έω)"],
  ["aw_pr", "α-contract present (-άω)"],
  ["ow_pr", "ο-contract present (-όω)"],
  ["evw_pr", "ε-contract present (-εύω)"],
  ["ajw_pr", "present stem formation"],
  ["ew_denom", "denominative in -έω"],
  ["aw_denom", "denominative in -άω"],
  ["ow_denom", "denominative in -όω"],
  ["iaw_denom", "denominative in -ιάω"],
  ["ew_fut", "future stem formation"],
  ["aw_fut", "future stem formation"],
  ["reg_fut", "regular future (-σω)"],
  ["fut_perf", "future perfect stem"],
  ["aor1", "1st aorist (sigmatic)"],
  ["aor2", "2nd aorist (thematic)"],
  ["aor_pass", "1st aorist passive (-θη-)"],
  ["aor2_pass", "2nd aorist passive (-η-)"],
  ["emi_aor", "-μι aorist"],
  ["omi_aor", "-μι aorist"],
  ["ami_aor", "-μι aorist"],
  ["ath_h_aor", "athematic aorist"],
  ["ath_w_aor", "athematic aorist"],
  ["ath_u_aor", "athematic aorist"],
  ["perf_act", "perfect active stem"],
  ["perf2_act", "2nd perfect active stem"],
  ["perfp_vow", "perfect middle/passive stem"],
  ["perfp_d", "perfect middle/passive stem"],
  ["perfp_g", "perfect middle/passive stem"],
  ["perfp_p", "perfect middle/passive stem"],
  ["perfp_s", "perfect middle/passive stem"],
  ["emi_pr", "-μι conjugation"],
  ["omi_pr", "-μι conjugation"],
  ["umi_pr", "-μι conjugation"],
  ["ami_pr", "-μι conjugation"],
  ["irreg_mi", "irregular -μι verb"],
  ["ath_primary", "athematic primary endings"],
  ["ath_secondary", "athematic secondary endings"],
  ["a_stem", "α-stem"],
  ["e_stem", "ε-stem"],
  ["o_stem", "ο-stem"],
  ["ev_stem", "ευ-stem"],
  ["av_stem", "αυ-stem"],
  ["izw", "-ίζω verb"],
  ["euw", "-εύω verb"],
  ["azw", "-άζω verb"],
  ["ss", "-σσω/-ττω verb"],
  ["ainw", "-αίνω verb"],
  ["unw", "-ύνω verb"],
  ["ptw", "-πτω verb"],
  ["allw", "-άλλω verb"],
  ["anw", "-άνω verb"],
  ["nw", "-νω verb"],
  ["eirw", "-είρω verb"],
  ["einw", "-είνω verb"],
  ["inw", "-ίνω verb"],
  ["iskw", "-ίσκω verb"],
  ["urw", "-ύρω verb"],
  ["uzw", "-ύζω verb"],
  ["numi", "-νυμι verb"],
  ["comp_only", "comparative only"],
  ["irreg_comp", "irregular comparative"],
  ["irreg_superl", "irregular superlative"],
];

const TOKEN_MAP = new Map<string, string>();
for (const [code, meaning] of [
  ...POS_LEGEND,
  ...FEATURE_LEGEND,
  ...DIALECT_LEGEND,
  ...STEM_LEGEND,
] as Array<[string, string]>) {
  if (!TOKEN_MAP.has(code)) TOKEN_MAP.set(code, meaning);
}

/** Expand one token, including slash alternatives ("nom/voc/acc"). */
export function explainToken(token: string): string | undefined {
  if (!token) return undefined;
  if (token.includes("/")) {
    const parts = token.split("/");
    const expanded = parts.map((part) => TOKEN_MAP.get(part));
    if (expanded.every((x): x is string => !!x)) return expanded.join("/");
    return undefined;
  }
  return TOKEN_MAP.get(token);
}

/** Readable expansion of a parse feature/x string, deduplicated in order. */
export function explainCodes(text: string): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/[\s·|,]+/)) {
    const token = raw.trim();
    if (!token) continue;
    const expanded = explainToken(token);
    if (!expanded || seen.has(expanded)) continue;
    seen.add(expanded);
    out.push(expanded);
  }
  return out.join(" · ");
}

/** Readable explanation of one parse's x field (dialects + stem types). */
export function explainX(x: string | undefined): string {
  return explainCodes(x ?? "");
}

/** Title/tooltip for a `.feats` line: raw codes plus their expansion. */
export function featsTitle(feats: string): string {
  const expanded = explainCodes(feats);
  return expanded ? `${feats} — ${expanded}` : feats;
}

/** One-line explanation for an entry in the side panel. */
export function explainParse(p: Parse): string {
  const feats = [p.p, p.f, p.x].filter(Boolean).join(" · ");
  return explainCodes(feats);
}

/** Chinese gloss for the grammar terms (English-first bilingual help). */
export const TERM_ZH: Readonly<Record<string, string>> = {
  N: "名词", V: "动词", P: "分词", A: "形容词", D: "副词", C: "连词",
  R: "介词", X: "代词", L: "冠词", G: "助词", M: "数词", E: "感叹词", I: "感叹词",
  nom: "主格", gen: "属格", dat: "与格", acc: "宾格", voc: "呼格", abl: "夺格",
  masc: "阳性", fem: "阴性", neut: "中性", sg: "单数", pl: "复数", dual: "双数",
  pres: "现在时", imperf: "未完成时", impf: "未完成时", fut: "将来时",
  aor: "不定过去时", perf: "完成时", plup: "过去完成时", futperf: "将来完成时",
  ind: "直陈式", subj: "虚拟式", opt: "祈愿式", imperat: "命令式", inf: "不定式",
  part: "分词", act: "主动", mid: "中动", pass: "被动", mp: "中被动",
  "1st": "第一人称", "2nd": "第二人称", "3rd": "第三人称",
  comp: "比较级", superl: "最高级", indeclform: "无变格",
  adverbial: "副词性", enclitic: "后附词",
  epic: "史诗体", homeric: "荷马体", attic: "阿提卡方言", doric: "多利亚方言",
  ionic: "伊奥尼亚方言", aeolic: "伊奥利亚方言", koine: "通用希腊语",
  common: "通行方言", poetic: "诗歌用语", prose: "散文用语", contr: "缩约形式",
  unaugmented: "无增音", redupl: "重叠", attic_redupl: "阿提卡重叠",
  pres_redupl: "现在时重叠", nu_movable: "可移ν", syll_augment: "音节增音",
  syncope: "词干缩略", apocope: "词尾截断", raw_preverb: "前缀词未缩约",
  unasp_preverb: "前缀词去送气", short_subj: "短虚拟式", late: "晚期形式",
  later: "后起形式", rare: "罕见", iterative: "反复体", frequentat: "频繁体",
  causal: "使役", diminutive: "指小词", geog_name: "地名",
  a_priv: "否定前缀ἀ-/ἀν-", art_adj: "冠词或形容词",
};

export function termZh(code: string): string | undefined {
  return TERM_ZH[code];
}
