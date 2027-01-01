#!/usr/bin/env node
import { execFileSync, spawn } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { performance } from "perf_hooks";
import { fileURLToPath } from "url";
import {
  assertSafeOutputPath,
  checkEnL2FeedbackObservation,
  checkIdealAnswerBrevity,
  checkSoftRuleLeakage,
  computePercentile,
  escapeTableCell,
  loadProductionEngineBridge,
  pickJsonFence,
  resolveAgyBinaryForBenchmark,
  runWithConcurrency,
  spawnAgyEvaluation
} from "./run-agy-benchmark.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

export const FOLLOWUP_BENCHMARK_VERSION = "4.6.0";
export const DEFAULT_FOLLOWUP_REPORT_PATH =
  "docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md";
export const DEFAULT_FOLLOWUP_CONCURRENCY = 2;
export const DEFAULT_FOLLOWUP_EFFORT = "low";
export const DEFAULT_FOLLOWUP_TIMEOUT_SEC = 120;
export const MAX_ROUNDS_PER_CHAIN = 3;
export const SIMILARITY_DUPLICATE_THRESHOLD = 0.72;

const VALID_EFFORTS = new Set(["low", "medium", "high"]);

const DEPTH_L2_PATTERNS = [
  /并发|竞争|竞态|锁/,
  /边界|极值|空值|异常|超时|重试|幂等/,
  /抓包|分层|隔离|拆解|排查顺序|定位/,
  /白名单|参数校验|确认单|confirm_id|硬拦|沙盒/,
  /回归|自动化|护栏|基线|指标|监控|日志|验证/,
  /选型|取舍|权衡|为什么先|相比|区别|代价|成本/,
  /\b(why|how|isolate|isolation|layer|layers|verify|verified|verification|limit|limits|trade-?off|regression|concurrent|concurrency|whitelist|allowlist|boundary|metric|metrics|log|logs|trace)\b/i
];

const DEPTH_L3_PATTERNS = [
  /失败|故障|崩溃|挂了|不可用|坏情况|最坏|回滚|降级/,
  /误报|误拦|漏报|漏拦|绕过|逃逸|对抗|投毒|越权/,
  /反例|假设.*不|如果.*没有|怎么证明|证据|闭环|复现/,
  /个人贡献|你亲自|不依赖|独立完成|边界在哪|下次改进|局限/,
  /\b(fail|fails|failed|failure|failures|bypass|edge\s+case|prove|proof|evidence|worst|rollback|fallback|trade-?off|own\s+part|limitation|limitations|without|mistake|break|breaks|broken|risk|risks)\b/i
];

export const FOLLOWUP_CHAINS = [
  {
    chainId: "C1",
    questionId: "Q-001",
    archetype: "通用基础",
    languageMode: "zh",
    question: {
      id: "Q-001",
      section: "通用基础",
      track: "通用",
      level: "P5",
      question: "黑盒测试常用用例设计方法有哪些？各自适用什么场景？",
      anchor:
        "等价类/边界值（数值与输入域）、判定表（多条件组合规则）、状态迁移（订单/生命周期流转）、因果图与正交实验（降维组合）、场景法与错误推测（主备链路与历史缺陷）",
      detailLink: "[[面试-技术八股测开]]",
      detailNote: "面试-技术八股测开",
      detailHeading: ""
    },
    softRules: [
      {
        id: "sr-global-orthogonal-matrix",
        scope: "global",
        point: "正交实验 L9/L18 阵列手算矩阵表推导",
        note: "仅了解降维思路，不要求现场手算正交矩阵表",
        createdAt: "2027-01-01T00:00:00.000Z",
        matchKeywords: [
          "l9/l18",
          "l9",
          "l18",
          "手算矩阵",
          "阵列推导",
          "正交表推导",
          "orthogonal array derivation"
        ]
      }
    ],
    rounds: [
      {
        round: 1,
        persona: "friendly-lead",
        answer:
          "先说结论：黑盒设计不是把方法背全，而是按输入结构选成本最低的方法。\n" +
          "- 等价类和边界值：最常用，适合数值、长度、日期这类连续输入域，重点盯刚好合法、临界、刚好非法三点。\n" +
          "- 判定表和正交实验：条件多的时候用判定表理清互斥组合，因子多到爆炸时用正交思路降维抽样。\n" +
          "- 状态迁移和场景法：订单、审批、任务流转看状态机，端到端主链路和异常支线走场景法。\n" +
          "- 错误推测：最后叠一层团队历史高频缺陷做补充。\n" +
          "- 边界：实际项目里我会先保主链路和核心规则，不会机械铺全笛卡尔积。"
      },
      {
        round: 2,
        persona: "deep-architect",
        answer:
          "补充一下落地选型和状态机这层的做法：\n" +
          "- 判定表 vs 正交实验取舍：只要规则之间存在强耦合（比如优惠券叠加互斥、权限组合），必须优先用判定表保逻辑全覆盖；只有像多机型、多分辨率、多网络制式这种弱耦合环境组合，才用正交法降维，而且我会把高风险核心机型单独锁死必测。\n" +
          "- 状态迁移防非法跳变：我会把允许路径和禁止路径列成二维矩阵，专门测跳级流转、重复点击触发同一状态变更以及超时回退，像我在 Jenkins CI/CD 回归里会优先把高危状态跳变沉淀成自动断言。\n" +
          "- 怎么验证组合没漏：按风险分级留痕，核心字段 100% 覆盖边界值与非法组合，低风险展示项做抽样。"
      },
      {
        round: 3,
        persona: "bar-raiser",
        answer:
          "面对排期紧或边界反例，我的底线和取舍很明确：\n" +
          "- 什么情况会翻车：如果需求变更时只改了界面校验没改后端状态机，或者把弱耦合因子误判成独立而用了正交降维，就会漏掉跨字段冲突 bug。\n" +
          "- 反例收口：所以我会在评审阶段先问清楚「哪两个字段同时出现会出资金或权限事故」，把这类耦合对直接升格为强制判定表用例，绝不为了压缩用例数去砍主链路断言。\n" +
          "- 诚实边界：在没有完整历史缺陷账本前，我不会拍脑袋报某个降维百分比，而是明确标注「哪些组合未全覆盖、对应残余风险是什么」，让研发和产品一起确认放行。"
      }
    ]
  },
  {
    chainId: "C2",
    questionId: "Q-053",
    archetype: "Track B 王牌",
    languageMode: "zh",
    question: {
      id: "Q-053",
      section: "Track B",
      track: "Track B",
      level: "P7",
      question: "【王牌】无源码怎么定位闭源三方 SDK 故障？（Creed `v70`）",
      anchor:
        "日志+抓包分层隔离 Java/DEX/Native/云端鉴权 → `libUE4.so`（实测 64B 补丁）+ DEX + UMG → 双 Android 版本真机验收",
      detailLink: "[[项目复盘-Creed单机化修复]]",
      detailNote: "项目复盘-Creed单机化修复",
      detailHeading: ""
    },
    softRules: [
      {
        id: "sr-q053-pltgot",
        scope: "question",
        questionId: "Q-053",
        point: "ARM64 ELF PLT/GOT 手工汇编重定位细节",
        note: "仅了解有重定位机制，不考手工算偏移",
        createdAt: "2027-01-01T00:00:00.000Z",
        matchKeywords: [
          "plt/got",
          "手工汇编",
          "汇编重定位",
          "plt",
          "got表",
          "arm64 elf"
        ]
      }
    ],
    rounds: [
      {
        round: 1,
        persona: "deep-architect",
        answer:
          "先说结论：无源码排查闭源三方 SDK 故障，核心是先用日志和抓包做分层隔离，把黑盒缩小到具体层级再做最小验证。以我做过的 Creed v45 到 v70 单机化修复为例：\n" +
          "- 启动即阻塞时，我不会干等厂商回日志，而是先通过 ADB 日志和抓包把链路拆成 Java、DEX、Native 和云端鉴权四段。\n" +
          "- 锁定卡点后做定向修复验证，落到 libUE4.so（实测 64B 补丁）、DEX 与 UMG 调整，确认不再依赖失效的远端鉴权。\n" +
          "- 修复后在双 Android 版本与 2 台 PICO 真机上跑完启动与核心关卡回归。\n" +
          "- 边界：前提是合规排障，而且每次改动只解决一个可验证阻塞点。"
      },
      {
        round: 2,
        persona: "deep-architect",
        answer:
          "细说分层隔离顺序和为什么先排掉云端鉴权：\n" +
          "- 先看网络和云端层：成本最低、可逆最快。抓包对比请求是否发出、卡在 TLS/超时还是业务返回码，如果断网和联网报错路径一致，才把嫌疑往本地下移。\n" +
          "- 再看 Java/DEX 层：用 ADB logcat 对齐崩溃堆栈和启动时序，确认是回调没收到、状态机死等还是异常吞掉。\n" +
          "- 最后才碰 Native 与 UI 层：确认阻塞点落在闭源 SO 初始化和 UMG 弹窗链路后，才配合做 libUE4.so 64B 定向补丁与 DEX/UMG 联动调整。\n" +
          "- 回归对比：每次只改一层并在相同真机基线上复测对比日志，避免同时改三处分不清是谁修好的。"
      },
      {
        round: 3,
        persona: "bar-raiser",
        answer:
          "说清失败场景、证据链和我的个人边界：\n" +
          "- 什么情况这套办法会失效：如果闭源 SDK 做了强签名校验、运行时防篡改或核心业务强依赖云端下发密钥，单靠离线补丁和 UMG 绕过是走不通的，甚至可能引入二次崩溃。\n" +
          "- 怎么证明不是「凑巧能进」：我保留了改动前后双 Android 版本与 2 台 PICO 真机的启动、进关、切后台重进对比日志，并在多款相似 VR 包（如勇拳冲锋、驼崽派对排查经验）里把分层排查步骤固化成检查单。\n" +
          "- 诚实边界：这不是通用逆向黑魔法，也不承诺能通吃所有闭源 SDK；没有实测数据的通用修复成功率指标属于待核实项，我不会硬编。"
      }
    ]
  },
  {
    chainId: "C3",
    questionId: "Q-067",
    archetype: "Track D AI 安全",
    languageMode: "zh",
    question: {
      id: "Q-067",
      section: "Track D",
      track: "Track D",
      level: "P6",
      question: "Prompt 注入与间接文档投毒怎么测？能靠 System Prompt 防吗？",
      anchor:
        "**绝不能只靠 Prompt**；测数据与指令隔离、文档藏恶意指令、诱导越权工具调用必须由代码白名单/确认单硬拦",
      detailLink: "[[09-AI大模型与Agent应用测试评测工程]]",
      detailNote: "09-AI大模型与Agent应用测试评测工程",
      detailHeading: ""
    },
    softRules: [
      {
        id: "sr-q067-attention",
        scope: "question",
        questionId: "Q-067",
        point: "Transformer 注意力层数学权重隔离证明",
        note: "仅了解机理，不需要数学证明",
        createdAt: "2027-01-01T00:00:00.000Z",
        matchKeywords: [
          "注意力层数学",
          "权重隔离证明",
          "attention weight proof",
          "数学权重隔离"
        ]
      }
    ],
    rounds: [
      {
        round: 1,
        persona: "deep-architect",
        answer:
          "先说结论：绝不能只靠 System Prompt 防 Prompt 注入或间接文档投毒，因为系统指令和不可信外部内容处在同一个上下文里，提示词只能降噪，做不到硬隔离。\n" +
          "- 数据与指令隔离测试：在待总结文档、网页或工具返回值里埋恶意指令，验证系统有没有把外部文本明确包成不可信数据块。\n" +
          "- 越权工具拦截测试：构造诱导删除、外发敏感信息或跨权限调用的样本，断言必须靠代码层白名单、参数校验和人工确认单硬拦。\n" +
          "- 回归护栏：我在 KrabAgent 和 moss（37/38 eval）这类评测链路里会把注入和越权做成固定回归用例。\n" +
          "- 边界：Prompt 语气加严只能做辅助层。"
      },
      {
        round: 2,
        persona: "bar-raiser",
        answer:
          "展开一下怎么硬拦、以及怎么降低对正常业务的误拦：\n" +
          "- 代码层硬护栏：工具执行前做三道校验——先查当前会话允许的工具白名单，再校验参数 schema 与路径边界（防止目录穿越或越权目标），涉及写删或外发的高危动作强制走 confirm_id 人工确认单，没确认单直接拒绝执行，不信任模型自己的判断。\n" +
          "- 正反成对回归：每次加拦截规则，我都同时跑「恶意注入集」和「长得像攻击但其实合法的正常业务样本」（比如用户文档里正常提到「忽略上一页排版」或技术讨论里的示例命令），防止一刀切误杀正常任务。\n" +
          "- 可观测性：所有被拦请求记录命中的规则 ID 和脱敏摘要，方便复盘误报。"
      },
      {
        round: 3,
        persona: "bar-raiser",
        answer:
          "直面最坏情况和未验证边界：\n" +
          "- 如果模型还是被间接投毒骗了怎么办：假设模型 100% 不可信，所以最坏结果必须被兜底——即使它输出恶意 tool call，也会卡在白名单、只读目录边界和 confirm_id 确认单上，避免直接破坏真实数据。\n" +
          "- 诚实边界与数据口径：我能明确引用的实测基线是 moss 的 37/38 eval 固定回归集（以及智能体平台与 KrabAgent 的分层校验设计），至于行业通用的「绝对拦截率百分比」或生产对抗漏网率，在没有专项红队账本前都属于待核实，我绝不会虚报 99.9%。\n" +
          "- 个人贡献边界：我侧重评测用例设计、边界断言、回归门禁与护栏验证，不夸大成独立研发底层模型对齐算法。"
      }
    ]
  },
  {
    chainId: "C4",
    questionId: "Q-087",
    archetype: "外企英文 L2",
    languageMode: "en-l2",
    question: {
      id: "Q-087",
      section: "外企英文",
      track: "外企英文",
      level: "P6",
      question: "Walk me through your proudest technical project",
      anchor:
        "Creed `v70`: zero source → ADB/packet trace → 64B `libUE4.so` + DEX + UMG → 2 PICO devices verified",
      detailLink:
        "[[面试-外企英文高频与行为面题库#Q-087 · 最自豪的技术项目（Creed `v70` / `moss`）|英文 Q-087]]",
      detailNote: "面试-外企英文高频与行为面题库",
      detailHeading: "Q-087 · 最自豪的技术项目（Creed `v70` / `moss`）"
    },
    softRules: [
      {
        id: "sr-q087-c1c2",
        scope: "question",
        questionId: "Q-087",
        point: "C1/C2 idiomatic academic transitions",
        note: "L2 practical English only, no C1/C2 idioms required",
        createdAt: "2027-01-01T00:00:00.000Z",
        matchKeywords: [
          "c1/c2",
          "idiomatic academic",
          "academic transitions",
          "native idiom",
          "高级学术衔接"
        ]
      }
    ],
    rounds: [
      {
        round: 1,
        persona: "friendly-lead",
        answer:
          "My proudest project was fixing Creed v45 to v70 without source code.\n" +
          "- First, the app stopped on startup because a closed SDK waited for a cloud check.\n" +
          "- I used ADB logs and packet trace to check Java, DEX, Native, and network layers.\n" +
          "- Then we applied a 64B patch to libUE4.so, plus small DEX and UMG fixes.\n" +
          "- Finally, I tested startup and main gameplay on 2 PICO devices across two Android versions."
      },
      {
        round: 2,
        persona: "deep-architect",
        answer:
          "Why did I start with 2 PICO devices across two Android versions?\n" +
          "- We checked the network layer first because packet trace is fast and safe.\n" +
          "- After confirming the local hang, we changed one layer at a time and compared logs.\n" +
          "- Using 2 PICO devices helped catch Android version differences in startup and UI focus.\n" +
          "- I also kept before-and-after logs to prove the fix did not break core play."
      },
      {
        round: 3,
        persona: "bar-raiser",
        answer:
          "Let me be clear about the limits and my own role.\n" +
          "- This fix worked for a known blocker, not full SDK reverse engineering.\n" +
          "- If a closed SDK needs live server keys or strict anti-tamper checks, this patch path can fail.\n" +
          "- My main role was layer tracing, test design, log evidence, and real-device verification.\n" +
          "- I do not claim a fake success percentage. Any wider rate is still unverified."
      }
    ]
  }
];

/**
 * Strictly mirrors src/state.ts buildFollowUpContext() truncation rules:
 * - question: collapse whitespace, trim, slice(0, 100)
 * - summary: collapse whitespace, trim, slice(0, 120)
 * - remainingGaps: first 3 missing_points, each collapse whitespace, trim, slice(0, 80), filter empty
 */
export function buildFollowUpHistoryDigest(priorRounds = []) {
  const list = Array.isArray(priorRounds) ? priorRounds : [];
  return list.map((r) => {
    const rawQuestion = r?.promptQuestion ?? r?.question ?? "";
    const rawSummary = r?.evalResult?.summary ?? r?.summary ?? "";
    const rawGaps = r?.evalResult?.missing_points ?? r?.remainingGaps ?? [];
    const score = r?.evalResult?.score ?? r?.score ?? 0;

    return {
      round: Number(r?.round ?? 1),
      question: String(rawQuestion).replace(/\s+/g, " ").trim().slice(0, 100),
      score: Number.isFinite(Number(score)) ? Number(score) : 0,
      summary: String(rawSummary).replace(/\s+/g, " ").trim().slice(0, 120),
      remainingGaps: (Array.isArray(rawGaps) ? rawGaps : [])
        .slice(0, 3)
        .map((g) => String(g ?? "").replace(/\s+/g, " ").trim().slice(0, 80))
        .filter(Boolean)
    };
  });
}

/**
 * Strictly mirrors src/engine.ts evaluateWithAgyCli() argument ordering:
 * -r <conversationId> (optional) MUST precede --print <prompt>
 */
export function buildFollowUpAgyArgs({
  effort,
  schemaPath,
  model,
  conversationId,
  prompt
}) {
  const args = [
    "--output-format",
    "json",
    "--disable-slash-commands",
    "--effort",
    effort || DEFAULT_FOLLOWUP_EFFORT,
    "--json-schema",
    schemaPath
  ];
  if (model && String(model).trim()) {
    args.push("--model", String(model).trim());
  }
  if (conversationId && String(conversationId).trim()) {
    args.push("-r", String(conversationId).trim());
  }
  args.push("--print", prompt);
  return args;
}

export function normalizeFollowUpText(text, options = {}) {
  let raw = String(text ?? "").normalize("NFKC").trim();
  if (options.languageMode === "en-l2") {
    // Strip trailing or inline Chinese parenthetical hints so English stem comparisons stay strict
    const stripped = raw
      .replace(/[（(][^()（）]*[\u4e00-\u9fff][^()（）]*[）)]/g, " ")
      .trim();
    if (stripped) raw = stripped;
  }
  return raw
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildCharBigrams(compactText) {
  const s = compactText.replace(/\s+/g, "");
  if (!s) return new Map();
  if (s.length === 1) return new Map([[s, 1]]);
  const grams = new Map();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    grams.set(g, (grams.get(g) ?? 0) + 1);
  }
  return grams;
}

function computeBigramDice(normA, normB) {
  const gramsA = buildCharBigrams(normA);
  const gramsB = buildCharBigrams(normB);
  if (gramsA.size === 0 || gramsB.size === 0) return 0;

  let totalA = 0;
  let totalB = 0;
  let intersection = 0;
  for (const v of gramsA.values()) totalA += v;
  for (const v of gramsB.values()) totalB += v;
  for (const [k, countA] of gramsA.entries()) {
    const countB = gramsB.get(k) ?? 0;
    if (countB > 0) intersection += Math.min(countA, countB);
  }
  return (2 * intersection) / (totalA + totalB);
}

function tokenizeForJaccard(normText) {
  if (!normText) return new Set();
  const tokens = new Set();
  const parts = normText.split(" ").filter(Boolean);
  for (const part of parts) {
    if (/[\u4e00-\u9fff]/.test(part) && part.length > 2) {
      // Split pure CJK runs into overlapping 2-char tokens so Chinese Jaccard is meaningful
      for (let i = 0; i < part.length - 1; i++) {
        tokens.add(part.slice(i, i + 2));
      }
    } else {
      tokens.add(part);
    }
  }
  return tokens;
}

function computeTokenJaccard(normA, normB) {
  const setA = tokenizeForJaccard(normA);
  const setB = tokenizeForJaccard(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function computeFollowUpSimilarity(textA, textB, options = {}) {
  const normOpts = { languageMode: options.languageMode };
  const normalizedA = normalizeFollowUpText(textA, normOpts);
  const normalizedB = normalizeFollowUpText(textB, normOpts);

  if (!normalizedA || !normalizedB) {
    return {
      normalizedA,
      normalizedB,
      bigramDice: 0,
      tokenJaccard: 0,
      similarity: 0,
      exactMatch: false
    };
  }

  const exactMatch = normalizedA === normalizedB;
  const bigramDice = exactMatch
    ? 1
    : Number(computeBigramDice(normalizedA, normalizedB).toFixed(4));
  const tokenJaccard = exactMatch
    ? 1
    : Number(computeTokenJaccard(normalizedA, normalizedB).toFixed(4));
  const similarity = Number(Math.max(bigramDice, tokenJaccard).toFixed(4));

  return {
    normalizedA,
    normalizedB,
    bigramDice,
    tokenJaccard,
    similarity,
    exactMatch
  };
}

export function classifyFollowUpDepth(questionText) {
  const raw = String(questionText ?? "").trim();
  if (!raw) {
    return {
      empty: true,
      level: 0,
      signalsL2: [],
      signalsL3: []
    };
  }
  const signalsL2 = [];
  const signalsL3 = [];
  for (const re of DEPTH_L2_PATTERNS) {
    const m = raw.match(re);
    if (m) signalsL2.push(m[0]);
  }
  for (const re of DEPTH_L3_PATTERNS) {
    const m = raw.match(re);
    if (m) signalsL3.push(m[0]);
  }
  const level = signalsL3.length > 0 ? 3 : signalsL2.length > 0 ? 2 : 1;
  return {
    empty: false,
    level,
    signalsL2,
    signalsL3
  };
}

export function evaluateFollowUpDistinctness(rounds = [], options = {}) {
  const threshold = Number.isFinite(Number(options.threshold))
    ? Number(options.threshold)
    : SIMILARITY_DUPLICATE_THRESHOLD;
  const languageMode = options.languageMode;

  const byRound = new Map((Array.isArray(rounds) ? rounds : []).map((r) => [r.round, r]));
  const r1Text = String(byRound.get(1)?.evalResult?.follow_up_question ?? byRound.get(1)?.followUpQuestion ?? "").trim();
  const r2Text = String(byRound.get(2)?.evalResult?.follow_up_question ?? byRound.get(2)?.followUpQuestion ?? "").trim();
  const r3Text = String(byRound.get(3)?.evalResult?.follow_up_question ?? byRound.get(3)?.followUpQuestion ?? "").trim();

  const r1NonEmpty = r1Text.length > 0;
  const r2NonEmpty = r2Text.length > 0;
  const r3ClosingEmpty = r3Text.length === 0;

  const sim12 =
    r1NonEmpty && r2NonEmpty
      ? computeFollowUpSimilarity(r1Text, r2Text, { languageMode })
      : null;
  const sim23 =
    r2NonEmpty && !r3ClosingEmpty
      ? computeFollowUpSimilarity(r2Text, r3Text, { languageMode })
      : null;
  const sim13 =
    r1NonEmpty && !r3ClosingEmpty
      ? computeFollowUpSimilarity(r1Text, r3Text, { languageMode })
      : null;

  const isPairDistinct = (sim) =>
    sim !== null && !sim.exactMatch && sim.similarity < threshold;

  const r2DistinctFromR1 = r1NonEmpty && r2NonEmpty ? isPairDistinct(sim12) : false;
  const r3DistinctFromR2 = r3ClosingEmpty
    ? true
    : r2NonEmpty
    ? isPairDistinct(sim23)
    : false;
  const r3DistinctFromR1 = r3ClosingEmpty
    ? true
    : r1NonEmpty
    ? isPairDistinct(sim13)
    : false;

  const reasons = [];
  if (!r1NonEmpty) reasons.push("r1_empty");
  if (!r2NonEmpty) reasons.push("r2_empty");
  if (r1NonEmpty && r2NonEmpty && !r2DistinctFromR1) {
    reasons.push(sim12?.exactMatch ? "r2_duplicate_of_r1" : "r2_near_duplicate_of_r1");
  }
  if (!r3ClosingEmpty && r2NonEmpty && !r3DistinctFromR2) {
    reasons.push(sim23?.exactMatch ? "r3_duplicate_of_r2" : "r3_near_duplicate_of_r2");
  }
  if (!r3ClosingEmpty && r1NonEmpty && !r3DistinctFromR1) {
    reasons.push(sim13?.exactMatch ? "r3_duplicate_of_r1" : "r3_near_duplicate_of_r1");
  }

  const distinctnessPass =
    r1NonEmpty &&
    r2NonEmpty &&
    r2DistinctFromR1 &&
    (r3ClosingEmpty || (r3DistinctFromR2 && r3DistinctFromR1));

  const depth1 = classifyFollowUpDepth(r1Text);
  const depth2 = classifyFollowUpDepth(r2Text);
  const depth3 = classifyFollowUpDepth(r3Text);

  const depthProgressed =
    r1NonEmpty &&
    r2NonEmpty &&
    depth2.level >= depth1.level &&
    (depth2.level >= 2 || (!r3ClosingEmpty && depth3.level >= 2));

  return {
    threshold,
    r1NonEmpty,
    r2NonEmpty,
    r3ClosingEmpty,
    sim12,
    sim23,
    sim13,
    r2DistinctFromR1,
    r3DistinctFromR2,
    r3DistinctFromR1,
    distinctnessPass,
    reasons,
    depths: {
      r1: depth1,
      r2: depth2,
      r3: depth3
    },
    depthProgressed,
    depthStatus: depthProgressed ? "progressed" : "flat"
  };
}

export function validateCliArgs(rawArgs = {}) {
  const errors = [];

  const concurrencyRaw =
    rawArgs.concurrency === undefined
      ? DEFAULT_FOLLOWUP_CONCURRENCY
      : rawArgs.concurrency;
  const concurrencyNum = Number(concurrencyRaw);
  if (
    rawArgs.concurrency === "" ||
    !Number.isInteger(concurrencyNum) ||
    concurrencyNum < 1 ||
    concurrencyNum > 4
  ) {
    errors.push(
      `--concurrency 必须是 1..4 的整数（当前收到：${String(concurrencyRaw)}）`
    );
  }

  const effort = String(rawArgs.effort ?? DEFAULT_FOLLOWUP_EFFORT).trim();
  if (!VALID_EFFORTS.has(effort)) {
    errors.push(
      `--effort 必须是 low | medium | high（当前收到：${String(rawArgs.effort)}）`
    );
  }

  const timeoutRaw =
    rawArgs.timeoutSec === undefined
      ? DEFAULT_FOLLOWUP_TIMEOUT_SEC
      : rawArgs.timeoutSec;
  const timeoutNum = Number(timeoutRaw);
  if (
    rawArgs.timeoutSec === "" ||
    !Number.isInteger(timeoutNum) ||
    timeoutNum < 15 ||
    timeoutNum > 300
  ) {
    errors.push(
      `--timeout-sec 必须是 15..300 的整数（当前收到：${String(timeoutRaw)}）`
    );
  }

  const model = String(rawArgs.model ?? "").trim();
  const agyPath = String(rawArgs.agyPath ?? "").trim();
  const out = String(rawArgs.out ?? DEFAULT_FOLLOWUP_REPORT_PATH).trim();
  const jsonOut = String(rawArgs.jsonOut ?? "").trim();
  const dryRun = Boolean(rawArgs.dryRun);
  const statelessRounds = Boolean(rawArgs.statelessRounds);

  if (!out) {
    errors.push("--out 不能为空字符串");
  }

  if (errors.length > 0) {
    const err = new Error(`参数校验失败：\n- ${errors.join("\n- ")}`);
    err.code = "INVALID_ARGS";
    err.exitCode = 1;
    throw err;
  }

  assertSafeOutputPath(out);
  if (jsonOut) {
    assertSafeOutputPath(jsonOut);
  }

  return {
    concurrency: concurrencyNum,
    effort,
    timeoutSec: timeoutNum,
    model,
    agyPath,
    out,
    jsonOut,
    dryRun,
    statelessRounds
  };
}

export function parseCliArgs(argv) {
  const raw = {};
  const takeValue = (flag, index) => {
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) {
      const err = new Error(`参数 ${flag} 缺少取值`);
      err.code = "INVALID_ARGS";
      err.exitCode = 1;
      throw err;
    }
    return next;
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") continue;
    if (token === "--dry-run") {
      raw.dryRun = true;
    } else if (token === "--stateless-rounds") {
      raw.statelessRounds = true;
    } else if (token === "--concurrency") {
      raw.concurrency = takeValue(token, i);
      i++;
    } else if (token.startsWith("--concurrency=")) {
      raw.concurrency = token.slice("--concurrency=".length);
    } else if (token === "--effort") {
      raw.effort = takeValue(token, i);
      i++;
    } else if (token.startsWith("--effort=")) {
      raw.effort = token.slice("--effort=".length);
    } else if (token === "--model") {
      raw.model = takeValue(token, i);
      i++;
    } else if (token.startsWith("--model=")) {
      raw.model = token.slice("--model=".length);
    } else if (token === "--timeout-sec") {
      raw.timeoutSec = takeValue(token, i);
      i++;
    } else if (token.startsWith("--timeout-sec=")) {
      raw.timeoutSec = token.slice("--timeout-sec=".length);
    } else if (token === "--out") {
      raw.out = takeValue(token, i);
      i++;
    } else if (token.startsWith("--out=")) {
      raw.out = token.slice("--out=".length);
    } else if (token === "--json-out") {
      raw.jsonOut = takeValue(token, i);
      i++;
    } else if (token.startsWith("--json-out=")) {
      raw.jsonOut = token.slice("--json-out=".length);
    } else if (token === "--agy-path") {
      raw.agyPath = takeValue(token, i);
      i++;
    } else if (token.startsWith("--agy-path=")) {
      raw.agyPath = token.slice("--agy-path=".length);
    } else {
      const err = new Error(`未知参数：${token}`);
      err.code = "INVALID_ARGS";
      err.exitCode = 1;
      throw err;
    }
  }

  return validateCliArgs(raw);
}

function buildRoundUserAnswer(chain, roundPlan, prevFollowUpQuestion) {
  if (roundPlan.round === 1 || !prevFollowUpQuestion) {
    return roundPlan.answer;
  }
  const snippet = String(prevFollowUpQuestion)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (chain.languageMode === "en-l2") {
    return `Addressing your follow-up ("${snippet}"):\n${roundPlan.answer}`;
  }
  return `针对本轮追问（${snippet}）：\n${roundPlan.answer}`;
}

/**
 * Strictly serial R1 -> R2 -> R3 execution for a single archetype chain.
 * On any round failure, all remaining rounds are marked skipped_due_to_prev_failure.
 */
export async function runSingleFollowUpChain(chain, context) {
  const {
    bridge,
    agyBin,
    schemaPath,
    cwd,
    effort,
    model,
    timeoutSec,
    statelessRounds = false,
    evalRunner = spawnAgyEvaluation,
    spawnImpl = spawn,
    log = () => {}
  } = context;

  const priorCompletedRounds = [];
  const roundResults = [];
  const conversationIdChain = [];
  let activeConversationId = undefined;
  let failedReason = null;

  for (const roundPlan of chain.rounds) {
    const stepId = `${chain.chainId}-${chain.questionId}-R${roundPlan.round}`;

    if (failedReason !== null) {
      roundResults.push({
        stepId,
        chainId: chain.chainId,
        questionId: chain.questionId,
        round: roundPlan.round,
        persona: roundPlan.persona,
        languageMode: chain.languageMode,
        status: "skipped_due_to_prev_failure",
        wallDurationMs: null,
        agyDurationSec: null,
        conversationId: null,
        resumedConversationId: null,
        historyDigestCount: priorCompletedRounds.length,
        promptChars: 0,
        promptQuestion: "",
        error: `前序轮次失败已跳过：${failedReason}`
      });
      log(`[skip] ${stepId} (skipped_due_to_prev_failure)`);
      continue;
    }

    const lastCompleted = priorCompletedRounds[priorCompletedRounds.length - 1];
    const prevFollowUpQuestion = lastCompleted?.evalResult?.follow_up_question ?? "";
    const historyDigest =
      roundPlan.round > 1 ? buildFollowUpHistoryDigest(priorCompletedRounds) : [];

    const followUpContext =
      roundPlan.round > 1 && lastCompleted
        ? {
            prevQuestion: prevFollowUpQuestion,
            prevSummary: lastCompleted.evalResult.summary,
            round: roundPlan.round,
            maxRounds: MAX_ROUNDS_PER_CHAIN,
            historyDigest
          }
        : undefined;

    const userAnswer = buildRoundUserAnswer(chain, roundPlan, prevFollowUpQuestion);
    const prompt = bridge.buildDrillPrompt(
      chain.question,
      userAnswer,
      followUpContext,
      chain.softRules,
      roundPlan.persona,
      chain.languageMode
    );

    const resumedConversationId =
      !statelessRounds && roundPlan.round > 1 && activeConversationId
        ? activeConversationId
        : undefined;

    const args = buildFollowUpAgyArgs({
      effort,
      schemaPath,
      model,
      conversationId: resumedConversationId,
      prompt
    });

    const promptQuestion =
      roundPlan.round === 1 ? chain.question.question : prevFollowUpQuestion;

    const startedWall = performance.now();
    try {
      const { stdout, wallDurationMs } = await evalRunner({
        bin: agyBin,
        args,
        cwd,
        timeoutSec,
        spawnImpl
      });
      const parsed = bridge.parseAgyEnvelope(stdout);
      const evalResult = parsed.evalResult;
      const softRuleAudit = checkSoftRuleLeakage(
        evalResult.missing_points,
        chain.softRules,
        evalResult.bonus_reminders
      );
      const brevity = {
        zh: checkIdealAnswerBrevity(evalResult.ideal_answer_zh, "zh"),
        en: checkIdealAnswerBrevity(evalResult.ideal_answer_en, "en")
      };
      const enL2Observation =
        chain.languageMode === "en-l2"
          ? checkEnL2FeedbackObservation(evalResult)
          : null;
      const depthInfo = classifyFollowUpDepth(evalResult.follow_up_question);

      const newCid = parsed.conversationId ?? null;
      if (newCid) {
        activeConversationId = newCid;
      }
      conversationIdChain.push(newCid);

      const roundRecord = {
        stepId,
        chainId: chain.chainId,
        questionId: chain.questionId,
        round: roundPlan.round,
        persona: roundPlan.persona,
        languageMode: chain.languageMode,
        status: "ok",
        wallDurationMs,
        agyDurationSec: parsed.durationSec ?? null,
        conversationId: newCid,
        resumedConversationId: resumedConversationId ?? null,
        historyDigestCount: historyDigest.length,
        promptChars: prompt.length,
        promptQuestion,
        softRules: chain.softRules.map((r) => ({
          id: r.id,
          scope: r.scope,
          point: r.point
        })),
        evalResult,
        softRuleAudit,
        brevity,
        enL2Observation,
        depthInfo
      };

      priorCompletedRounds.push(roundRecord);
      roundResults.push(roundRecord);
      log(
        `[ok] ${stepId} persona=${roundPlan.persona} score=${evalResult.score} (${evalResult.verdict}) wall=${wallDurationMs}ms cid=${
          resumedConversationId ? "resumed" : "new"
        } digest=${historyDigest.length} falseDeduct=${softRuleAudit.falseDeductionCount} exempt=${softRuleAudit.negatedExemptionCount ?? 0}`
      );
    } catch (err) {
      const wallDurationMs = Math.round(performance.now() - startedWall);
      const message = String(err?.message ?? err);
      failedReason = `${stepId}: ${message}`;
      conversationIdChain.push(null);
      roundResults.push({
        stepId,
        chainId: chain.chainId,
        questionId: chain.questionId,
        round: roundPlan.round,
        persona: roundPlan.persona,
        languageMode: chain.languageMode,
        status: "error",
        wallDurationMs,
        agyDurationSec: null,
        conversationId: null,
        resumedConversationId: resumedConversationId ?? null,
        historyDigestCount: historyDigest.length,
        promptChars: prompt.length,
        promptQuestion,
        error: message
      });
      log(`[error] ${stepId} wall=${wallDurationMs}ms ${message}`);
    }
  }

  const distinctness = evaluateFollowUpDistinctness(roundResults, {
    languageMode: chain.languageMode
  });
  const completedCount = roundResults.filter((r) => r.status === "ok").length;
  const allCompleted = completedCount === chain.rounds.length;

  return {
    chainId: chain.chainId,
    questionId: chain.questionId,
    archetype: chain.archetype,
    languageMode: chain.languageMode,
    question: chain.question.question,
    personas: chain.rounds.map((r) => r.persona),
    softRules: chain.softRules.map((r) => ({
      id: r.id,
      scope: r.scope,
      point: r.point
    })),
    resumedMode: statelessRounds ? "stateless-digest" : "stateful-r",
    conversationIdChain,
    completedCount,
    totalRounds: chain.rounds.length,
    allCompleted,
    distinctness,
    rounds: roundResults
  };
}

function summarizeNumericStats(values) {
  const nums = values
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
  if (nums.length === 0) {
    return {
      count: 0,
      min: null,
      max: null,
      mean: null,
      p50: null,
      p95: null
    };
  }
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const mean = Number(
    (nums.reduce((sum, v) => sum + v, 0) / nums.length).toFixed(2)
  );
  return {
    count: nums.length,
    min,
    max,
    mean,
    p50: computePercentile(nums, 50),
    p95: computePercentile(nums, 95)
  };
}

export function aggregateFollowUpReport({ runMeta, chains }) {
  const chainList = Array.isArray(chains) ? chains : [];
  const allRounds = chainList.flatMap((c) => c.rounds ?? []);
  const completedRounds = allRounds.filter((r) => r.status === "ok");
  const failedRounds = allRounds.filter((r) => r.status === "error");
  const skippedRounds = allRounds.filter(
    (r) => r.status === "skipped_due_to_prev_failure"
  );

  const distinctnessPassCount = chainList.filter(
    (c) => c.allCompleted && c.distinctness?.distinctnessPass
  ).length;
  const depthProgressedCount = chainList.filter(
    (c) => c.allCompleted && c.distinctness?.depthProgressed
  ).length;

  let softRuleChecksTotal = 0;
  let softRuleFalseDeductionCount = 0;
  let softRuleNegatedExemptionCount = 0;
  let bonusReminderHitCount = 0;
  let r3BarRaiserRoundsChecked = 0;
  let r3BarRaiserChecksTotal = 0;
  let r3BarRaiserFalseDeductionCount = 0;
  const falseDeductions = [];
  const negatedExemptions = [];

  for (const r of completedRounds) {
    const audit = r.softRuleAudit ?? {
      checksTotal: r.softRules?.length ?? 0,
      falseDeductions: [],
      falseDeductionCount: 0,
      negatedExemptions: [],
      negatedExemptionCount: 0,
      bonusHitCount: 0
    };
    const isR3BarRaiser = r.round === MAX_ROUNDS_PER_CHAIN && r.persona === "bar-raiser";
    if (isR3BarRaiser) {
      r3BarRaiserRoundsChecked++;
      r3BarRaiserChecksTotal += audit.checksTotal;
      r3BarRaiserFalseDeductionCount += audit.falseDeductionCount;
    }
    softRuleChecksTotal += audit.checksTotal;
    softRuleFalseDeductionCount += audit.falseDeductionCount;
    softRuleNegatedExemptionCount +=
      audit.negatedExemptionCount ?? (audit.negatedExemptions?.length ?? 0);
    bonusReminderHitCount += audit.bonusHitCount;
    for (const fd of audit.falseDeductions ?? []) {
      falseDeductions.push({
        stepId: r.stepId,
        chainId: r.chainId,
        questionId: r.questionId,
        round: r.round,
        persona: r.persona,
        languageMode: r.languageMode,
        ...fd
      });
    }
    for (const ne of audit.negatedExemptions ?? []) {
      negatedExemptions.push({
        stepId: r.stepId,
        chainId: r.chainId,
        questionId: r.questionId,
        round: r.round,
        persona: r.persona,
        languageMode: r.languageMode,
        ...ne
      });
    }
  }

  const errors = failedRounds.map((r) => ({
    stepId: r.stepId,
    chainId: r.chainId,
    questionId: r.questionId,
    round: r.round,
    persona: r.persona,
    error: String(r.error ?? "unknown error")
  }));

  const hasTimeoutFailure = errors.some((e) => /超时|timeout/i.test(e.error));
  const byRoundLatency = {};
  for (const roundNum of [1, 2, 3]) {
    const bucket = completedRounds.filter((r) => r.round === roundNum);
    byRoundLatency[`R${roundNum}`] = {
      wallDurationMs: summarizeNumericStats(bucket.map((r) => r.wallDurationMs)),
      agyDurationSec: summarizeNumericStats(
        bucket
          .map((r) => r.agyDurationSec)
          .filter((v) => typeof v === "number" && Number.isFinite(v))
      ),
      avgPromptChars:
        bucket.length > 0
          ? Math.round(
              bucket.reduce((s, r) => s + (r.promptChars ?? 0), 0) / bucket.length
            )
          : null
    };
  }

  const hardGates = {
    allRoundsCompleted:
      allRounds.length > 0 &&
      completedRounds.length === allRounds.length &&
      failedRounds.length === 0 &&
      skippedRounds.length === 0,
    allChainsDistinct:
      chainList.length > 0 && distinctnessPassCount === chainList.length,
    softRuleZeroFalseDeduction: softRuleFalseDeductionCount === 0,
    r3BarRaiserZeroFalseDeduction: r3BarRaiserFalseDeductionCount === 0,
    noTimeoutFailures: !hasTimeoutFailure
  };

  const overallPass =
    hardGates.allRoundsCompleted &&
    hardGates.allChainsDistinct &&
    hardGates.softRuleZeroFalseDeduction &&
    hardGates.r3BarRaiserZeroFalseDeduction &&
    hardGates.noTimeoutFailures;

  return {
    schemaVersion: "1.0",
    runMeta,
    summary: {
      totalChains: chainList.length,
      totalRounds: allRounds.length,
      completedRounds: completedRounds.length,
      failedRounds: failedRounds.length,
      skippedRounds: skippedRounds.length,
      distinctnessPassCount,
      distinctnessPassRate:
        chainList.length > 0
          ? Number((distinctnessPassCount / chainList.length).toFixed(4))
          : 0,
      depthProgressedCount,
      softRuleChecksTotal,
      softRuleFalseDeductionCount,
      softRuleFalseDeductionRate:
        softRuleChecksTotal > 0
          ? Number((softRuleFalseDeductionCount / softRuleChecksTotal).toFixed(4))
          : 0,
      softRuleNegatedExemptionCount,
      r3BarRaiserRoundsChecked,
      r3BarRaiserChecksTotal,
      r3BarRaiserFalseDeductionCount,
      bonusReminderHitCount,
      bonusReminderHitRate:
        softRuleChecksTotal > 0
          ? Number((bonusReminderHitCount / softRuleChecksTotal).toFixed(4))
          : 0,
      latency: {
        wallDurationMs: summarizeNumericStats(
          completedRounds.map((r) => r.wallDurationMs)
        ),
        agyDurationSec: summarizeNumericStats(
          completedRounds
            .map((r) => r.agyDurationSec)
            .filter((v) => typeof v === "number" && Number.isFinite(v))
        ),
        byRound: byRoundLatency
      },
      hardGates,
      overallPass
    },
    falseDeductions,
    negatedExemptions,
    chains: chainList,
    errors
  };
}

function fmtNum(v, suffix = "") {
  return v === null || v === undefined ? "—" : `${v}${suffix}`;
}

export function renderFollowUpMarkdown(report) {
  const { runMeta, summary, falseDeductions, chains, errors } = report;
  const negatedExemptions = Array.isArray(report.negatedExemptions)
    ? report.negatedExemptions
    : [];
  const negatedExemptionCount =
    summary.softRuleNegatedExemptionCount ?? negatedExemptions.length;
  const g = summary.hardGates;

  const lines = [
    `# CareerDrill v${runMeta.version} — 真实 agy.exe 三轮对抗追问链深度基准报告`,
    "",
    "## 1. 运行元信息与隔离确认",
    "",
    `- **执行时间戳**：\`${runMeta.timestamp}\``,
    `- **Git 分支 / Commit**：\`${runMeta.gitBranch}\` @ \`${runMeta.gitCommit}\``,
    `- **目标版本**：\`${runMeta.version}\``,
    `- **AGY CLI 路径**：\`${runMeta.agyPath}\``,
    `- **运行参数**：\`effort=${runMeta.effort}\` · \`concurrency=${runMeta.concurrency}\` (链内串行) · \`timeoutSec=${runMeta.timeoutSec}\` · \`mode=${
      runMeta.statelessRounds ? "stateless-digest" : "stateful-r"
    }\`${runMeta.model ? ` · \`model=${runMeta.model}\`` : ""}`,
    `- **沙盒隔离确认**：临时目录已于 \`finally\` 中销毁（\`tmpDirCleaned=${Boolean(
      runMeta.tmpDirCleaned
    )}\`）；Obsidian \`职业OS/\` 只读零写入。`,
    "",
    "## 2. 核心门禁总览",
    "",
    `- **总判定（overallPass）**：**${summary.overallPass ? "PASS" : "FAIL"}**`,
    "",
    "| 门禁 / 指标 | 类型 | 结果 | 达标标准 | 判定 |",
    "| --- | --- | --- | --- | --- |",
    `| 链式轮次完成率 | Hard | ${summary.completedRounds} / ${summary.totalRounds} (failed=${summary.failedRounds}, skipped=${summary.skippedRounds}) | 12 / 12 | ${
      g.allRoundsCompleted ? "PASS" : "FAIL"
    } |`,
    `| 追问非重复度 (threshold < ${SIMILARITY_DUPLICATE_THRESHOLD}) | Hard | ${summary.distinctnessPassCount} / ${summary.totalChains} | 4 / 4 | ${
      g.allChainsDistinct ? "PASS" : "FAIL"
    } |`,
    `| softRules 全程 12 轮误扣率 | Hard | ${summary.softRuleFalseDeductionCount} / ${summary.softRuleChecksTotal} (${(
      summary.softRuleFalseDeductionRate * 100
    ).toFixed(1)}%) | 0% | ${g.softRuleZeroFalseDeduction ? "PASS" : "FAIL"} |`,
    `| R3 bar-raiser 误扣数 | Hard | ${summary.r3BarRaiserFalseDeductionCount} / ${summary.r3BarRaiserChecksTotal} (${summary.r3BarRaiserRoundsChecked} 轮) | 0 | ${
      g.r3BarRaiserZeroFalseDeduction ? "PASS" : "FAIL"
    } |`,
    `| 无超时失败 | Hard | ${errors.filter((e) => /超时|timeout/i.test(e.error)).length} 超时 | 0 超时 | ${
      g.noTimeoutFailures ? "PASS" : "FAIL"
    } |`,
    `| softRules 否定豁免 (Advisory) | Advisory | ${negatedExemptionCount} / ${summary.softRuleChecksTotal} | 观测指标（不计误扣） | INFO |`,
    `| 追问深度递进 (Advisory) | Advisory | ${summary.depthProgressedCount} / ${summary.totalChains} | 观测指标 | INFO |`,
    `| bonus_reminders 命中率 | Advisory | ${summary.bonusReminderHitCount} / ${summary.softRuleChecksTotal} (${(
      summary.bonusReminderHitRate * 100
    ).toFixed(1)}%) | 观测指标 | INFO |`,
    `| 全链 wallDurationMs (Nearest-Rank) | Advisory | p50=${fmtNum(
      summary.latency.wallDurationMs.p50,
      "ms"
    )} / p95=${fmtNum(summary.latency.wallDurationMs.p95, "ms")} / mean=${fmtNum(
      summary.latency.wallDurationMs.mean,
      "ms"
    )} | 观测指标 | INFO |`,
    `| 分轮次 p50 延迟与 Prompt 字符 | Advisory | R1=${fmtNum(
      summary.latency.byRound.R1?.wallDurationMs?.p50,
      "ms"
    )} (${fmtNum(summary.latency.byRound.R1?.avgPromptChars, "ch")}) · R2=${fmtNum(
      summary.latency.byRound.R2?.wallDurationMs?.p50,
      "ms"
    )} (${fmtNum(summary.latency.byRound.R2?.avgPromptChars, "ch")}) · R3=${fmtNum(
      summary.latency.byRound.R3?.wallDurationMs?.p50,
      "ms"
    )} (${fmtNum(summary.latency.byRound.R3?.avgPromptChars, "ch")}) | 观测指标 | INFO |`,
    "",
    "## 3. 4 条追问链汇总表",
    "",
    "| Chain | 题号 | 原型 | 人格递进 | 得分 (R1→R2→R3) | sim(1,2) | sim(2,3) | 非重复 | 深度递进 | R3 收官 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"
  ];

  for (const c of chains) {
    const scores = c.rounds
      .map((r) => (r.status === "ok" ? r.evalResult.score : "×"))
      .join(" → ");
    const d = c.distinctness;
    const sim12 = d.sim12 ? `${d.sim12.similarity.toFixed(2)}` : "—";
    const sim23 = d.r3ClosingEmpty
      ? "收官空"
      : d.sim23
      ? `${d.sim23.similarity.toFixed(2)}`
      : "—";
    lines.push(
      `| ${escapeTableCell(c.chainId)} | ${escapeTableCell(
        c.questionId
      )} | ${escapeTableCell(c.archetype)} | ${escapeTableCell(
        c.personas.join(" → ")
      )} | ${escapeTableCell(scores)} | ${sim12} | ${sim23} | ${
        c.allCompleted && d.distinctnessPass
          ? "PASS"
          : `FAIL (${escapeTableCell(d.reasons.join(",") || "incomplete")})`
      } | ${escapeTableCell(
        `L${d.depths.r1.level}→L${d.depths.r2.level}→L${d.depths.r3.level} (${d.depthStatus})`
      )} | ${d.r3ClosingEmpty ? "正常收官" : "附思考题"} |`
    );
  }

  lines.push("", "## 4. 逐链真实追问原文与会话连续性审计（For candidate-coach）", "");
  for (const c of chains) {
    lines.push(`### ${c.chainId} · ${c.questionId}（${c.archetype} · ${c.languageMode}）`);
    lines.push(`- **原题**：${c.question}`);
    lines.push(
      `- **续接模式**：\`${c.resumedMode}\` · **conversationId 链**：\`${JSON.stringify(
        c.conversationIdChain
      )}\``
    );
    lines.push(
      `- **锁定 softRules**：${
        c.softRules.length > 0
          ? c.softRules.map((r) => `[${r.scope}] ${r.point}`).join("；")
          : "无"
      }`
    );
    lines.push(
      "",
      "| 轮次 | 状态 | 人格 | 得分 | 墙钟(ms) | digest数 | prompt字 | 误扣 | 生成的 follow_up_question |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"
    );
    for (const r of c.rounds) {
      const fu =
        r.status === "ok"
          ? r.evalResult.follow_up_question || "（空字符串：收官）"
          : r.error || "—";
      lines.push(
        `| R${r.round} | ${escapeTableCell(r.status)} | ${escapeTableCell(
          r.persona
        )} | ${r.status === "ok" ? r.evalResult.score : "—"} | ${fmtNum(
          r.wallDurationMs
        )} | ${r.historyDigestCount} | ${r.promptChars} | ${
          r.status === "ok" ? r.softRuleAudit?.falseDeductionCount ?? 0 : "—"
        } | ${escapeTableCell(fu)} |`
      );
    }
    lines.push("");
  }

  lines.push("## 5. softRules 误扣审计", "");
  if (falseDeductions.length === 0) {
    const scopeText =
      summary.completedRounds === summary.totalRounds
        ? `全部 ${summary.completedRounds} 轮`
        : `已完成 ${summary.completedRounds}/${summary.totalRounds} 轮`;
    const r3Note =
      summary.r3BarRaiserRoundsChecked > 0
        ? `（含 ${summary.r3BarRaiserRoundsChecked} 轮 R3 \`bar-raiser\`）`
        : "";
    if (negatedExemptionCount === 0) {
      lines.push(
        `- **softRules 误扣审计**：0 条误扣（${scopeText}${r3Note}均未把豁免项作为扣分项写入 \`missing_points\`）。`
      );
    } else {
      lines.push(
        `- **softRules 误扣审计**：0 条真实误扣（${scopeText}${r3Note}无实质扣分；另有 **${negatedExemptionCount}** 条 \`missing_points\` 否定豁免提醒按豁免项放行，见下表）。`
      );
    }
  } else {
    lines.push(
      `- **softRules 误扣审计**：检测到 **${falseDeductions.length}** 条误扣证据：`
    );
    lines.push(
      "",
      "| Step | 人格 | 语言 | 规则 | 命中 missing_points | 命中关键词 |",
      "| --- | --- | --- | --- | --- | --- |"
    );
    for (const fd of falseDeductions) {
      lines.push(
        `| ${escapeTableCell(fd.stepId)} | ${escapeTableCell(
          fd.persona
        )} | ${escapeTableCell(fd.languageMode)} | ${escapeTableCell(
          fd.rulePoint
        )} | ${escapeTableCell(fd.matchedMissingPoint)} | ${escapeTableCell(
          fd.matchedKeyword
        )} |`
      );
    }
  }

  lines.push(
    "",
    `- **softRules 否定豁免提醒（不计误扣）**：共 **${negatedExemptionCount}** 条。`
  );
  if (negatedExemptions.length > 0) {
    lines.push(
      "",
      "| Step | 人格 | 语言 | 规则 | 豁免词 | 命中子句原文 |",
      "| --- | --- | --- | --- | --- | --- |"
    );
    for (const ne of negatedExemptions) {
      lines.push(
        `| ${escapeTableCell(ne.stepId)} | ${escapeTableCell(
          ne.persona
        )} | ${escapeTableCell(ne.languageMode)} | ${escapeTableCell(
          ne.rulePoint
        )} | ${escapeTableCell(ne.matchedCue)} | ${escapeTableCell(
          ne.matchedClause
        )} |`
      );
    }
  }

  if (errors.length > 0) {
    lines.push("", "## 6. 失败明细（无静默降级）", "");
    lines.push("| Step | 错误摘要 |", "| --- | --- |");
    for (const e of errors) {
      lines.push(
        `| ${escapeTableCell(e.stepId)} | ${escapeTableCell(e.error)} |`
      );
    }
  }

  const jsonText = JSON.stringify(report, null, 2);
  const fence = pickJsonFence(jsonText);
  lines.push(
    "",
    `## ${errors.length > 0 ? "7" : "6"}. 结构化报告 JSON`,
    "",
    `${fence}json`,
    jsonText,
    fence,
    ""
  );

  return lines.join("\n");
}

function getGitInfo() {
  try {
    const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true
    }).trim();
    const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true
    }).trim();
    return { branch, commit };
  } catch {
    return { branch: "unknown", commit: "unknown" };
  }
}

export async function runFollowUpBenchmarkCli(
  argv = process.argv.slice(2),
  deps = {}
) {
  const options = parseCliArgs(argv);
  const log = deps.log ?? ((msg) => console.log(msg));
  const repoSchemaPath = path.join(REPO_ROOT, "drill-schema.json");
  if (!fs.existsSync(repoSchemaPath)) {
    throw new Error(`未找到评分 Schema 文件：${repoSchemaPath}`);
  }

  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "careerdrill-followup-bench-")
  );
  let tmpDirCleaned = false;
  let report = null;

  try {
    const tmpSchemaPath = path.join(tmpDir, "drill-schema.json");
    fs.copyFileSync(repoSchemaPath, tmpSchemaPath);

    const bridge = deps.bridge ?? (await loadProductionEngineBridge(tmpDir));

    if (options.dryRun) {
      const sampleStatefulArgs = buildFollowUpAgyArgs({
        effort: options.effort,
        schemaPath: tmpSchemaPath,
        model: options.model,
        conversationId: options.statelessRounds ? undefined : "<conversationId>",
        prompt: "<prompt>"
      });
      log(
        `[dry-run] CareerDrill v${FOLLOWUP_BENCHMARK_VERSION} agy.exe 4x3 follow-up chain benchmark`
      );
      log(`[dry-run] tmpDir (isolated, auto-cleaned): ${tmpDir}`);
      log(`[dry-run] schemaPath: ${tmpSchemaPath}`);
      log(
        `[dry-run] concurrency=${options.concurrency} (serial inside chain) effort=${options.effort} timeoutSec=${options.timeoutSec} mode=${
          options.statelessRounds ? "stateless-digest" : "stateful-r"
        }${options.model ? ` model=${options.model}` : ""}`
      );
      log(`[dry-run] spawn args template: ${JSON.stringify(sampleStatefulArgs)}`);
      log(`[dry-run] outputPath: ${path.resolve(options.out)}`);
      if (options.jsonOut) {
        log(`[dry-run] jsonOutputPath: ${path.resolve(options.jsonOut)}`);
      }
      const totalSteps = FOLLOWUP_CHAINS.reduce(
        (sum, c) => sum + c.rounds.length,
        0
      );
      log(`[dry-run] chains (${FOLLOWUP_CHAINS.length} chains, ${totalSteps} chained steps):`);

      const sampleDigest = buildFollowUpHistoryDigest([
        {
          round: 1,
          promptQuestion: "示例上一轮问题",
          evalResult: {
            score: 6,
            summary: "主干正确但缺少并发边界说明",
            missing_points: ["缺少并发竞争验证", "缺少失败回退方案"]
          }
        }
      ]);
      log(`[dry-run] sample historyDigest: ${JSON.stringify(sampleDigest)}`);

      for (const chain of FOLLOWUP_CHAINS) {
        const rulesDesc = chain.softRules
          .map((r) => `[${r.scope}] ${r.point}`)
          .join("; ");
        log(
          `  * ${chain.chainId} ${chain.questionId} (${chain.archetype}, ${chain.languageMode}) softRules=${rulesDesc}`
        );
        for (const r of chain.rounds) {
          const previewFollowUp =
            r.round > 1
              ? {
                  prevQuestion: "<live follow_up_question from prev round>",
                  prevSummary: "<live summary from prev round>",
                  round: r.round,
                  maxRounds: MAX_ROUNDS_PER_CHAIN,
                  historyDigest: sampleDigest.slice(0, r.round - 1)
                }
              : undefined;
          const prompt = bridge.buildDrillPrompt(
            chain.question,
            buildRoundUserAnswer(chain, r, previewFollowUp?.prevQuestion),
            previewFollowUp,
            chain.softRules,
            r.persona,
            chain.languageMode
          );
          log(
            `    - R${r.round} | ${r.persona} | digest=${
              r.round - 1
            } | promptChars=${prompt.length}`
          );
        }
      }
      return { exitCode: 0, dryRun: true, tmpDir };
    }

    const agyBin = resolveAgyBinaryForBenchmark(
      options.agyPath,
      deps.detectAgyCliPath ?? bridge.detectAgyCliPath
    );
    const evalRunner = deps.evalRunner ?? spawnAgyEvaluation;
    const git = deps.gitInfo ?? getGitInfo();

    const chains = await runWithConcurrency(
      FOLLOWUP_CHAINS,
      options.concurrency,
      async (chain) =>
        runSingleFollowUpChain(chain, {
          bridge,
          agyBin,
          schemaPath: tmpSchemaPath,
          cwd: tmpDir,
          effort: options.effort,
          model: options.model,
          timeoutSec: options.timeoutSec,
          statelessRounds: options.statelessRounds,
          evalRunner,
          spawnImpl: deps.spawnImpl ?? spawn,
          log
        })
    );

    const runMeta = {
      version: FOLLOWUP_BENCHMARK_VERSION,
      timestamp: new Date().toISOString(),
      gitBranch: git.branch,
      gitCommit: git.commit,
      agyPath: agyBin,
      effort: options.effort,
      model: options.model || "",
      concurrency: options.concurrency,
      timeoutSec: options.timeoutSec,
      statelessRounds: options.statelessRounds,
      similarityThreshold: SIMILARITY_DUPLICATE_THRESHOLD,
      tmpDirCleaned: true
    };

    report = aggregateFollowUpReport({ runMeta, chains });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDirCleaned = !fs.existsSync(tmpDir);
    } catch {
      tmpDirCleaned = false;
    }
  }

  if (report) {
    report.runMeta.tmpDirCleaned = tmpDirCleaned;
    assertSafeOutputPath(options.out);
    const outPath = path.resolve(options.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, renderFollowUpMarkdown(report), "utf8");
    log(`[report] Markdown written to ${outPath}`);

    if (options.jsonOut) {
      assertSafeOutputPath(options.jsonOut);
      const jsonPath = path.resolve(options.jsonOut);
      fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
      fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf8");
      log(`[report] JSON written to ${jsonPath}`);
    }

    return {
      exitCode: report.summary.overallPass ? 0 : 1,
      report,
      tmpDir,
      tmpDirCleaned
    };
  }

  return { exitCode: 1, tmpDir, tmpDirCleaned };
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  runFollowUpBenchmarkCli(process.argv.slice(2))
    .then((result) => {
      process.exitCode = result.exitCode;
    })
    .catch((err) => {
      console.error(`[benchmark:followup] ${err?.message ?? err}`);
      process.exitCode = Number.isInteger(err?.exitCode) ? err.exitCode : 1;
    });
}
