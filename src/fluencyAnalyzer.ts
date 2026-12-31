export type SpokenPaceBand = "fast" | "golden" | "slow" | "unavailable";

export interface FillerHit {
  token: string;
  lang: "zh" | "en";
  count: number;
  tip: string;
}

export interface FluencyAnalysis {
  totalFillers: number;
  fillerHits: FillerHit[];
  fillerDensityPer100: number;
  zhChars: number;
  enWords: number;
  effectiveUnits: number;
  durationSec: number | null;
  paceAvailable: boolean;
  zhCpm: number | null;
  enWpm: number | null;
  primaryPaceLabel: string;
  paceBand: SpokenPaceBand;
  paceFeedback: string;
  paceTip: string;
}

// Keep speaking speed midpoints strictly aligned with src/oralScaffold.ts
const ZH_CHARS_PER_MIN_MID = 220;
const EN_WORDS_PER_MIN_MID = 120;
const MIN_PACE_DURATION_SEC = 10;

const TIPS = {
  hesitationSound: "停顿代替水词——吸气 0.5s 再开口，显得更笃定",
  bufferWord:
    '删掉缓冲词，直接亮判断词（"The trade-off is..." / "核心结论是..."）',
  repeatThen: "把「然后…然后…」换成结构词：第一/其次/最后，或 First / Next / Finally",
  enFiller: '用精确技术动词或 "for example" 替代，避免像日常闲聊',
  zhHedge: "去掉犹豫缓冲，先抛核心结论再补边界条件"
} as const;

const EN_WORD_CHAR_RE = /[A-Za-z0-9]/;

// Whitelist for legitimate English "like" (comparison, politeness, examples)
const EN_LIKE_MODAL_BEFORE_RE = /(?:would|could|should|['’]d)\s+$/i;
const EN_LIKE_PREF_BEFORE_RE =
  /(?:^|[\s,.;:!?()—–-])(?:i|we|they|you|he|she|users?|teams?)\s+$/i;
const EN_LIKE_PREF_AFTER_RE =
  /^\s+(?:to\s+[a-z]|using|working|building|this|that|it|the)/i;
const EN_LIKE_COMP_BEFORE_RE =
  /(?:looks?|feels?|seems?|acts?|works?|sounds?|behaves?|behaved|runs?|ran|something|anything|nothing|just|more|less|much|very|tools?|projects?|metrics?|systems?|models?|devices?|frameworks?|cases?|examples?|services?|platforms?|apps?|features?|bugs?|issues?|errors?)\s+$/i;
const EN_LIKE_BE_BEFORE_RE = /(?:was|were|be|is|i'm|it's|that's|we're)\s+$/i;
const EN_LIKE_PAUSE_BEFORE_RE = /(?:,\s*|\.{2,}\s*|…\s*|[—–-]\s*)$/;
const EN_LIKE_PAUSE_AFTER_RE = /^\s*(?:,|…|\.{2,}|[—–-])/;
const EN_LIKE_HESIT_BEFORE_RE =
  /(?:^|[\s,.;:!?])(?:um|uh|well|so|actually|basically|you know)[,\s]+$/i;
const EN_LIKE_FILLER_AFTER_RE =
  /^\s*(?:,|…|\.{2,}|[—–-]|really|super|very|so|kind\s+of|sort\s+of|totally|pretty|just|um|uh|you\s+know)\b/i;

// Chinese anti-false-positive context matchers
const ZH_SEQ_CUE_RE = /(?:先|首先|第一步|第一|起初)/;
const ZH_THEN_HESIT_AFTER_RE =
  /^(?:呢|就是|那个|呃|嗯|其实吧|怎么说呢|…|\.{2,}|[，,、；;])/;
const ZH_HESIT_BEFORE_RE = /(?:呃|嗯|就是|然后|那个)$/;
const ZH_DEMO_NOUN_AFTER_RE =
  /^(?:版本|接口|项目|指标|脚本|问题|场景|方案|模型|报错|模块|服务|设备|机器|用例|参数|字段|配置|流程|环节|分支|阶段|时间|时候|地方|方法|思路|工具|平台|系统|框架|文件|日志|报告|需求|数据|结果|页面|按钮|窗口|进程|线程|bug|case|eval|patch|agent|jenkins|pico|ue4|mcp)/i;
const ZH_PAUSE_AFTER_RE = /^(?:[，,、。…？！；;]|\.{2,}|那个|怎么说|就是|呃|嗯|其实|然后)/;
const ZH_DEF_PREFIX_RE =
  /(?:核心|本质|总结|意思|关键|重点|目的|结论|区别|痛点|问题|原因|目标|方案|思路|策略|标准|原则|前提|难点|亮点|优势|短板)$/;

function isAsciiWordChar(ch: string | undefined): boolean {
  return Boolean(ch && EN_WORD_CHAR_RE.test(ch));
}

function findPhraseOccurrences(
  source: string,
  needle: string,
  requireWordBoundary: boolean
): number[] {
  const hits: number[] = [];
  if (!needle) return hits;
  let pos = 0;
  while (pos <= source.length - needle.length) {
    const idx = source.indexOf(needle, pos);
    if (idx === -1) break;
    const end = idx + needle.length;
    if (requireWordBoundary) {
      const prevCh = idx > 0 ? source[idx - 1] : undefined;
      const nextCh = end < source.length ? source[end] : undefined;
      // Also avoid matching inside hyphenated words like "uh-oh"
      const isHyphenBound = prevCh === "-" || nextCh === "-";
      if (!isAsciiWordChar(prevCh) && !isAsciiWordChar(nextCh) && !isHyphenBound) {
        hits.push(idx);
      }
    } else {
      hits.push(idx);
    }
    pos = end;
  }
  return hits;
}

function isFillerLike(rawLower: string, idx: number): boolean {
  const end = idx + 4;
  const before = rawLower.slice(Math.max(0, idx - 28), idx);
  const after = rawLower.slice(end, Math.min(rawLower.length, end + 24));

  // Explicit hesitation/pause wrappers always count (e.g. "It was, like, um...")
  if (EN_LIKE_PAUSE_BEFORE_RE.test(before) && EN_LIKE_PAUSE_AFTER_RE.test(after)) {
    return true;
  }
  if (EN_LIKE_HESIT_BEFORE_RE.test(before) && !/^\s+a\s+/i.test(after)) {
    return true;
  }
  if (
    EN_LIKE_BE_BEFORE_RE.test(before) &&
    EN_LIKE_FILLER_AFTER_RE.test(after)
  ) {
    return true;
  }

  // Legitimate verb / comparison / example usages are excluded
  if (EN_LIKE_MODAL_BEFORE_RE.test(before)) return false;
  if (EN_LIKE_PREF_BEFORE_RE.test(before) && EN_LIKE_PREF_AFTER_RE.test(after)) {
    return false;
  }
  if (EN_LIKE_COMP_BEFORE_RE.test(before)) return false;

  // Sentence-initial pause: "like, I tested..."
  const beforeTrimmed = before.trim();
  if (
    (beforeTrimmed === "" || /[.!?]\s*$/.test(before)) &&
    /^\s*,/.test(after)
  ) {
    return true;
  }

  // Trailing pause / ellipsis: "... like" / ", like"
  if (EN_LIKE_PAUSE_BEFORE_RE.test(before) && /^\s*(?:$|[.!?…])/.test(after)) {
    return true;
  }

  return false;
}

function countChineseThenFillers(raw: string): number {
  const indices = findPhraseOccurrences(raw, "然后", false);
  if (indices.length === 0) return 0;

  let count = 0;
  let usedSequentialFirst = false;

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    const before = raw.slice(Math.max(0, idx - 40), idx);
    const nearBefore = raw.slice(Math.max(0, idx - 6), idx);
    const after = raw.slice(idx + 2, idx + 12);

    const isHesit =
      ZH_THEN_HESIT_AFTER_RE.test(after) ||
      /(?:呃|嗯|就是|那个)$/.test(nearBefore) ||
      (/[，,、…]\s*$/.test(nearBefore) && /^[，,、…]/.test(after));

    if (isHesit) {
      count++;
      continue;
    }

    if (i === 0 && ZH_SEQ_CUE_RE.test(before)) {
      usedSequentialFirst = true;
      continue;
    }

    if (indices.length >= 2) {
      if (i > 0 || !usedSequentialFirst) {
        count++;
      }
    }
  }

  return count;
}

function countChineseThatFillers(raw: string): number {
  const indices = findPhraseOccurrences(raw, "那个", false);
  let count = 0;
  for (const idx of indices) {
    const before = raw.slice(Math.max(0, idx - 8), idx);
    const after = raw.slice(idx + 2, idx + 16);

    const hasHesitBefore =
      /(?:呃|嗯|就是|然后|那个)$/.test(before) ||
      /[，,、…]\s*$/.test(before) && /^[，,、…]/.test(after);
    const hasPauseAfter = ZH_PAUSE_AFTER_RE.test(after);
    const isDemoNoun = ZH_DEMO_NOUN_AFTER_RE.test(after);

    if (isDemoNoun && !hasHesitBefore) {
      continue;
    }
    if (hasHesitBefore || hasPauseAfter) {
      count++;
    }
  }
  return count;
}

function countChineseJustIsFillers(raw: string): number {
  const indices = findPhraseOccurrences(raw, "就是", false);
  if (indices.length === 0) return 0;

  let count = 0;
  let nonDefCount = 0;

  for (const idx of indices) {
    const before = raw.slice(Math.max(0, idx - 8), idx);
    const after = raw.slice(idx + 2, idx + 12);

    // Whitelist logical connector "也就是说" (do not flag on 1st occurrence)
    const isThatIsToSay = idx > 0 && raw[idx - 1] === "也" && after.startsWith("说");
    if (isThatIsToSay) continue;

    const isHesitBefore = ZH_HESIT_BEFORE_RE.test(before);
    const isHesitAfter = ZH_PAUSE_AFTER_RE.test(after) || /^说/.test(after);
    const isDef = ZH_DEF_PREFIX_RE.test(before) && !isHesitBefore && !isHesitAfter;

    if (isDef) continue;

    nonDefCount++;
    if (isHesitBefore || isHesitAfter || nonDefCount >= 2) {
      count++;
    }
  }
  return count;
}

function countChineseUmSound(raw: string): number {
  const indices = findPhraseOccurrences(raw, "嗯", false);
  let count = 0;
  for (const idx of indices) {
    const nextCh = raw[idx + 1];
    // Skip affectionate/acknowledgement idiom "嗯哼"
    if (nextCh === "哼") continue;
    count++;
  }
  return count;
}

/**
 * Pure, deterministic CN/EN spoken filler-word & measured speaking pace analyzer.
 * Zero IO, zero DOM, linear-time scanning without catastrophic regex backtracking.
 */
export function analyzeSpokenFluency(
  text: string,
  durationSec?: number | null
): FluencyAnalysis {
  const raw = typeof text === "string" ? text : "";
  const lower = raw.toLowerCase();

  const zhMatches = raw.match(/[\u4e00-\u9fff]/g);
  const enMatches = raw.match(/[A-Za-z][A-Za-z0-9]*(?:['’-][A-Za-z0-9]+)*/g);
  const zhChars = zhMatches ? zhMatches.length : 0;
  const enWords = enMatches ? enMatches.length : 0;
  const effectiveUnits = zhChars + enWords;

  const fillerHits: FillerHit[] = [];
  const pushHit = (
    token: string,
    lang: "zh" | "en",
    count: number,
    tip: string
  ) => {
    if (count > 0) {
      fillerHits.push({ token, lang, count, tip });
    }
  };

  // Chinese context-aware fillers
  pushHit("呃", "zh", findPhraseOccurrences(raw, "呃", false).length, TIPS.hesitationSound);
  pushHit("嗯", "zh", countChineseUmSound(raw), TIPS.hesitationSound);
  pushHit("其实吧", "zh", findPhraseOccurrences(raw, "其实吧", false).length, TIPS.zhHedge);
  pushHit("怎么说呢", "zh", findPhraseOccurrences(raw, "怎么说呢", false).length, TIPS.zhHedge);
  pushHit("就是", "zh", countChineseJustIsFillers(raw), TIPS.bufferWord);
  pushHit("然后", "zh", countChineseThenFillers(raw), TIPS.repeatThen);
  pushHit("那个", "zh", countChineseThatFillers(raw), TIPS.bufferWord);

  // English word-boundary fillers
  pushHit("um", "en", findPhraseOccurrences(lower, "um", true).length, TIPS.hesitationSound);
  pushHit("uh", "en", findPhraseOccurrences(lower, "uh", true).length, TIPS.hesitationSound);
  pushHit("you know", "en", findPhraseOccurrences(lower, "you know", true).length, TIPS.enFiller);
  pushHit("basically", "en", findPhraseOccurrences(lower, "basically", true).length, TIPS.bufferWord);
  pushHit("sort of", "en", findPhraseOccurrences(lower, "sort of", true).length, TIPS.bufferWord);

  let likeCount = 0;
  for (const idx of findPhraseOccurrences(lower, "like", true)) {
    if (isFillerLike(lower, idx)) likeCount++;
  }
  pushHit("like", "en", likeCount, TIPS.enFiller);

  fillerHits.sort((a, b) => b.count - a.count || a.token.localeCompare(b.token));
  const totalFillers = fillerHits.reduce((acc, h) => acc + h.count, 0);
  const fillerDensityPer100 =
    effectiveUnits > 0
      ? Number(((totalFillers / effectiveUnits) * 100).toFixed(1))
      : 0;

  const validDuration =
    typeof durationSec === "number" &&
    Number.isFinite(durationSec) &&
    durationSec >= MIN_PACE_DURATION_SEC
      ? durationSec
      : null;

  if (validDuration === null || effectiveUnits === 0) {
    return {
      totalFillers,
      fillerHits,
      fillerDensityPer100,
      zhChars,
      enWords,
      effectiveUnits,
      durationSec:
        typeof durationSec === "number" && Number.isFinite(durationSec)
          ? durationSec
          : null,
      paceAvailable: false,
      zhCpm: null,
      enWpm: null,
      primaryPaceLabel: "",
      paceBand: "unavailable",
      paceFeedback: "",
      paceTip: ""
    };
  }

  const zhCpm =
    zhChars > 0 ? Number(((zhChars / validDuration) * 60).toFixed(1)) : null;
  const enWpm =
    enWords > 0 ? Number(((enWords / validDuration) * 60).toFixed(1)) : null;

  const expectedSec =
    zhChars / (ZH_CHARS_PER_MIN_MID / 60) +
    enWords / (EN_WORDS_PER_MIN_MID / 60);
  const paceRatio = expectedSec / validDuration;

  let paceBand: SpokenPaceBand;
  let paceFeedback: string;
  let paceTip: string;
  if (paceRatio > 1.15) {
    paceBand = "fast";
    paceFeedback = "语速偏快";
    paceTip = "稍微压半拍，结论句后停 1 秒让面试官记重点。";
  } else if (paceRatio >= 0.75) {
    paceBand = "golden";
    paceFeedback = "黄金口述语速";
    paceTip = "节奏很稳，方便面试官跟上你的证据链。";
  } else {
    paceBand = "slow";
    paceFeedback = "偏慢或停顿多";
    paceTip = "如果是边打字边思考属正常；真口述时可先用三段骨架稳住前 10 秒。";
  }

  let primaryPaceLabel: string;
  if (zhChars >= enWords * 2 || enWords === 0) {
    primaryPaceLabel = `${Math.round(zhCpm ?? 0)} 字/分`;
  } else if (zhChars === 0 && enWords > 0) {
    primaryPaceLabel = `${Math.round(enWpm ?? 0)} WPM`;
  } else {
    primaryPaceLabel = `${Math.round(zhCpm ?? 0)} 字 + ${Math.round(
      enWpm ?? 0
    )} 词/分`;
  }

  return {
    totalFillers,
    fillerHits,
    fillerDensityPer100,
    zhChars,
    enWords,
    effectiveUnits,
    durationSec: validDuration,
    paceAvailable: true,
    zhCpm,
    enWpm,
    primaryPaceLabel,
    paceBand,
    paceFeedback,
    paceTip
  };
}
