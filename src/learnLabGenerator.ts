import { spawn } from "child_process";
import { requestUrl } from "obsidian";
import { resolveAgyBinary } from "./engine";
import type {
  LabControl,
  LabDiagnosisRule,
  LabRuleClause,
  LabSeverity,
  LearnLabEngine,
  LearnLabSpec
} from "./learnLabTypes";
import type {
  CareerDrillSettings,
  DrillQuestion,
  SpokenGuideEntry
} from "./types";

const ALLOWED_ENGINES = new Set<LearnLabEngine>([
  "signal-lab",
  "profiler-lab",
  "layer-lab"
]);

const ALLOWED_OPS = new Set<LabRuleClause["op"]>([
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte"
]);

const ALLOWED_SEVERITIES = new Set<LabSeverity>(["ok", "warn", "error"]);

function safeStr(raw: unknown, maxLen: number): string {
  return String(raw ?? "")
    .replace(/<[^>]*>/g, "")
    .trim()
    .slice(0, maxLen);
}

function safeId(raw: unknown, fallback: string): string {
  const cleaned = String(raw ?? "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 32);
  return cleaned || fallback;
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = String(raw ?? "").trim();
  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const obj = JSON.parse(s);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        return obj as Record<string, unknown>;
      }
    } catch {
      // fall through
    }
    return null;
  };
  const direct = tryParse(trimmed);
  if (direct) return direct;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const parsed = tryParse(fenced[1].trim());
    if (parsed) return parsed;
  }
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last > first) {
    const parsed = tryParse(trimmed.slice(first, last + 1));
    if (parsed) return parsed;
  }
  throw new Error("未能从 AI 响应中提取合法 JSON 实验台配置。");
}

function sanitizeControls(raw: unknown): LabControl[] {
  if (!Array.isArray(raw)) return [];
  const out: LabControl[] = [];
  for (let i = 0; i < Math.min(6, raw.length); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") continue;
    const id = safeId(item.id, `ctrl_${i}`);
    const label = safeStr(item.label, 48);
    if (!label) continue;
    if (item.kind === "slider") {
      const min = Number.isFinite(Number(item.min)) ? Number(item.min) : 0;
      const max =
        Number.isFinite(Number(item.max)) && Number(item.max) > min
          ? Number(item.max)
          : min + 10;
      const step =
        Number.isFinite(Number(item.step)) && Number(item.step) > 0
          ? Number(item.step)
          : 1;
      const def = Number.isFinite(Number(item.defaultValue))
        ? Math.min(max, Math.max(min, Number(item.defaultValue)))
        : min;
      out.push({
        kind: "slider",
        id,
        label,
        min,
        max,
        step,
        defaultValue: def,
        unit: safeStr(item.unit, 10) || undefined
      });
    } else if (item.kind === "toggle") {
      out.push({
        kind: "toggle",
        id,
        label,
        defaultValue: item.defaultValue === true
      });
    } else if (item.kind === "choice" && Array.isArray(item.options)) {
      const options = item.options
        .slice(0, 4)
        .map((opt) => {
          const o = opt as Record<string, unknown>;
          return {
            value: safeStr(o?.value, 32),
            label: safeStr(o?.label, 36)
          };
        })
        .filter((o) => o.value && o.label);
      if (options.length >= 2) {
        const def = options.some((o) => o.value === item.defaultValue)
          ? String(item.defaultValue)
          : options[0].value;
        out.push({ kind: "choice", id, label, options, defaultValue: def });
      }
    }
  }
  return out;
}

function sanitizeClauses(
  raw: unknown,
  validControlIds: Set<string>
): LabRuleClause[] {
  if (!Array.isArray(raw)) return [];
  const out: LabRuleClause[] = [];
  for (const c of raw.slice(0, 6)) {
    const item = c as Record<string, unknown> | null;
    if (!item || typeof item !== "object") continue;
    const controlId = String(item.controlId ?? "");
    const op = String(item.op ?? "") as LabRuleClause["op"];
    if (!validControlIds.has(controlId) || !ALLOWED_OPS.has(op)) continue;
    const v = item.value;
    if (typeof v !== "number" && typeof v !== "boolean" && typeof v !== "string") {
      continue;
    }
    out.push({
      controlId,
      op,
      value: typeof v === "string" ? safeStr(v, 48) : v
    });
  }
  return out;
}

export function parseGeneratedLearnLabJson(
  rawText: string,
  questionId: string
): LearnLabSpec {
  const obj = extractJsonObject(rawText);
  const rawEngine = String(obj.engine ?? "layer-lab") as LearnLabEngine;
  const engine: LearnLabEngine = ALLOWED_ENGINES.has(rawEngine)
    ? rawEngine
    : "layer-lab";

  const controls = sanitizeControls(obj.controls);
  if (controls.length === 0) {
    throw new Error("AI 生成的实验台缺少有效控件（controls）。");
  }
  const controlIds = new Set(controls.map((c) => c.id));

  const title = safeStr(obj.title, 72) || `${questionId} 互动实验台`;
  const subtitle = safeStr(obj.subtitle, 140) || "调整参数观察实时现象变化";

  const diagnosisRules: LabDiagnosisRule[] = [];
  if (Array.isArray(obj.diagnosisRules)) {
    for (const r of obj.diagnosisRules.slice(0, 6)) {
      const rule = r as Record<string, unknown> | null;
      if (!rule) continue;
      const when = sanitizeClauses(rule.when, controlIds);
      const headline = safeStr(rule.headline, 100);
      if (when.length === 0 || !headline) continue;
      const sev = ALLOWED_SEVERITIES.has(rule.severity as LabSeverity)
        ? (rule.severity as LabSeverity)
        : "warn";
      diagnosisRules.push({
        when,
        severity: sev,
        headline,
        detail: safeStr(rule.detail, 220)
      });
    }
  }

  const defRaw = (obj.defaultDiagnosis ?? {}) as Record<string, unknown>;
  const defaultDiagnosis = {
    severity: ALLOWED_SEVERITIES.has(defRaw.severity as LabSeverity)
      ? (defRaw.severity as LabSeverity)
      : ("ok" as LabSeverity),
    headline: safeStr(defRaw.headline, 100) || "调节下方控件开始实验",
    detail: safeStr(defRaw.detail, 220) || "通过切换开关或拖动滑块触发关键现象。"
  };

  const chalRaw = (obj.challenge ?? {}) as Record<string, unknown>;
  const challengeWhen = sanitizeClauses(chalRaw.when, controlIds);
  const firstCtrl = controls[0];
  const fallbackClause: LabRuleClause =
    firstCtrl.kind === "toggle"
      ? { controlId: firstCtrl.id, op: "eq", value: !firstCtrl.defaultValue }
      : firstCtrl.kind === "slider"
        ? {
            controlId: firstCtrl.id,
            op: "gte",
            value: Math.round((firstCtrl.min + firstCtrl.max) / 2)
          }
        : {
            controlId: firstCtrl.id,
            op: "neq",
            value: firstCtrl.defaultValue
          };

  const challenge = {
    label: safeStr(chalRaw.label, 90) || "动手任务：触发关键现象完成验证",
    hint: safeStr(chalRaw.hint, 120) || "尝试修改控件组合观察诊断变化",
    when: challengeWhen.length > 0 ? challengeWhen : [fallbackClause]
  };

  const takeaways = Array.isArray(obj.takeaways)
    ? obj.takeaways
        .slice(0, 4)
        .map((t) => safeStr(t, 160))
        .filter(Boolean)
    : [];

  if (engine === "layer-lab") {
    const rawLayers = Array.isArray(obj.layers) ? obj.layers : [];
    const layers = rawLayers
      .slice(0, 6)
      .map((l, idx) => {
        const item = l as Record<string, unknown>;
        return {
          id: safeId(item?.id, `layer_${idx}`),
          label: safeStr(item?.label, 48) || `节点 ${idx + 1}`,
          sublabel: safeStr(item?.sublabel, 80),
          controlId: controlIds.has(String(item?.controlId ?? ""))
            ? String(item.controlId)
            : undefined,
          faultNote: safeStr(item?.faultNote, 80) || undefined
        };
      })
      .filter((l) => l.label);

    return {
      questionId,
      engine: "layer-lab",
      variant: "generic-layers",
      title,
      subtitle,
      source: "ai-cached",
      controls,
      layers:
        layers.length > 0
          ? layers
          : controls.map((c) => ({
              id: c.id,
              label: c.label,
              sublabel: "点击切换状态观察链路影响",
              controlId: c.id
            })),
      diagnosisRules,
      defaultDiagnosis,
      challenge,
      takeaways
    };
  }

  if (engine === "profiler-lab") {
    return {
      questionId,
      engine: "profiler-lab",
      variant: "generic-profiler",
      title,
      subtitle,
      source: "ai-cached",
      controls,
      diagnosisRules,
      defaultDiagnosis,
      challenge,
      takeaways
    };
  }

  return {
    questionId,
    engine: "signal-lab",
    variant: "generic-bars",
    title,
    subtitle,
    source: "ai-cached",
    controls,
    diagnosisRules,
    defaultDiagnosis,
    challenge,
    takeaways
  };
}

export function buildLearnLabPrompt(
  question: DrillQuestion,
  guide?: SpokenGuideEntry | null
): string {
  const anchor = guide?.coreConclusion || question.anchor || "";
  return [
    "你是一名资深的交互式教学前端设计师。请为下面这道面试题设计一个「可动手试错的小实验台」JSON 配置。",
    "严格只输出一个 JSON 对象（不要 Markdown 解释，不要 HTML，不要代码脚本）。",
    `题号：${question.id}`,
    `赛道：${question.track} | 难度：${question.level}`,
    `题目：${question.question}`,
    anchor ? `核心知识点参考：${anchor}` : "",
    "",
    "JSON 字段契约：",
    '{',
    '  "engine": "signal-lab" | "profiler-lab" | "layer-lab",',
    '  "title": "简短标题",',
    '  "subtitle": "一句话说明怎么玩",',
    '  "controls": [ // 2~5 个控件，kind 可为 toggle / slider / choice',
    '    { "kind": "toggle", "id": "c1", "label": "开关名", "defaultValue": false },',
    '    { "kind": "slider", "id": "c2", "label": "参数名", "min": 0, "max": 100, "step": 10, "defaultValue": 20, "unit": "ms" }',
    '  ],',
    '  "layers": [ // 仅 layer-lab 必填',
    '    { "id": "l1", "label": "层级/维度名", "sublabel": "关键特征", "controlId": "c1", "faultNote": "未开启时的风险" }',
    '  ],',
    '  "diagnosisRules": [',
    '    { "when": [{ "controlId": "c1", "op": "eq", "value": true }], "severity": "ok"|"warn"|"error", "headline": "结论", "detail": "因果解释" }',
    '  ],',
    '  "defaultDiagnosis": { "severity": "warn", "headline": "初始状态", "detail": "提示用户动手操作" },',
    '  "challenge": { "label": "动手任务", "hint": "提示", "when": [{ "controlId": "c1", "op": "eq", "value": true }] },',
    '  "takeaways": ["记忆点1", "记忆点2", "记忆点3"]',
    '}'
  ]
    .filter(Boolean)
    .join("\n");
}

export async function generateLearnLabWithActiveEngine(
  settings: CareerDrillSettings,
  question: DrillQuestion,
  guide: SpokenGuideEntry | null,
  vaultBasePath: string
): Promise<LearnLabSpec> {
  const prompt = buildLearnLabPrompt(question, guide);

  if (settings.engineMode === "agy-cli") {
    const bin = resolveAgyBinary(settings);
    const args: string[] = [
      "--output-format",
      "json",
      "--disable-slash-commands",
      "--effort",
      settings.agyEffort || "low"
    ];
    if (settings.agyModel.trim()) {
      args.push("--model", settings.agyModel.trim());
    }
    args.push("--print", prompt);
    const timeoutMs = Math.max(20, settings.agyTimeoutSec || 90) * 1000;

    const rawOut = await new Promise<string>((resolve, reject) => {
      const child = spawn(bin, args, {
        cwd: vaultBasePath || undefined,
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
        reject(new Error(`AGY CLI 生成实验台超时（>${Math.round(timeoutMs / 1000)}s）。`));
      }, timeoutMs);
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });
      child.on("error", (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(`无法启动 AGY CLI：${err.message}（可切换 LLM API，严禁静默降级）。`));
      });
      child.on("close", (code: number | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (code !== 0 && !stdout.trim()) {
          reject(new Error(`AGY CLI 执行失败 (${code}): ${stderr.slice(0, 240)}`));
          return;
        }
        try {
          const env = JSON.parse(stdout) as { result?: string; structured_output?: unknown };
          if (env.structured_output) {
            resolve(JSON.stringify(env.structured_output));
            return;
          }
          resolve(typeof env.result === "string" ? env.result : stdout);
        } catch {
          resolve(stdout);
        }
      });
    });
    return parseGeneratedLearnLabJson(rawOut, question.id);
  }

  const apiKey = settings.apiKey.trim();
  const baseUrl = settings.apiBaseUrl.trim().replace(/\/+$/, "");
  const model = settings.apiModel.trim();
  if (!apiKey || !baseUrl || !model) {
    throw new Error("请先在插件设置中填写完整的 LLM API Base URL、Model 与 API Key。");
  }

  if (settings.apiFormat === "gemini") {
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await requestUrl({
      url,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json"
        }
      }),
      throw: false
    });
    if (resp.status >= 400) {
      throw new Error(`Gemini API 请求失败 (${resp.status}): ${resp.text.slice(0, 240)}`);
    }
    const data = resp.json as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    return parseGeneratedLearnLabJson(text, question.id);
  }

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
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "你只输出符合契约的合法 JSON 对象，不输出解释文字。" },
        { role: "user", content: prompt }
      ]
    }),
    throw: false
  });
  if (resp.status >= 400) {
    throw new Error(`LLM API 请求失败 (${resp.status}): ${resp.text.slice(0, 240)}`);
  }
  const data = resp.json as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  return parseGeneratedLearnLabJson(content, question.id);
}
