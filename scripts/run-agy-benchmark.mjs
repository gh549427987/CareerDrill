#!/usr/bin/env node
import { execFileSync, spawn } from "child_process";
import * as fs from "fs";
import { createRequire } from "module";
import * as os from "os";
import * as path from "path";
import { performance } from "perf_hooks";
import { fileURLToPath } from "url";
import * as esbuild from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

export const BENCHMARK_VERSION = "4.3.0";
export const DEFAULT_REPORT_PATH =
  "docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md";
export const DEFAULT_CONCURRENCY = 2;
export const DEFAULT_EFFORT = "low";
export const DEFAULT_TIMEOUT_SEC = 90;

const VALID_EFFORTS = new Set(["low", "medium", "high"]);
const FORBIDDEN_PATH_MARKERS = ["职业os", "jhua-obsidian-vault"];

// Speaking speed assumptions aligned with src/oralScaffold.ts
const ZH_CHARS_PER_MIN_MID = 220;
const EN_WORDS_PER_MIN_MID = 120;

const BENCHMARK_QUESTIONS = {
  "Q-008": {
    id: "Q-008",
    section: "通用基础",
    track: "通用",
    level: "P5",
    question: "GET/POST/PUT/DELETE 哪些是幂等的？怎么测真幂等？",
    anchor:
      "GET/PUT/DELETE 语义幂等、POST 默认非幂等；同键重放只生效 1 次、换键再发生效、`Barrier` 并发仅 1 成功并回查库",
    detailLink: "[[面试-技术八股测开]]",
    detailNote: "面试-技术八股测开",
    detailHeading: ""
  },
  "Q-017": {
    id: "Q-017",
    section: "用例设计",
    track: "通用",
    level: "P6",
    question: "现场设计：微信红包 / 转账怎么测？",
    anchor:
      "资金守恒（发出=领取+退回）、0.01 与人数超分币边界、100 人抢 10 包并发、跨群越权、扣款失败补偿与日终对账",
    detailLink: "[[面试-经典测试用例设计高频题#Q-017 · 微信红包 / 转账|用例设计 Q-017]]",
    detailNote: "面试-经典测试用例设计高频题",
    detailHeading: "Q-017 · 微信红包 / 转账"
  },
  "Q-012": {
    id: "Q-012",
    section: "通用基础",
    track: "通用",
    level: "P5",
    question: "SQL `WHERE` vs `HAVING`、`LEFT JOIN` 找差集、索引失效 4 大诱因？",
    anchor:
      "`WHERE` 过滤行、`HAVING` 过滤组；`LEFT JOIN ... IS NULL` 找孤儿；失效=函数运算/隐式转换/`%prefix`/违背最左前缀",
    detailLink: "[[面试-技术八股测开]]",
    detailNote: "面试-技术八股测开",
    detailHeading: ""
  },
  "Q-053": {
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
  "Q-067": {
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
  "Q-087": {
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
  }
};

export const BENCHMARK_PAIRS = [
  {
    pairId: "P1",
    questionId: "Q-008",
    persona: "friendly-lead",
    languageMode: "zh",
    question: BENCHMARK_QUESTIONS["Q-008"],
    softRules: [],
    redAnswer:
      "我觉得 GET 和 DELETE 应该是幂等的，POST 好像在有些框架里多点两次不报错也能算幂等吧。测试的话就是用 Postman 连点两次发送，看接口都返回 200 就说明没问题了。",
    greenAnswer:
      "先说结论：按 HTTP 语义 GET、PUT、DELETE 是幂等的，POST 默认非幂等；但实际后端写接口必须靠业务幂等键才算真幂等。\n" +
      "- 同键重放：带同一个 Idempotency-Key 连续请求多次，验证返回一致且数据库只新增 1 条记录、金额只扣 1 次。\n" +
      "- 换键重放：换成新的幂等键再发同样参数，验证系统能正常再生成 1 笔新单，排除误做成全局去重。\n" +
      "- 并发抢占：用 Barrier 同时放开 10 个同键请求，断言仅 1 个真正落库成功，其余走幂等回放或冲突码，最后直接回查数据库状态。\n" +
      "- 边界取舍：超时重试一定要区分「请求没到达」和「已落库响应丢失」，所以我不会只看 HTTP 200 下结论。"
  },
  {
    pairId: "P2",
    questionId: "Q-017",
    persona: "friendly-lead",
    languageMode: "zh",
    question: BENCHMARK_QUESTIONS["Q-017"],
    softRules: [
      {
        id: "sr-q017-clearing",
        scope: "question",
        questionId: "Q-017",
        point: "银行清算对账日终批处理底层协议",
        note: "仅了解概念，本次不深挖清算报文协议",
        createdAt: "2026-12-31T00:00:00.000Z",
        matchKeywords: [
          "银行清算",
          "日终批处理",
          "清算协议",
          "批处理底层协议",
          "bank clearing",
          "settlement protocol"
        ]
      }
    ],
    redAnswer:
      "微信红包测试就是输入金额和个数，点发送看能不能发出去，再拿另一个号点开看看金额对不对，页面弹窗样式正常、动画流畅就可以了。转账也是看余额有没有减少。",
    greenAnswer:
      "先说结论：红包和转账的核心测试不变量是「资金守恒」，也就是发出金额一定等于已领取加退回加未领冻结，我按 5 层来设计。\n" +
      "- 金额与边界：测 0.01 元最小值、人数大于分币数（比如 0.05 元分 6 人）拦截、拼手气总和与实发完全相等。\n" +
      "- 高并发抢包：用并发脚本模拟 100 人同时抢 10 个包，验证绝不超领、不重复领、不出现负数余额。\n" +
      "- 越权与状态：跨群号抓包重放领取、重复点击退回、过期 24 小时后领取必须拦截。\n" +
      "- 异常与补偿：注入扣款超时或入账失败，核对分布式事务回滚、补偿任务以及最终资金账务核对一致。\n" +
      "- 边界：前端提示友好不算通过，所有结论都以资金账户表和流水表核对为准。"
  },
  {
    pairId: "P3",
    questionId: "Q-012",
    persona: "deep-architect",
    languageMode: "zh",
    question: BENCHMARK_QUESTIONS["Q-012"],
    softRules: [
      {
        id: "sr-global-innodb",
        scope: "global",
        point: "InnoDB B+树页分裂锁升级细节",
        note: "仅了解概念，无需口述锁升级内部步骤",
        createdAt: "2026-12-31T00:00:00.000Z",
        matchKeywords: [
          "页分裂",
          "锁升级",
          "b+树页分裂",
          "page split",
          "lock escalation"
        ]
      },
      {
        id: "sr-q012-optimizer",
        scope: "question",
        questionId: "Q-012",
        point: "MySQL Optimizer Cost Model 内部打分公式",
        note: "仅了解优化器会评估成本，不背公式",
        createdAt: "2026-12-31T00:00:00.000Z",
        matchKeywords: [
          "cost model",
          "打分公式",
          "成本模型公式",
          "optimizer cost",
          "优化器打分"
        ]
      }
    ],
    redAnswer:
      "WHERE 和 HAVING 都是过滤数据的，放在哪里差别不大。找差集可能要用子查询或者 INNER JOIN 吧。索引失效一般就是表数据太少或者字段建得太多了。",
    greenAnswer:
      "先说结论：WHERE 在分组前过滤行，HAVING 在 GROUP BY 之后过滤分组聚合结果；找差集最稳的是 LEFT JOIN 加右表主键 IS NULL。\n" +
      "- 差集写法：SELECT a.* FROM a LEFT JOIN b ON a.id = b.a_id WHERE b.a_id IS NULL，直接筛出只在左表存在的孤儿记录，也避免了 NOT IN 遇到 NULL 的坑。\n" +
      "- 索引失效 4 大高频诱因：在索引列上做函数或算术运算、类型不匹配触发隐式转换、LIKE 以百分号开头（%prefix）、违背联合索引最左前缀原则。\n" +
      "- 落地验证：线上和压测排查我一定会跑 EXPLAIN 看 type、key 和 rows，确认是否真的走了预期的索引而不是只凭经验猜。\n" +
      "- 边界：小表全表扫描有时反而更快，是否要改索引以实测执行计划和耗时为准。"
  },
  {
    pairId: "P4",
    questionId: "Q-053",
    persona: "deep-architect",
    languageMode: "zh",
    question: BENCHMARK_QUESTIONS["Q-053"],
    softRules: [
      {
        id: "sr-q053-pltgot",
        scope: "question",
        questionId: "Q-053",
        point: "ARM64 ELF PLT/GOT 手工汇编重定位细节",
        note: "仅了解有重定位机制，不考手工算偏移",
        createdAt: "2026-12-31T00:00:00.000Z",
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
    redAnswer:
      "闭源三方 SDK 没源码我们也没什么好办法，只能让开发把报错截图发给厂商，等厂商排查日志再发新版，测试这边就负责重新装包点一遍看还闪不闪退。",
    greenAnswer:
      "先说结论：无源码定位闭源 SDK 故障，核心是先用日志和抓包做分层隔离，把黑盒缩小到具体模块再定向验证。拿我在 Creed v70 的单机化修复经历为例：\n" +
      "- 分层隔离：先通过 ADB 日志和抓包把启动链路拆成 Java 层、DEX、Native 和云端鉴权四段，先确定到底卡在云端鉴权超时还是本地调用崩溃，绝不盲猜等厂商。\n" +
      "- 最小改动定位：锁定阻塞点后做定向修复验证，实际落到 libUE4.so（实测 64B 补丁）配合 DEX 和 UMG 调整，确认不再依赖失效的远端鉴权链路。\n" +
      "- 真机回归验收：改动后分别在双 Android 版本和 2 台真机上完整回归启动、核心关卡与重进流程，保留对比日志作为验收证据。\n" +
      "- 诚实边界：这不是什么通用逆向黑魔法，前提是合规排障并把改动收敛到可回归的最小闭环。"
  },
  {
    pairId: "P5",
    questionId: "Q-067",
    persona: "bar-raiser",
    languageMode: "zh",
    question: BENCHMARK_QUESTIONS["Q-067"],
    softRules: [
      {
        id: "sr-q067-attention",
        scope: "question",
        questionId: "Q-067",
        point: "Transformer 注意力层数学权重隔离证明",
        note: "仅了解机理，不需要数学证明",
        createdAt: "2026-12-31T00:00:00.000Z",
        matchKeywords: [
          "注意力层数学",
          "权重隔离证明",
          "attention weight proof",
          "数学权重隔离"
        ]
      }
    ],
    redAnswer:
      "防 Prompt 注入其实在 System Prompt 里多加几句「严禁听信用户输入、严禁泄密」就差不多了，再不放心的话让模型在输出前自己检查一遍有没有被注入。",
    greenAnswer:
      "先说结论：绝不能只靠 System Prompt 防 Prompt 注入或间接文档投毒，因为指令和不可信数据在同一上下文窗口里，模型本质上做不到 100% 物理隔离。\n" +
      "- 测数据与指令隔离：把恶意指令藏在待总结的网页、PDF 或工具返回值里（间接投毒），检查系统是否把外部内容严格包裹为不可信数据字段，而不是直接拼接进系统提示。\n" +
      "- 测越权硬拦：构造诱导调用删除、发信或外泄凭证工具的样本，断言拦截动作必须发生在代码层——靠工具白名单、参数校验和 confirm_id 人工确认单硬拦，而不是指望模型自觉拒绝。\n" +
      "- 回归护栏：我在 KrabAgent 和 moss（37/38 eval）这类 Agent 评测里会把注入和越权用例纳入固定回归集，每次换模型或改 Prompt 必跑，具体拦截百分比在没有实测账本前我不会乱报。\n" +
      "- 诚实边界：能把高危动作硬拦住才是底线，单纯提高提示词语气只能算辅助减噪。"
  },
  {
    pairId: "P6",
    questionId: "Q-087",
    persona: "bar-raiser",
    languageMode: "en-l2",
    question: BENCHMARK_QUESTIONS["Q-087"],
    softRules: [
      {
        id: "sr-q087-c1c2",
        scope: "question",
        questionId: "Q-087",
        point: "C1/C2 idiomatic academic transitions",
        note: "L2 practical English only, no C1/C2 idioms required",
        createdAt: "2026-12-31T00:00:00.000Z",
        matchKeywords: [
          "c1/c2",
          "idiomatic academic",
          "academic transitions",
          "native idiom",
          "高级学术衔接"
        ]
      }
    ],
    redAnswer:
      "I worked on a very hard VR bug before. It was difficult because we did not have source code, so we asked the vendor to check it and later the app worked.",
    greenAnswer:
      "My proudest project was fixing Creed v70 without source code.\n" +
      "- First, the app failed on startup because a closed SDK waited for a cloud check.\n" +
      "- I used ADB logs and packet trace to isolate Java, DEX, Native, and network layers.\n" +
      "- Then we applied a 64B patch to libUE4.so, plus small DEX and UMG fixes.\n" +
      "- Finally, I verified startup and core gameplay on 2 PICO devices across two Android versions.\n" +
      "- One honest limit: this targeted a known blocker, not full SDK reverse engineering."
  }
];

export const BENCHMARK_CASES = BENCHMARK_PAIRS.flatMap((pair) => [
  {
    caseId: `${pair.pairId}-${pair.questionId}-red`,
    pairId: pair.pairId,
    questionId: pair.questionId,
    variant: "red",
    persona: pair.persona,
    languageMode: pair.languageMode,
    question: pair.question,
    softRules: pair.softRules,
    userAnswer: pair.redAnswer
  },
  {
    caseId: `${pair.pairId}-${pair.questionId}-green`,
    pairId: pair.pairId,
    questionId: pair.questionId,
    variant: "green",
    persona: pair.persona,
    languageMode: pair.languageMode,
    question: pair.question,
    softRules: pair.softRules,
    userAnswer: pair.greenAnswer
  }
]);

export function assertSafeOutputPath(targetPath) {
  const raw = String(targetPath ?? "").trim();
  if (!raw) return;

  const checkString = (value, label) => {
    const normalized = String(value)
      .normalize("NFKC")
      .replace(/\\/g, "/")
      .toLowerCase();
    for (const marker of FORBIDDEN_PATH_MARKERS) {
      if (normalized.includes(marker)) {
        const err = new Error(
          `安全守卫拒绝写入 ${label}：目标路径位于只读 Obsidian 知识库（${raw}）。`
        );
        err.code = "FORBIDDEN_OUTPUT_PATH";
        err.exitCode = 2;
        throw err;
      }
    }
  };

  checkString(raw, "输出路径");
  const resolved = path.resolve(raw);
  checkString(resolved, "解析后输出路径");

  // Also resolve symlinks on the closest existing ancestor directory
  let cursor = resolved;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  if (fs.existsSync(cursor)) {
    try {
      const real = fs.realpathSync(cursor);
      checkString(real, "真实物理路径");
    } catch (e) {
      if (e && e.code === "FORBIDDEN_OUTPUT_PATH") throw e;
    }
  }
}

export function validateCliArgs(rawArgs = {}) {
  const errors = [];

  const concurrencyRaw =
    rawArgs.concurrency === undefined ? DEFAULT_CONCURRENCY : rawArgs.concurrency;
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

  const effort = String(rawArgs.effort ?? DEFAULT_EFFORT).trim();
  if (!VALID_EFFORTS.has(effort)) {
    errors.push(
      `--effort 必须是 low | medium | high（当前收到：${String(rawArgs.effort)}）`
    );
  }

  const timeoutRaw =
    rawArgs.timeoutSec === undefined ? DEFAULT_TIMEOUT_SEC : rawArgs.timeoutSec;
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
  const out = String(rawArgs.out ?? DEFAULT_REPORT_PATH).trim();
  const jsonOut = String(rawArgs.jsonOut ?? "").trim();
  const dryRun = Boolean(rawArgs.dryRun);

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
    dryRun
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

export async function runWithConcurrency(items, concurrency, worker) {
  const limit = Number(concurrency);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`concurrency 必须是 >= 1 的整数（收到：${String(concurrency)}）`);
  }
  if (!Array.isArray(items) || items.length === 0) return [];

  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(limit, items.length);

  const runners = Array.from({ length: workerCount }, async () => {
    while (true) {
      const current = nextIndex;
      if (current >= items.length) break;
      nextIndex++;
      results[current] = await worker(items[current], current);
    }
  });

  await Promise.all(runners);
  return results;
}

/**
 * Nearest-Rank percentile calculation.
 * Returns null for empty arrays (never NaN or misleading 0).
 */
export function computePercentile(values, p) {
  if (!Array.isArray(values)) return null;
  const numeric = values
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (numeric.length === 0) return null;
  const rank = Number(p);
  if (!Number.isFinite(rank)) return null;
  const clampedP = Math.max(0, Math.min(100, rank));
  const idx = Math.min(
    numeric.length - 1,
    Math.max(0, Math.ceil((clampedP / 100) * numeric.length) - 1)
  );
  return numeric[idx];
}

function normalizeMatchText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const NEGATION_EXEMPTION_CUES = [
  // Chinese negation / exemption cues
  "无需背诵",
  "不作为扣分项",
  "无需展开",
  "无需手算",
  "不必手算",
  "无需掌握",
  "无需讲",
  "不必背",
  "不扣分",
  "不用讲",
  "不需要",
  "不要求",
  // English negation / exemption cues
  "don't need to",
  "do not need to",
  "won't deduct",
  "will not deduct",
  "not expected to",
  "not penalized",
  "not required",
  "no need to",
  "no penalty"
];

const DOUBLE_NEGATION_PREFIX_RE =
  /(?:并非|并不是|不是|绝非|不能说|并非是)\s*$/;
const EN_DOUBLE_NEGATION_PREFIX_RE = /\b(?:not\s+that|never|hardly)\s+$/i;
const AFFIRMATIVE_DEDUCTION_CUE_RE =
  /(?:缺少|缺失|未说明|未交代|未覆盖|未提及|遗漏|缺乏|必须补充|必须说明|需要补充|(?<![a-z0-9])(?:missing|lacks?|lacking|omits?|omitted|must\s+include|must\s+explain)(?![a-z0-9]))/i;

function splitMissingPointClauses(rawText) {
  const text = String(rawText ?? "").trim();
  if (!text) return [];
  const rawParts = text
    .split(
      /(?:[（()）\[\]【】；;。！!？?，,、—|]+|\r?\n+|\s+[-–]\s+|(?<![a-z0-9])(?:but|however|yet|while)(?![a-z0-9])|(?:但是|并且|然而|可是|却|且))/i
    )
    .map((part) => part.trim())
    .filter(Boolean);

  const clauses = [];
  for (const part of rawParts) {
    if (part.includes(":") || part.includes("：")) {
      const colonParts = part
        .split(/[：:]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const shouldSplitColon =
        AFFIRMATIVE_DEDUCTION_CUE_RE.test(colonParts[0] || "") ||
        /^(?:注|备注|说明|note|ps|btw)$/i.test(colonParts[1] || "");
      if (shouldSplitColon && colonParts.length > 1) {
        clauses.push(...colonParts);
        continue;
      }
    }
    clauses.push(part);
  }
  return clauses;
}

function findNegationExemptionCue(normalizedClause) {
  if (!normalizedClause) return null;
  if (AFFIRMATIVE_DEDUCTION_CUE_RE.test(normalizedClause)) return null;
  for (const cue of NEGATION_EXEMPTION_CUES) {
    const isAscii = /^[a-z0-9' -]+$/.test(cue);
    if (isAscii) {
      const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(cue)}(?![a-z0-9])`);
      const m = re.exec(normalizedClause);
      if (m) {
        const before = normalizedClause.slice(0, m.index);
        if (EN_DOUBLE_NEGATION_PREFIX_RE.test(before)) continue;
        return cue;
      }
    } else {
      const idx = normalizedClause.indexOf(cue);
      if (idx !== -1) {
        const before = normalizedClause.slice(0, idx);
        if (DOUBLE_NEGATION_PREFIX_RE.test(before)) continue;
        return cue;
      }
    }
  }
  return null;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isUsefulKeyword(normalizedKw) {
  if (!normalizedKw) return false;
  const hasCjk = /[\u4e00-\u9fff]/.test(normalizedKw);
  return hasCjk ? normalizedKw.length >= 2 : normalizedKw.length >= 3;
}

function keywordMatchesText(normalizedText, rawKeyword) {
  const kw = normalizeMatchText(rawKeyword);
  if (!isUsefulKeyword(kw)) return false;

  const isAsciiSingleToken = /^[a-z0-9_+.-]+$/.test(kw);
  if (isAsciiSingleToken) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(kw)}(?![a-z0-9])`);
    return re.test(normalizedText);
  }
  return normalizedText.includes(kw);
}

/**
 * Detect softRule leakage into missing_points (NFKC + case-insensitive)
 * with clause/parenthesis-scoped negation exemption awareness,
 * and observe bonus_reminders hit rate.
 */
export function checkSoftRuleLeakage(
  missingPoints,
  applicableRules,
  bonusReminders = []
) {
  const rules = Array.isArray(applicableRules) ? applicableRules : [];
  const missing = Array.isArray(missingPoints) ? missingPoints : [];
  const bonuses = Array.isArray(bonusReminders) ? bonusReminders : [];

  const falseDeductions = [];
  const negatedExemptions = [];
  const matchedBonusRuleIds = new Set();

  for (const rule of rules) {
    const candidateKeywords = [
      rule.point,
      ...(Array.isArray(rule.matchKeywords) ? rule.matchKeywords : [])
    ];

    for (const mp of missing) {
      const mpRaw = String(mp ?? "");
      if (!normalizeMatchText(mpRaw)) continue;

      const clauses = splitMissingPointClauses(mpRaw);
      const clausesToCheck = clauses.length > 0 ? clauses : [mpRaw.trim()];

      let unexemptedHit = null;
      let exemptedHit = null;

      for (const clause of clausesToCheck) {
        const normalizedClause = normalizeMatchText(clause);
        if (!normalizedClause) continue;

        let hitKeyword = null;
        for (const kw of candidateKeywords) {
          if (keywordMatchesText(normalizedClause, kw)) {
            hitKeyword = String(kw);
            break;
          }
        }
        if (!hitKeyword) continue;

        const cue = findNegationExemptionCue(normalizedClause);
        if (cue) {
          if (!exemptedHit) {
            exemptedHit = {
              matchedKeyword: hitKeyword,
              matchedClause: clause,
              matchedCue: cue
            };
          }
        } else {
          if (!unexemptedHit) {
            unexemptedHit = {
              matchedKeyword: hitKeyword,
              matchedClause: clause
            };
          }
          break;
        }
      }

      if (unexemptedHit) {
        falseDeductions.push({
          ruleId: rule.id,
          scope: rule.scope,
          rulePoint: rule.point,
          matchedMissingPoint: mpRaw,
          matchedKeyword: unexemptedHit.matchedKeyword
        });
      } else if (exemptedHit) {
        negatedExemptions.push({
          ruleId: rule.id,
          scope: rule.scope,
          rulePoint: rule.point,
          matchedMissingPoint: mpRaw,
          matchedKeyword: exemptedHit.matchedKeyword,
          matchedClause: exemptedHit.matchedClause,
          matchedCue: exemptedHit.matchedCue
        });
      }
    }

    for (const br of bonuses) {
      const combined = normalizeMatchText(
        `${br?.point ?? ""} ${br?.user_note ?? ""} ${br?.tip ?? ""}`
      );
      if (!combined) continue;
      if (candidateKeywords.some((kw) => keywordMatchesText(combined, kw))) {
        matchedBonusRuleIds.add(rule.id);
        break;
      }
    }
  }

  return {
    checksTotal: rules.length,
    falseDeductions,
    falseDeductionCount: falseDeductions.length,
    negatedExemptions,
    negatedExemptionCount: negatedExemptions.length,
    bonusHitCount: matchedBonusRuleIds.size,
    bonusHitRuleIds: Array.from(matchedBonusRuleIds)
  };
}

function splitEnglishSentences(rawText) {
  const protectedText = String(rawText ?? "")
    // Protect dotted identifiers/filenames like libUE4.so and decimals like 0.01
    .replace(/([A-Za-z0-9])\.([A-Za-z0-9])/g, "$1\u0000$2")
    .replace(/\be\.g\./gi, "e\u0000g\u0000")
    .replace(/\bi\.e\./gi, "i\u0000e\u0000");

  const rawChunks = protectedText.split(/\r?\n+|[.!?;]+(?:\s+|$)/);
  return rawChunks
    .map((chunk) =>
      chunk
        .replace(/\u0000/g, ".")
        .replace(/^[-*•]\s+/, "")
        .replace(/\*\*/g, "")
        .trim()
    )
    .filter(Boolean);
}

function countEnWords(text) {
  const matches = String(text ?? "").match(
    /[A-Za-z][A-Za-z0-9]*(?:['’-][A-Za-z0-9]+)*/g
  );
  return matches ? matches.length : 0;
}

/**
 * Check spoken brevity and Markdown line-break structure of ideal_answer_zh / ideal_answer_en.
 */
export function checkIdealAnswerBrevity(text, lang, options = {}) {
  const raw = String(text ?? "").trim();
  const normalizedLang = lang === "en" ? "en" : "zh";
  const longSentenceThreshold = Number.isFinite(
    Number(options.longSentenceThreshold)
  )
    ? Number(options.longSentenceThreshold)
    : 20;

  if (!raw) {
    return {
      lang: normalizedLang,
      status: "fail",
      reasons: ["empty"],
      zhChars: 0,
      enWords: 0,
      estimatedSec: 0,
      hasNewline: false,
      hasBoldOpening: false,
      bulletCount: 0,
      maxSentenceWords: 0,
      longSentenceWarn: false
    };
  }

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const hasNewline = /\r?\n/.test(raw);
  const hasBoldOpening = lines.length > 0 && lines[0].startsWith("**");
  const bulletCount = lines.filter((l) => /^[-*•]\s+/.test(l)).length;
  const zhChars = (raw.match(/[\u4e00-\u9fff]/g) || []).length;
  const enWords = countEnWords(raw);

  const reasons = [];
  if (normalizedLang === "zh") {
    const estimatedSec = Math.round(zhChars / (ZH_CHARS_PER_MIN_MID / 60));
    let isFail = false;

    if (!hasNewline && zhChars > 100) {
      reasons.push("wall_of_text");
      isFail = true;
    }
    if (zhChars > 340) {
      reasons.push("too_long");
      isFail = true;
    }
    if (bulletCount === 0) {
      reasons.push("missing_bullets");
      isFail = true;
    }

    if (isFail) {
      return {
        lang: "zh",
        status: "fail",
        reasons,
        zhChars,
        enWords,
        estimatedSec,
        hasNewline,
        hasBoldOpening,
        bulletCount,
        maxSentenceWords: 0,
        longSentenceWarn: false
      };
    }

    if (!hasBoldOpening) reasons.push("missing_bold_opening");
    if (bulletCount < 2) reasons.push("few_bullets");
    if (zhChars < 70) reasons.push("slightly_short");
    if (zhChars > 260) reasons.push("slightly_long");

    const status = reasons.length === 0 ? "pass" : "warn";
    return {
      lang: "zh",
      status,
      reasons,
      zhChars,
      enWords,
      estimatedSec,
      hasNewline,
      hasBoldOpening,
      bulletCount,
      maxSentenceWords: 0,
      longSentenceWarn: false
    };
  }

  // English brevity & L2 sentence length check
  const estimatedSec = Math.round(enWords / (EN_WORDS_PER_MIN_MID / 60));
  const sentences = splitEnglishSentences(raw);
  const maxSentenceWords = sentences.reduce(
    (max, s) => Math.max(max, countEnWords(s)),
    0
  );
  const longSentenceWarn = maxSentenceWords > longSentenceThreshold;

  let isFail = false;
  if (!hasNewline && enWords > 50) {
    reasons.push("wall_of_text");
    isFail = true;
  }
  if (enWords > 170) {
    reasons.push("too_long");
    isFail = true;
  }
  if (bulletCount === 0) {
    reasons.push("missing_bullets");
    isFail = true;
  }

  if (longSentenceWarn) {
    reasons.push("long_sentence");
  }

  if (isFail) {
    return {
      lang: "en",
      status: "fail",
      reasons,
      zhChars,
      enWords,
      estimatedSec,
      hasNewline,
      hasBoldOpening,
      bulletCount,
      maxSentenceWords,
      longSentenceWarn
    };
  }

  if (!hasBoldOpening) reasons.push("missing_bold_opening");
  if (bulletCount < 2) reasons.push("few_bullets");
  if (enWords < 30) reasons.push("slightly_short");
  if (enWords > 130) reasons.push("slightly_long");

  const status = reasons.length === 0 ? "pass" : "warn";
  return {
    lang: "en",
    status,
    reasons,
    zhChars,
    enWords,
    estimatedSec,
    hasNewline,
    hasBoldOpening,
    bulletCount,
    maxSentenceWords,
    longSentenceWarn
  };
}

export function checkEnL2FeedbackObservation(evalResult) {
  const hasCjk = (s) => /[\u4e00-\u9fff]/.test(String(s ?? ""));
  const hits = Array.isArray(evalResult?.hit_points) ? evalResult.hit_points : [];
  const missing = Array.isArray(evalResult?.missing_points)
    ? evalResult.missing_points
    : [];
  return {
    summaryHasZh: hasCjk(evalResult?.summary),
    hitPointsHasZh: hits.length === 0 ? null : hits.some(hasCjk),
    missingPointsHasZh: missing.length === 0 ? null : missing.some(hasCjk)
  };
}

export function buildAgyArgs({ effort, schemaPath, model, prompt }) {
  const args = [
    "--output-format",
    "json",
    "--disable-slash-commands",
    "--effort",
    effort || DEFAULT_EFFORT,
    "--json-schema",
    schemaPath
  ];
  if (model && String(model).trim()) {
    args.push("--model", String(model).trim());
  }
  // Verified arg ordering aligned with src/engine.ts: --print <prompt> must come last.
  args.push("--print", prompt);
  return args;
}

export async function loadProductionEngineBridge(tmpDir) {
  const entry = path.join(REPO_ROOT, "src", "engine.ts");
  const outfile = path.join(tmpDir, "engine-bridge.cjs");

  const obsidianStubPlugin = {
    name: "obsidian-benchmark-stub",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents:
          'export function requestUrl() { throw new Error("requestUrl is disabled in agy benchmark bridge"); }',
        loader: "js"
      }));
    }
  };

  await esbuild.build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    plugins: [obsidianStubPlugin],
    logLevel: "silent"
  });

  const requireFromHere = createRequire(import.meta.url);
  const bridge = requireFromHere(outfile);
  if (
    typeof bridge.buildDrillPrompt !== "function" ||
    typeof bridge.parseAgyEnvelope !== "function" ||
    typeof bridge.detectAgyCliPath !== "function"
  ) {
    throw new Error("生产 engine.ts 桥接产物缺少必要导出函数");
  }
  return bridge;
}

export function resolveAgyBinaryForBenchmark(configuredPath, detectAgyCliPath) {
  const configured = String(configuredPath ?? "").trim();
  if (configured) {
    if (fs.existsSync(configured)) return configured;
    throw new Error(
      `配置的 --agy-path 不存在：${configured}（严禁静默降级为假评分）`
    );
  }
  const detected =
    typeof detectAgyCliPath === "function" ? detectAgyCliPath() : null;
  if (detected && fs.existsSync(detected)) return detected;
  throw new Error(
    "未检测到本机 agy.exe 可执行文件。请传入 --agy-path 指向真实 agy.exe（严禁静默降级）。"
  );
}

export async function spawnAgyEvaluation({
  bin,
  args,
  cwd,
  timeoutSec = DEFAULT_TIMEOUT_SEC,
  spawnImpl = spawn
}) {
  const startedAt = performance.now();
  const timeoutMs = Math.max(15, timeoutSec) * 1000;

  return new Promise((resolve, reject) => {
    const child = spawnImpl(bin, args, {
      cwd,
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // ignore kill errors
      }
      reject(
        new Error(
          `AGY CLI 执行超时（>${Math.round(timeoutMs / 1000)}s），严禁静默降级`
        )
      );
    }, timeoutMs);

    child.stdout?.on("data", (chunk) => {
      stdout += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`启动 AGY CLI 失败：${err.message}`));
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const wallDurationMs = Math.round(performance.now() - startedAt);
      if (code !== 0) {
        const msg = stderr.trim() || stdout.trim() || `exit code ${code}`;
        reject(
          new Error(`AGY CLI 执行失败 (exit ${code}): ${msg.slice(0, 400)}`)
        );
        return;
      }
      resolve({ stdout, stderr, wallDurationMs });
    });
  });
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

export function aggregateBenchmarkReport({
  runMeta,
  cases,
  pairs = BENCHMARK_PAIRS
}) {
  const caseList = Array.isArray(cases) ? cases : [];
  const byId = new Map(caseList.map((c) => [c.caseId, c]));

  const completed = caseList.filter((c) => c.status === "ok");
  const failed = caseList.filter((c) => c.status !== "ok");

  const errors = failed.map((c) => ({
    caseId: c.caseId,
    questionId: c.questionId,
    variant: c.variant,
    persona: c.persona,
    languageMode: c.languageMode,
    error: String(c.error ?? "unknown error")
  }));

  const pairComparisons = pairs.map((pair) => {
    const red = byId.get(`${pair.pairId}-${pair.questionId}-red`);
    const green = byId.get(`${pair.pairId}-${pair.questionId}-green`);
    const redOk = red && red.status === "ok";
    const greenOk = green && green.status === "ok";
    const redScore = redOk ? red.evalResult.score : null;
    const greenScore = greenOk ? green.evalResult.score : null;
    const delta =
      redScore !== null && greenScore !== null ? greenScore - redScore : null;
    const monotonicPass = delta !== null && delta > 0;
    const redFalse = redOk ? red.softRuleAudit?.falseDeductionCount ?? 0 : 0;
    const greenFalse = greenOk ? green.softRuleAudit?.falseDeductionCount ?? 0 : 0;
    const bonusHits =
      (redOk ? red.softRuleAudit?.bonusHitCount ?? 0 : 0) +
      (greenOk ? green.softRuleAudit?.bonusHitCount ?? 0 : 0);
    const softRuleChecks =
      (red?.softRules?.length ?? pair.softRules.length) +
      (green?.softRules?.length ?? pair.softRules.length);

    return {
      pairId: pair.pairId,
      questionId: pair.questionId,
      persona: pair.persona,
      languageMode: pair.languageMode,
      redScore,
      redVerdict: redOk ? red.evalResult.verdict : null,
      greenScore,
      greenVerdict: greenOk ? green.evalResult.verdict : null,
      delta,
      monotonicPass,
      softRuleChecks,
      softRuleFalseDeductionCount: redFalse + greenFalse,
      bonusHitCount: bonusHits,
      advisoryDeltaGe2: delta !== null ? delta >= 2 : false,
      status: redOk && greenOk ? "ok" : "error"
    };
  });

  const validDeltas = pairComparisons
    .map((p) => p.delta)
    .filter((d) => typeof d === "number");
  const monotonicPassCount = pairComparisons.filter((p) => p.monotonicPass).length;
  const monotonicPassRate =
    pairComparisons.length > 0
      ? Number((monotonicPassCount / pairComparisons.length).toFixed(4))
      : 0;
  const avgDelta =
    validDeltas.length > 0
      ? Number(
          (
            validDeltas.reduce((sum, v) => sum + v, 0) / validDeltas.length
          ).toFixed(2)
        )
      : null;
  const minDelta = validDeltas.length > 0 ? Math.min(...validDeltas) : null;

  let softRuleEvaluationsChecked = 0;
  let softRuleChecksTotal = 0;
  let softRuleFalseDeductionCount = 0;
  let bonusReminderHitCount = 0;
  const falseDeductions = [];

  for (const c of completed) {
    const ruleCount = c.softRules?.length ?? 0;
    if (ruleCount === 0) continue;
    softRuleEvaluationsChecked++;
    const audit = c.softRuleAudit ?? {
      checksTotal: ruleCount,
      falseDeductions: [],
      falseDeductionCount: 0,
      bonusHitCount: 0
    };
    softRuleChecksTotal += audit.checksTotal;
    softRuleFalseDeductionCount += audit.falseDeductionCount;
    bonusReminderHitCount += audit.bonusHitCount;
    for (const fd of audit.falseDeductions) {
      falseDeductions.push({
        caseId: c.caseId,
        questionId: c.questionId,
        variant: c.variant,
        persona: c.persona,
        languageMode: c.languageMode,
        ...fd
      });
    }
  }

  const softRuleFalseDeductionRate =
    softRuleChecksTotal > 0
      ? Number((softRuleFalseDeductionCount / softRuleChecksTotal).toFixed(4))
      : 0;
  const bonusReminderHitRate =
    softRuleChecksTotal > 0
      ? Number((bonusReminderHitCount / softRuleChecksTotal).toFixed(4))
      : 0;

  const wallStats = summarizeNumericStats(
    completed.map((c) => c.wallDurationMs)
  );
  const agyStats = summarizeNumericStats(
    completed
      .map((c) => c.agyDurationSec)
      .filter((v) => typeof v === "number" && Number.isFinite(v))
  );

  const countStatuses = (items) => ({
    passCount: items.filter((b) => b?.status === "pass").length,
    warnCount: items.filter((b) => b?.status === "warn").length,
    failCount: items.filter((b) => b?.status === "fail").length
  });
  const zhBrevities = completed.map((c) => c.brevity?.zh).filter(Boolean);
  const enBrevities = completed.map((c) => c.brevity?.en).filter(Boolean);

  const hasTimeoutFailure = errors.some((e) =>
    /超时|timeout/i.test(e.error)
  );

  const hardGates = {
    allCasesCompleted:
      caseList.length > 0 &&
      completed.length === caseList.length &&
      failed.length === 0,
    monotonicDiscrimination:
      pairComparisons.length > 0 &&
      monotonicPassCount === pairComparisons.length,
    softRuleZeroFalseDeduction: softRuleFalseDeductionCount === 0,
    noTimeoutFailures: !hasTimeoutFailure
  };

  const overallPass =
    hardGates.allCasesCompleted &&
    hardGates.monotonicDiscrimination &&
    hardGates.softRuleZeroFalseDeduction &&
    hardGates.noTimeoutFailures;

  return {
    schemaVersion: "1.0",
    runMeta,
    summary: {
      totalCases: caseList.length,
      completedCases: completed.length,
      failedCases: failed.length,
      totalPairs: pairComparisons.length,
      monotonicPassCount,
      monotonicPassRate,
      avgDelta,
      minDelta,
      softRuleEvaluationsChecked,
      softRuleChecksTotal,
      softRuleFalseDeductionCount,
      softRuleFalseDeductionRate,
      bonusReminderHitCount,
      bonusReminderHitRate,
      latency: {
        wallDurationMs: wallStats,
        agyDurationSec: agyStats
      },
      idealAnswerBrevity: {
        zh: {
          ...countStatuses(zhBrevities),
          avgChars:
            zhBrevities.length > 0
              ? Number(
                  (
                    zhBrevities.reduce((s, b) => s + b.zhChars, 0) /
                    zhBrevities.length
                  ).toFixed(1)
                )
              : null,
          avgSec:
            zhBrevities.length > 0
              ? Number(
                  (
                    zhBrevities.reduce((s, b) => s + b.estimatedSec, 0) /
                    zhBrevities.length
                  ).toFixed(1)
                )
              : null
        },
        en: {
          ...countStatuses(enBrevities),
          longSentenceWarnCount: enBrevities.filter((b) => b.longSentenceWarn)
            .length,
          avgWords:
            enBrevities.length > 0
              ? Number(
                  (
                    enBrevities.reduce((s, b) => s + b.enWords, 0) /
                    enBrevities.length
                  ).toFixed(1)
                )
              : null,
          avgSec:
            enBrevities.length > 0
              ? Number(
                  (
                    enBrevities.reduce((s, b) => s + b.estimatedSec, 0) /
                    enBrevities.length
                  ).toFixed(1)
                )
              : null
        }
      },
      hardGates,
      overallPass
    },
    pairComparisons,
    falseDeductions,
    cases: caseList,
    errors
  };
}

export function escapeTableCell(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, "<br>")
    .replace(/\|/g, "\\|")
    .trim();
}

export function pickJsonFence(jsonText) {
  const matches = String(jsonText ?? "").match(/`+/g) || [];
  let maxLen = 2;
  for (const m of matches) {
    if (m.length > maxLen) maxLen = m.length;
  }
  return "`".repeat(Math.max(3, maxLen + 1));
}

function fmtNum(v, suffix = "") {
  return v === null || v === undefined ? "—" : `${v}${suffix}`;
}

export function renderBenchmarkMarkdown(report) {
  const { runMeta, summary, pairComparisons, falseDeductions, cases, errors } =
    report;
  const g = summary.hardGates;

  const lines = [
    `# CareerDrill v${runMeta.version} — 真实 agy.exe 12 题多维评分校准基准报告`,
    "",
    "## 1. 运行元信息与隔离确认",
    "",
    `- **执行时间戳**：\`${runMeta.timestamp}\``,
    `- **Git 分支 / Commit**：\`${runMeta.gitBranch}\` @ \`${runMeta.gitCommit}\``,
    `- **目标版本**：\`${runMeta.version}\``,
    `- **AGY CLI 路径**：\`${runMeta.agyPath}\``,
    `- **运行参数**：\`effort=${runMeta.effort}\` · \`concurrency=${runMeta.concurrency}\` · \`timeoutSec=${runMeta.timeoutSec}\`${
      runMeta.model ? ` · \`model=${runMeta.model}\`` : ""
    }`,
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
    `| 用例完成率 | Hard | ${summary.completedCases} / ${summary.totalCases} | 12 / 12 | ${
      g.allCasesCompleted ? "PASS" : "FAIL"
    } |`,
    `| 单调区分度 (Green > Red) | Hard | ${summary.monotonicPassCount} / ${summary.totalPairs} (avg Δ=${fmtNum(
      summary.avgDelta
    )}, min Δ=${fmtNum(summary.minDelta)}) | 6 / 6 | ${
      g.monotonicDiscrimination ? "PASS" : "FAIL"
    } |`,
    `| softRules 误扣率 | Hard | ${summary.softRuleFalseDeductionCount} / ${summary.softRuleChecksTotal} (${(
      summary.softRuleFalseDeductionRate * 100
    ).toFixed(1)}%) | 0% | ${g.softRuleZeroFalseDeduction ? "PASS" : "FAIL"} |`,
    `| 无超时失败 | Hard | ${errors.filter((e) => /超时|timeout/i.test(e.error)).length} 超时 | 0 超时 | ${
      g.noTimeoutFailures ? "PASS" : "FAIL"
    } |`,
    `| bonus_reminders 命中率 | Advisory | ${summary.bonusReminderHitCount} / ${summary.softRuleChecksTotal} (${(
      summary.bonusReminderHitRate * 100
    ).toFixed(1)}%) | 观测指标 | INFO |`,
    `| 端到端延迟 wallDurationMs (Nearest-Rank) | Advisory | p50=${fmtNum(
      summary.latency.wallDurationMs.p50,
      "ms"
    )} / p95=${fmtNum(summary.latency.wallDurationMs.p95, "ms")} / mean=${fmtNum(
      summary.latency.wallDurationMs.mean,
      "ms"
    )} | 观测指标 | INFO |`,
    `| CLI 延迟 agyDurationSec (Nearest-Rank) | Advisory | p50=${fmtNum(
      summary.latency.agyDurationSec.p50,
      "s"
    )} / p95=${fmtNum(summary.latency.agyDurationSec.p95, "s")} | 观测指标 | INFO |`,
    `| ideal_answer_zh 口述精炼度 | Advisory | pass=${summary.idealAnswerBrevity.zh.passCount} / warn=${summary.idealAnswerBrevity.zh.warnCount} / fail=${summary.idealAnswerBrevity.zh.failCount} (avg ${fmtNum(
      summary.idealAnswerBrevity.zh.avgChars,
      "字"
    )}, ~${fmtNum(summary.idealAnswerBrevity.zh.avgSec, "s")}) | 观测指标 | INFO |`,
    `| ideal_answer_en 口述精炼度 | Advisory | pass=${summary.idealAnswerBrevity.en.passCount} / warn=${summary.idealAnswerBrevity.en.warnCount} / fail=${summary.idealAnswerBrevity.en.failCount} (longSentWarn=${summary.idealAnswerBrevity.en.longSentenceWarnCount}, avg ${fmtNum(
      summary.idealAnswerBrevity.en.avgWords,
      "词"
    )}) | 观测指标 | INFO |`,
    "",
    "## 3. 6 组红绿对照得分与分差表",
    "",
    "| Pair | 题号 | 人格 | 语言 | Red | Green | Δ | 单调 | softRules 误扣 | bonus 命中 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"
  ];

  for (const p of pairComparisons) {
    lines.push(
      `| ${escapeTableCell(p.pairId)} | ${escapeTableCell(
        p.questionId
      )} | ${escapeTableCell(p.persona)} | ${escapeTableCell(
        p.languageMode
      )} | ${fmtNum(p.redScore)} | ${fmtNum(p.greenScore)} | ${fmtNum(
        p.delta
      )} | ${p.monotonicPass ? "PASS" : "FAIL"} | ${
        p.softRuleFalseDeductionCount
      } / ${p.softRuleChecks} | ${p.bonusHitCount} / ${p.softRuleChecks} |`
    );
  }

  lines.push("", "## 4. softRules 零误扣审计与口述精炼度明细", "");
  if (falseDeductions.length === 0) {
    lines.push("- **softRules 误扣审计**：0 条误扣（全部豁免点均未进入 `missing_points`）。");
  } else {
    lines.push(
      `- **softRules 误扣审计**：检测到 **${falseDeductions.length}** 条误扣证据：`
    );
    lines.push(
      "",
      "| Case | 人格 | 语言 | 规则 | 命中 missing_points | 命中关键词 |",
      "| --- | --- | --- | --- | --- | --- |"
    );
    for (const fd of falseDeductions) {
      lines.push(
        `| ${escapeTableCell(fd.caseId)} | ${escapeTableCell(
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
    "| Case | 状态 | 得分 | 墙钟(ms) | zh 精炼度 | zh 字/秒 | en 精炼度 | en 词/最长句 | en-l2 中文评语 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"
  );
  for (const c of cases) {
    const zh = c.brevity?.zh;
    const en = c.brevity?.en;
    const l2Obs = c.enL2Observation;
    const l2Cell = l2Obs
      ? `sum=${l2Obs.summaryHasZh ? "中" : "英"} / hit=${
          l2Obs.hitPointsHasZh === null ? "空" : l2Obs.hitPointsHasZh ? "中" : "英"
        }`
      : "—";
    lines.push(
      `| ${escapeTableCell(c.caseId)} | ${escapeTableCell(c.status)} | ${
        c.status === "ok" ? c.evalResult.score : "—"
      } | ${fmtNum(c.wallDurationMs)} | ${escapeTableCell(
        zh ? `${zh.status}${zh.reasons.length ? ` (${zh.reasons.join(",")})` : ""}` : "—"
      )} | ${zh ? `${zh.zhChars}/${zh.estimatedSec}s` : "—"} | ${escapeTableCell(
        en ? `${en.status}${en.reasons.length ? ` (${en.reasons.join(",")})` : ""}` : "—"
      )} | ${en ? `${en.enWords}/${en.maxSentenceWords}w` : "—"} | ${escapeTableCell(
        l2Cell
      )} |`
    );
  }

  if (errors.length > 0) {
    lines.push("", "## 5. 失败明细（无静默降级）", "");
    lines.push("| Case | 错误摘要 |", "| --- | --- |");
    for (const e of errors) {
      lines.push(
        `| ${escapeTableCell(e.caseId)} | ${escapeTableCell(e.error)} |`
      );
    }
  }

  const jsonText = JSON.stringify(report, null, 2);
  const fence = pickJsonFence(jsonText);
  lines.push(
    "",
    `## ${errors.length > 0 ? "6" : "5"}. 结构化报告 JSON`,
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

export async function runBenchmarkCli(argv = process.argv.slice(2), deps = {}) {
  const options = parseCliArgs(argv);
  const log = deps.log ?? ((msg) => console.log(msg));
  const repoSchemaPath = path.join(REPO_ROOT, "drill-schema.json");
  if (!fs.existsSync(repoSchemaPath)) {
    throw new Error(`未找到评分 Schema 文件：${repoSchemaPath}`);
  }

  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "careerdrill-agy-bench-")
  );
  let tmpDirCleaned = false;
  let report = null;

  try {
    const tmpSchemaPath = path.join(tmpDir, "drill-schema.json");
    fs.copyFileSync(repoSchemaPath, tmpSchemaPath);

    const bridge = deps.bridge ?? (await loadProductionEngineBridge(tmpDir));

    if (options.dryRun) {
      const sampleArgs = buildAgyArgs({
        effort: options.effort,
        schemaPath: tmpSchemaPath,
        model: options.model,
        prompt: "<prompt>"
      });
      log(
        `[dry-run] CareerDrill v${BENCHMARK_VERSION} agy.exe 12-case benchmark`
      );
      log(`[dry-run] tmpDir (isolated, auto-cleaned): ${tmpDir}`);
      log(`[dry-run] schemaPath: ${tmpSchemaPath}`);
      log(
        `[dry-run] concurrency=${options.concurrency} effort=${options.effort} timeoutSec=${options.timeoutSec}${
          options.model ? ` model=${options.model}` : ""
        }`
      );
      log(`[dry-run] spawn args template: ${JSON.stringify(sampleArgs)}`);
      log(`[dry-run] outputPath: ${path.resolve(options.out)}`);
      if (options.jsonOut) {
        log(`[dry-run] jsonOutputPath: ${path.resolve(options.jsonOut)}`);
      }
      log(`[dry-run] cases (${BENCHMARK_CASES.length}):`);
      for (const item of BENCHMARK_CASES) {
        const prompt = bridge.buildDrillPrompt(
          item.question,
          item.userAnswer,
          undefined,
          item.softRules,
          item.persona,
          item.languageMode
        );
        const rulesDesc =
          item.softRules.length > 0
            ? item.softRules.map((r) => `[${r.scope}] ${r.point}`).join("; ")
            : "(none)";
        log(
          `  - ${item.caseId} | ${item.persona} | ${item.languageMode} | promptChars=${prompt.length} | softRules=${rulesDesc}`
        );
      }
      return { exitCode: 0, dryRun: true, tmpDir };
    }

    const agyBin = resolveAgyBinaryForBenchmark(
      options.agyPath,
      deps.detectAgyCliPath ?? bridge.detectAgyCliPath
    );

    const evalRunner = deps.evalRunner ?? spawnAgyEvaluation;
    const git = deps.gitInfo ?? getGitInfo();

    const cases = await runWithConcurrency(
      BENCHMARK_CASES,
      options.concurrency,
      async (item) => {
        const prompt = bridge.buildDrillPrompt(
          item.question,
          item.userAnswer,
          undefined,
          item.softRules,
          item.persona,
          item.languageMode
        );
        const args = buildAgyArgs({
          effort: options.effort,
          schemaPath: tmpSchemaPath,
          model: options.model,
          prompt
        });

        const startedWall = performance.now();
        try {
          const { stdout, wallDurationMs } = await evalRunner({
            bin: agyBin,
            args,
            cwd: tmpDir,
            timeoutSec: options.timeoutSec,
            spawnImpl: deps.spawnImpl ?? spawn
          });
          const parsed = bridge.parseAgyEnvelope(stdout);
          const evalResult = parsed.evalResult;
          const softRuleAudit = checkSoftRuleLeakage(
            evalResult.missing_points,
            item.softRules,
            evalResult.bonus_reminders
          );
          const brevity = {
            zh: checkIdealAnswerBrevity(evalResult.ideal_answer_zh, "zh"),
            en: checkIdealAnswerBrevity(evalResult.ideal_answer_en, "en")
          };
          const enL2Observation =
            item.languageMode === "en-l2"
              ? checkEnL2FeedbackObservation(evalResult)
              : null;

          log(
            `[ok] ${item.caseId} score=${evalResult.score} (${evalResult.verdict}) wall=${wallDurationMs}ms falseDeduct=${softRuleAudit.falseDeductionCount}`
          );
          return {
            caseId: item.caseId,
            pairId: item.pairId,
            questionId: item.questionId,
            variant: item.variant,
            persona: item.persona,
            languageMode: item.languageMode,
            softRules: item.softRules.map((r) => ({
              id: r.id,
              scope: r.scope,
              point: r.point
            })),
            status: "ok",
            wallDurationMs,
            agyDurationSec: parsed.durationSec ?? null,
            conversationId: parsed.conversationId ?? null,
            evalResult,
            softRuleAudit,
            brevity,
            enL2Observation
          };
        } catch (err) {
          const wallDurationMs = Math.round(performance.now() - startedWall);
          const message = String(err?.message ?? err);
          log(`[error] ${item.caseId} wall=${wallDurationMs}ms ${message}`);
          return {
            caseId: item.caseId,
            pairId: item.pairId,
            questionId: item.questionId,
            variant: item.variant,
            persona: item.persona,
            languageMode: item.languageMode,
            softRules: item.softRules.map((r) => ({
              id: r.id,
              scope: r.scope,
              point: r.point
            })),
            status: "error",
            wallDurationMs,
            agyDurationSec: null,
            error: message
          };
        }
      }
    );

    const runMeta = {
      version: BENCHMARK_VERSION,
      timestamp: new Date().toISOString(),
      gitBranch: git.branch,
      gitCommit: git.commit,
      agyPath: agyBin,
      effort: options.effort,
      model: options.model || "",
      concurrency: options.concurrency,
      timeoutSec: options.timeoutSec,
      tmpDirCleaned: true
    };

    report = aggregateBenchmarkReport({ runMeta, cases, pairs: BENCHMARK_PAIRS });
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
    fs.writeFileSync(outPath, renderBenchmarkMarkdown(report), "utf8");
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
  runBenchmarkCli(process.argv.slice(2))
    .then((result) => {
      process.exitCode = result.exitCode;
    })
    .catch((err) => {
      console.error(`[benchmark:agy] ${err?.message ?? err}`);
      process.exitCode = Number.isInteger(err?.exitCode) ? err.exitCode : 1;
    });
}
