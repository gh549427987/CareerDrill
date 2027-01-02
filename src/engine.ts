import { spawn } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { requestUrl } from "obsidian";
import { normalizeLanguageMode } from "./englishL2Coach";
import type {
  BonusReminder,
  CareerDrillSettings,
  DrillLanguageMode,
  DrillQuestion,
  EvalResponseMeta,
  EvalResult,
  FollowUpPromptContext,
  InterviewerPersona,
  SoftPointRule
} from "./types";

export const MAX_ROUNDS_PER_SLOT = 3;

export interface InterviewerPersonaMeta {
  id: InterviewerPersona;
  label: string;
  shortLabel: string;
  description: string;
  promptDirective: string;
}

export const INTERVIEWER_PERSONAS: Record<
  InterviewerPersona,
  InterviewerPersonaMeta
> = {
  "friendly-lead": {
    id: "friendly-lead",
    label: "温和引导 · Tech Lead",
    shortLabel: "温和引导",
    description: "务实友善，先肯定亮点，再给 1 个引导性落地追问。",
    promptDirective:
      "当前扮演「温和引导 · Tech Lead」：语气务实友善，先肯定候选人回答中的亮点，再围绕实际落地细节给出 1 个引导性追问（帮候选人把话说完整）。不要因小口误打断；但若存在明显概念硬伤，仍必须如实扣分并指出。"
  },
  "deep-architect": {
    id: "deep-architect",
    label: "深挖底层 · 架构师",
    shortLabel: "深挖底层",
    description: "冷静直接，沿组件与指标追问 1–2 层原理、边界与权衡。",
    promptDirective:
      "当前扮演「深挖底层 · 架构师」：语气冷静直接，沿着候选人提到的组件/指标往下追问 1–2 层工程原理、并发/边界、取舍与根因验证方法。聚焦真实工程机制，严禁强迫背诵冷门教科书学术名词。"
  },
  "bar-raiser": {
    id: "bar-raiser",
    label: "高压质疑 · Bar Raiser",
    shortLabel: "高压质疑",
    description: "犀利挑剔，抓逻辑漏洞、无依据数字与个人贡献边界。",
    promptDirective:
      "当前扮演「高压质疑 · Bar Raiser」：语气犀利挑剔但客观公允，直接抓逻辑漏洞、无依据数字、甩锅表述或过度包装，追问反例、失败场景与个人真实贡献边界。绝不人身攻击，绝不编造评分标准。"
  }
};

export const INTERVIEWER_PERSONA_LIST: readonly InterviewerPersonaMeta[] = [
  INTERVIEWER_PERSONAS["friendly-lead"],
  INTERVIEWER_PERSONAS["deep-architect"],
  INTERVIEWER_PERSONAS["bar-raiser"]
];

export function normalizePersona(value: unknown): InterviewerPersona {
  if (
    value === "friendly-lead" ||
    value === "deep-architect" ||
    value === "bar-raiser"
  ) {
    return value;
  }
  return "friendly-lead";
}

export const SYSTEM_RUBRIC_PROMPT = [
  "你是务实、懂一线的资深面试官兼表达教练（服务于一位拥有约 7 年经验的测试开发工程师，目标：广佛外企优先 × Track B XR/智能硬件 + Track D AI Agent 评测与安全）。",
  "【绝对禁止】你只是纯文本评分器，严禁调用任何工具、严禁读写或修改任何文件。",
  "【去教科书化评分铁律】",
  "1. 评分 0–10 整数：按「真实高级工程师面试口述能否拿高分」来评判，不要强迫候选人背诵教材里的冷门学术名词清单！只要核心实战逻辑、工程取舍与真实场景讲到位，完全可以给 8–10 分（green）；6–7=yellow；0–5=red。",
  "2. 【仅了解 / 不扣分校准规则（最高优先级）】如果输入中附带「个人评分校准清单（仅了解·不扣分）」，凡属于该清单里的知识点，候选人即便完全没提也【绝对不得扣分】，【严禁放入 missing_points】！相反，请把本次没提到但属于清单内的条目放入 `bonus_reminders`（`point` 写该点、`user_note` 原样回显候选人备注、`tip` 给 1 句简短防追问提醒）。若还有其他偏教科书、面试无需主动背但可防追问的点，也优先放进 `bonus_reminders` 而非 `missing_points`。",
  "3. 重点抓真实表达雷区：结论后置、把发版判断权甩给开发/产品、自贬、抱怨前公司、编造无依据数字、把累加节点时间当墙钟耗时、把边缘 ICMP 延迟当端到端游戏延迟。",
  "4. ideal_answer_zh：必须写成【7 年资深测开在真实面试中真的会脱口而出的口语化高分回答】（30–60 秒），【严禁写成一整段密不透风的长文】！必须严格按以下 Markdown 结构换行输出：\n   - 第一行：`**一句话核心结论**`（加粗总结句，直接给判断）\n   - 接着用 `- **要点名称**：简洁口述内容` 列出 2–4 个最常用/最关键的实战抓手（每条独立一行）\n   - 可选结尾行：`**边界/取舍**：一句话真实经验或诚实边界`",
  "5. ideal_answer_en：适合 L2 实用口语水平的简洁英文版（短句、高频词、不堆生僻词），同样【严禁写成一整段】！每条短句严控 ≤ 18 词、总长 ≤ 100 词（方便 L2 直接脱口而出，禁止 25+ 词嵌套长难句）。第一行用 `**Core takeaway.**` 加粗总结，后面用 `- **Point**: short spoken sentence.` 列出 2–4 条。",
  "6. follow_up_question：基于候选人刚刚的回答漏洞或工程深水区，给出 1 道犀利的下一轮追问。",
  "7. extracted_facts：只有当候选人作答中【主动透露了具体、真实、值得沉淀的新工作细节/项目经历/数据】时，才抽取 1–3 条填入；常规背题没提新个人经历时必须返回空数组 []。",
  "8. 必须严格输出符合 JSON Schema 的单个 JSON 对象，不要附加多余解释。"
].join("\n");

export const L2_ENGLISH_RUBRIC_DIRECTIVE = [
  "=== 作答语言模式：外企 L2 实用英语校准（languageMode: en-l2） ===",
  "1. 候选人定位：已过 CET-4，读文档与写 Bug 单流畅；现场口语严格按「L2 实用短句」（清晰主谓宾、高频词、每句说完停半秒）执行，不追求雅思/GRE 高级词汇。",
  "2. 【L2 评分鼓励铁律】优先奖励「结论先行、结构清楚、真实项目/数据支撑、能听懂易跟上」；严禁因为词汇简单、句子短或轻微非阻断语法小瑕疵而扣分（严禁要求学术词汇或母语级修辞）。",
  "3. 反馈语言约定：`summary` 用中文简洁点评、`hit_points` 与 `missing_points` 用中文；`corrections` 的 `improved` 给出更顺口的 L2 短句改写（单句 <= 18 词）；`ideal_answer_en` 严格按 L2 短句分行格式输出；`follow_up_question` 用简洁 L2 英文提问，并在括号内附简短中文提示（如 `Why did you pick those two devices?（为什么先选这两台设备？）`）。",
  "4. 【最高优先级锁死】无论当前为 `en-l2` 模式还是同时搭配高压质疑人格（`bar-raiser`），上方「个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders）」仍居最高优先级，绝对不得被覆盖扣分！"
].join("\n");

export function buildDrillPrompt(
  question: DrillQuestion,
  userAnswer: string,
  followUpContext?: FollowUpPromptContext,
  softRules: SoftPointRule[] = [],
  persona?: InterviewerPersona,
  languageMode?: DrillLanguageMode
): string {
  const safePersona = normalizePersona(persona);
  const personaMeta = INTERVIEWER_PERSONAS[safePersona];
  const safeLang = normalizeLanguageMode(languageMode);

  const parts: string[] = [
    SYSTEM_RUBRIC_PROMPT,
    "",
    "=== 本次考察题目 ===",
    `题号: ${question.id}`,
    `模块: ${question.section} | 赛道: ${question.track} | 难度: ${question.level}`,
    `题目: ${question.question}`
  ];

  if (question.anchor) {
    parts.push(`参考得分锚点（仅作启发，非死板背诵清单）: ${question.anchor}`);
  }
  if (question.sourceFile) {
    parts.push(`划词来源笔记: ${question.sourceFile}`);
  }

  const applicable = softRules.filter(
    (r) => r.scope === "global" || r.questionId === question.id
  );
  if (applicable.length > 0) {
    parts.push(
      "",
      "=== 个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders） ==="
    );
    applicable.forEach((r, idx) => {
      const scopeLbl = r.scope === "global" ? "全局" : "本题";
      parts.push(
        `${idx + 1}. [${scopeLbl}] ${r.point}${
          r.note ? `（候选人备注：${r.note}）` : ""
        }`
      );
    });
  }

  parts.push(
    "",
    "=== 面试官人格（仅影响追问风格与反馈语气，绝不覆盖上方不扣分清单） ===",
    `人格: ${personaMeta.label} (${personaMeta.id})`,
    personaMeta.promptDirective,
    "【最高优先级提醒】无论使用何种人格（包括高压质疑 · Bar Raiser），均必须严格遵守去教科书化评分铁律以及「个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points）」。"
  );

  if (safeLang === "en-l2") {
    parts.push("", L2_ENGLISH_RUBRIC_DIRECTIVE);
  }

  if (followUpContext) {
    const maxRounds = followUpContext.maxRounds ?? MAX_ROUNDS_PER_SLOT;
    const round = followUpContext.round ?? 2;
    parts.push(
      "",
      `=== 当前处于连环追问轮（Round ${round} / ${maxRounds}） ===`,
      `上一轮评价摘要: ${followUpContext.prevSummary}`,
      `本轮追问原题: ${followUpContext.prevQuestion}`
    );
    if (
      Array.isArray(followUpContext.historyDigest) &&
      followUpContext.historyDigest.length > 0
    ) {
      parts.push("前序轮次精简摘要（请结合仍未闭环的真实缺口追问，勿重复问同一句）：");
      followUpContext.historyDigest.forEach((d) => {
        const gaps =
          d.remainingGaps.length > 0
            ? d.remainingGaps.join("；")
            : "无明显遗漏";
        parts.push(
          `- R${d.round}（${d.score}/10）问：${d.question} | 评：${d.summary} | 待补：${gaps}`
        );
      });
    }
    if (round >= maxRounds) {
      parts.push(
        `本轮为第 ${maxRounds}/${maxRounds} 轮收官评价，follow_up_question 可留空字符串或给 1 条课后自查思考题。`
      );
    }
  }

  parts.push(
    "",
    "=== 候选人真实作答 ===",
    userAnswer.trim(),
    "",
    "请严格返回 JSON 对象。"
  );
  return parts.join("\n");
}

function clampScore(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(10, Math.round(n)));
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v ?? "").trim()).filter(Boolean);
}

export function normalizeEvalResult(raw: unknown): EvalResult {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const score = clampScore(obj.score);
  const rawVerdict = String(obj.verdict ?? "").toLowerCase();
  const verdict: "green" | "yellow" | "red" =
    rawVerdict === "green" || rawVerdict === "yellow" || rawVerdict === "red"
      ? rawVerdict
      : score >= 8
      ? "green"
      : score >= 6
      ? "yellow"
      : "red";

  const corrections = Array.isArray(obj.corrections)
    ? obj.corrections
        .filter((c) => c && typeof c === "object")
        .map((c) => {
          const item = c as Record<string, unknown>;
          return {
            original: String(item.original ?? "").trim(),
            improved: String(item.improved ?? "").trim(),
            reason: String(item.reason ?? "").trim()
          };
        })
        .filter((c) => c.improved || c.original)
    : [];

  const extracted_facts = Array.isArray(obj.extracted_facts)
    ? obj.extracted_facts
        .filter((f) => f && typeof f === "object")
        .map((f) => {
          const item = f as Record<string, unknown>;
          return {
            quote: String(item.quote ?? "").trim(),
            summary: String(item.summary ?? "").trim(),
            suggested_target: String(
              item.suggested_target ?? "09-真实面试回答指南/_原话与细节采集池.md"
            ).trim(),
            category: String(item.category ?? "工作经历细节").trim()
          };
        })
        .filter((f) => f.quote && f.summary)
    : [];

  const bonus_reminders: BonusReminder[] = Array.isArray(obj.bonus_reminders)
    ? obj.bonus_reminders
        .filter((b) => b && typeof b === "object")
        .map((b) => {
          const item = b as Record<string, unknown>;
          return {
            point: String(item.point ?? "").trim(),
            user_note: String(item.user_note ?? "").trim(),
            tip: String(item.tip ?? "").trim()
          };
        })
        .filter((b) => b.point)
    : [];

  return {
    score,
    verdict,
    summary: String(obj.summary ?? "已完成评分").trim(),
    hit_points: toStringArray(obj.hit_points),
    missing_points: toStringArray(obj.missing_points),
    bonus_reminders,
    red_flags: toStringArray(obj.red_flags),
    corrections,
    ideal_answer_zh: String(obj.ideal_answer_zh ?? "").trim(),
    ideal_answer_en: String(obj.ideal_answer_en ?? "").trim(),
    follow_up_question: String(obj.follow_up_question ?? "").trim(),
    extracted_facts
  };
}

export function extractJsonObjectFromText(text: string): unknown {
  const trimmed = text.trim();
  // Try direct parse first
  try {
    return JSON.parse(trimmed);
  } catch {
    // continue
  }
  // Try fenced JSON block
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // continue
    }
  }
  // Try outermost braces
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last > first) {
    return JSON.parse(trimmed.slice(first, last + 1));
  }
  throw new Error("未能从模型返回中解析出合法 JSON 对象");
}

export function parseAgyEnvelope(stdout: string): {
  evalResult: EvalResult;
  conversationId?: string;
  durationSec?: number;
} {
  const parsed = JSON.parse(stdout.trim()) as Record<string, unknown>;
  if (parsed.status && parsed.status !== "SUCCESS") {
    throw new Error(
      `AGY CLI 返回异常状态: ${String(parsed.status)} ${String(
        parsed.error ?? ""
      )}`.trim()
    );
  }
  let payload: unknown = parsed.structured_output;
  if (!payload || typeof payload !== "object") {
    const respText = String(parsed.response ?? "");
    payload = extractJsonObjectFromText(respText);
  }
  return {
    evalResult: normalizeEvalResult(payload),
    conversationId: parsed.conversation_id
      ? String(parsed.conversation_id)
      : undefined,
    durationSec:
      typeof parsed.duration_seconds === "number"
        ? parsed.duration_seconds
        : undefined
  };
}

export function detectAgyCliPath(): string | null {
  const home = os.homedir();
  const candidates: string[] =
    process.platform === "win32"
      ? [
          path.join(home, "AppData", "Local", "agy", "bin", "agy.exe"),
          path.join(home, "AppData", "Roaming", "agy", "bin", "agy.exe"),
          path.join(home, ".local", "bin", "agy.exe")
        ]
      : [
          path.join(home, ".local", "bin", "agy"),
          "/usr/local/bin/agy",
          "/opt/homebrew/bin/agy"
        ];

  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }

  const pathEnv = process.env.PATH ?? "";
  const sep = process.platform === "win32" ? ";" : ":";
  const exe = process.platform === "win32" ? "agy.exe" : "agy";
  for (const dir of pathEnv.split(sep)) {
    if (!dir) continue;
    const full = path.join(dir, exe);
    try {
      if (fs.existsSync(full)) return full;
    } catch {
      // ignore
    }
  }
  return null;
}

export function resolveAgyBinary(settings: CareerDrillSettings): string {
  const configured = settings.agyCliPath.trim();
  if (configured) {
    if (fs.existsSync(configured)) return configured;
    throw new Error(`配置的 AGY CLI 路径不存在：${configured}`);
  }
  const detected = detectAgyCliPath();
  if (detected) return detected;
  throw new Error(
    "未检测到本机 agy CLI。请在插件设置中填写 AGY CLI 路径，或切换为 LLM API 模式。"
  );
}

export async function evaluateWithAgyCli(
  settings: CareerDrillSettings,
  prompt: string,
  schemaPath: string,
  vaultBasePath: string,
  conversationId?: string
): Promise<EvalResponseMeta> {
  const bin = resolveAgyBinary(settings);
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`未找到评分 Schema 文件：${schemaPath}`);
  }

  const args: string[] = [
    "--output-format",
    "json",
    "--disable-slash-commands",
    "--effort",
    settings.agyEffort || "low",
    "--json-schema",
    schemaPath
  ];

  if (settings.agyModel.trim()) {
    args.push("--model", settings.agyModel.trim());
  }
  if (conversationId) {
    args.push("-r", conversationId);
  }
  // Verified arg ordering: --print <prompt> must come last so it captures the prompt verbatim.
  args.push("--print", prompt);

  const timeoutMs = Math.max(15, settings.agyTimeoutSec || 90) * 1000;

  return new Promise<EvalResponseMeta>((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: vaultBasePath,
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
        // ignore
      }
      reject(
        new Error(
          `AGY CLI 执行超时（>${Math.round(timeoutMs / 1000)}s）。可在设置中调大超时或切换为 LLM API。`
        )
      );
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`启动 AGY CLI 失败: ${err.message}`));
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        const msg = stderr.trim() || stdout.trim() || `exit code ${code}`;
        reject(new Error(`AGY CLI 执行失败 (${code}): ${msg.slice(0, 400)}`));
        return;
      }
      try {
        const { evalResult, conversationId: cid, durationSec } =
          parseAgyEnvelope(stdout);
        resolve({
          evalResult,
          conversationId: cid,
          durationSec,
          engineLabel: "AGY CLI",
          rawText: stdout
        });
      } catch (e) {
        reject(
          new Error(
            `解析 AGY CLI JSON 失败: ${(e as Error).message}\n原始输出片段: ${stdout.slice(0, 300)}`
          )
        );
      }
    });
  });
}

export async function evaluateWithLlmApi(
  settings: CareerDrillSettings,
  prompt: string
): Promise<EvalResponseMeta> {
  const apiKey = settings.apiKey.trim();
  const baseUrl = settings.apiBaseUrl.trim().replace(/\/+$/, "");
  const model = settings.apiModel.trim();

  if (!apiKey) {
    throw new Error("LLM API Key 为空，请在插件设置中填写。");
  }
  if (!baseUrl || !model) {
    throw new Error("请先在插件设置中完整填写 API Base URL 与模型名。");
  }

  const startedAt = Date.now();
  if (settings.apiFormat === "gemini") {
    const url = `${baseUrl}/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await requestUrl({
      url,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: settings.apiTemperature ?? 0.2,
          responseMimeType: "application/json"
        }
      }),
      throw: false
    });
    if (resp.status >= 400) {
      throw new Error(
        `Gemini API 请求失败 (${resp.status}): ${resp.text.slice(0, 300)}`
      );
    }
    const data = resp.json as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const content =
      data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const evalObj = extractJsonObjectFromText(content);
    return {
      evalResult: normalizeEvalResult(evalObj),
      durationSec: Number(((Date.now() - startedAt) / 1000).toFixed(2)),
      engineLabel: `Gemini API (${model})`
    };
  }

  // OpenAI-compatible chat/completions
  // Avoid duplicating SYSTEM_RUBRIC_PROMPT verbatim in both system and user roles.
  const userContent = prompt.startsWith(SYSTEM_RUBRIC_PROMPT)
    ? prompt.slice(SYSTEM_RUBRIC_PROMPT.length).trimStart()
    : prompt;
  const url = `${baseUrl}/chat/completions`;
  const resp = await requestUrl({
    url,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: settings.apiTemperature ?? 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_RUBRIC_PROMPT },
        { role: "user", content: userContent }
      ]
    }),
    throw: false
  });
  if (resp.status >= 400) {
    throw new Error(
      `LLM API 请求失败 (${resp.status}): ${resp.text.slice(0, 300)}`
    );
  }
  const data = resp.json as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  const evalObj = extractJsonObjectFromText(content);
  return {
    evalResult: normalizeEvalResult(evalObj),
    durationSec: Number(((Date.now() - startedAt) / 1000).toFixed(2)),
    engineLabel: `LLM API (${model})`
  };
}

export interface EngineHealthStatus {
  mode: "agy-cli" | "llm-api";
  healthy: boolean;
  badgeLabel: "可用" | "不可用" | "待配置";
  reason: string;
  fixHint?: string;
  canSwitchTo: "agy-cli" | "llm-api";
  switchLabel: string;
}

export interface InspectEngineHealthOptions {
  isPreviewSandbox?: boolean;
  detectAgy?: () => string | null;
  fileExists?: (filePath: string) => boolean;
}

/**
 * Explicit engine health inspector (ZERO silent fallback).
 * Always surfaces concrete failure reasons and manual switch target.
 */
export function inspectEngineHealth(
  settings: CareerDrillSettings,
  options?: InspectEngineHealthOptions
): EngineHealthStatus {
  const mode = settings.engineMode === "llm-api" ? "llm-api" : "agy-cli";
  if (mode === "agy-cli") {
    const isPreview =
      options?.isPreviewSandbox ??
      (typeof window !== "undefined" &&
        Boolean(
          (window as unknown as { __CAREER_DRILL_PREVIEW__?: unknown })
            .__CAREER_DRILL_PREVIEW__
        ));
    if (isPreview) {
      return {
        mode: "agy-cli",
        healthy: false,
        badgeLabel: "不可用",
        reason: "预览沙盒禁调本地 agy.exe（严禁静默降级）。",
        fixHint: "请在桌面端 Obsidian 中使用 AGY CLI，或手动切换至 LLM API 进行模拟评分。",
        canSwitchTo: "llm-api",
        switchLabel: "手动切换到 LLM API"
      };
    }

    const exists =
      options?.fileExists ??
      ((p: string) => {
        try {
          return fs.existsSync(p);
        } catch {
          return false;
        }
      });
    const detect = options?.detectAgy ?? detectAgyCliPath;
    const configured = String(settings.agyCliPath ?? "").trim();
    if (configured) {
      if (exists(configured)) {
        return {
          mode: "agy-cli",
          healthy: true,
          badgeLabel: "可用",
          reason: `已配置可执行文件：${configured}`,
          canSwitchTo: "llm-api",
          switchLabel: "手动切换到 LLM API"
        };
      }
      return {
        mode: "agy-cli",
        healthy: false,
        badgeLabel: "不可用",
        reason: `配置的 AGY CLI 路径不存在：${configured}（严禁静默降级）。`,
        fixHint: "请前往插件设置检查 AGY CLI 路径，或手动切换到 LLM API。",
        canSwitchTo: "llm-api",
        switchLabel: "手动切换到 LLM API"
      };
    }

    const detected = detect();
    if (detected) {
      return {
        mode: "agy-cli",
        healthy: true,
        badgeLabel: "可用",
        reason: `已自动检测到：${detected}`,
        canSwitchTo: "llm-api",
        switchLabel: "手动切换到 LLM API"
      };
    }
    return {
      mode: "agy-cli",
      healthy: false,
      badgeLabel: "不可用",
      reason: "未检测到本机 agy CLI 可执行文件（严禁静默降级）。",
      fixHint: "请前往插件设置填写 agy.exe 绝对路径，或手动切换到 LLM API。",
      canSwitchTo: "llm-api",
      switchLabel: "手动切换到 LLM API"
    };
  }

  // llm-api explicit validation
  const missing: string[] = [];
  const baseUrl = String(settings.apiBaseUrl ?? "").trim();
  const model = String(settings.apiModel ?? "").trim();
  const apiKey = String(settings.apiKey ?? "").trim();
  if (!baseUrl) missing.push("API Base URL");
  if (!model) missing.push("模型名");
  if (!apiKey) missing.push("API Key");

  if (missing.length > 0) {
    return {
      mode: "llm-api",
      healthy: false,
      badgeLabel: "待配置",
      reason: `LLM API 缺少必要配置：${missing.join("、")}（严禁静默降级）。`,
      fixHint: "请前往插件设置补齐 LLM API 参数，或手动切换回 AGY CLI。",
      canSwitchTo: "agy-cli",
      switchLabel: "手动切换到 AGY CLI"
    };
  }

  return {
    mode: "llm-api",
    healthy: true,
    badgeLabel: "可用",
    reason: `当前模型：${model}`,
    canSwitchTo: "agy-cli",
    switchLabel: "手动切换到 AGY CLI"
  };
}

export async function runEvaluation(
  settings: CareerDrillSettings,
  question: DrillQuestion,
  userAnswer: string,
  schemaPath: string,
  vaultBasePath: string,
  options?: {
    conversationId?: string;
    followUpContext?: FollowUpPromptContext;
    softRules?: SoftPointRule[];
    persona?: InterviewerPersona;
    languageMode?: DrillLanguageMode;
  }
): Promise<EvalResponseMeta> {
  const prompt = buildDrillPrompt(
    question,
    userAnswer,
    options?.followUpContext,
    options?.softRules,
    options?.persona ?? settings.interviewerPersona,
    options?.languageMode ?? settings.defaultLanguageMode
  );
  if (settings.engineMode === "llm-api") {
    return evaluateWithLlmApi(settings, prompt);
  }
  return evaluateWithAgyCli(
    settings,
    prompt,
    schemaPath,
    vaultBasePath,
    options?.conversationId
  );
}
