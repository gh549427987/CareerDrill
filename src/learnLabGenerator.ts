import { spawn } from "child_process";
import { type App, normalizePath, requestUrl } from "obsidian";
import { resolveAgyBinary } from "./engine";
import type {
  LearnCompareData,
  LearnDiagramKind,
  LearnExplanationSection,
  LearnKeyFact,
  LearnLabSpec,
  LearnLayerItem,
  LearnPipelineNode,
  LearnTimelineLane,
  LearnTone,
  LearnWalkthroughStep
} from "./learnLabTypes";
import type {
  CareerDrillSettings,
  DiagnosticRescueEntry,
  DrillQuestion,
  SpokenGuideEntry
} from "./types";

export interface LearnVaultContext {
  anchorText?: string;
  guide?: SpokenGuideEntry | null;
  diagnostic?: DiagnosticRescueEntry | null;
  conceptNoteTitle?: string;
  conceptNoteExcerpt?: string;
  detailNoteTitle?: string;
  detailNoteExcerpt?: string;
  sourceDocs: string[];
}

const ALLOWED_GENERIC_KINDS = new Set<LearnDiagramKind>([
  "pipeline",
  "compare",
  "layers",
  "timeline"
]);

const ALLOWED_TONES = new Set<LearnTone>(["ok", "warn", "error", "accent"]);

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

function safeTone(raw: unknown, fallback: LearnTone = "accent"): LearnTone {
  return ALLOWED_TONES.has(raw as LearnTone) ? (raw as LearnTone) : fallback;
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
  throw new Error("未能从 AI 响应中提取合法 JSON 原理图解配置。");
}

function sanitizeSteps(raw: unknown): LearnWalkthroughStep[] {
  if (!Array.isArray(raw)) return [];
  const out: LearnWalkthroughStep[] = [];
  for (let i = 0; i < Math.min(6, raw.length); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") continue;
    const label = safeStr(item.label, 32);
    const caption = safeStr(item.caption, 240);
    if (!label || !caption) continue;
    const highlightIds = Array.isArray(item.highlightIds)
      ? item.highlightIds
          .slice(0, 8)
          .map((id) => safeId(id, ""))
          .filter(Boolean)
      : undefined;
    out.push({
      id: safeId(item.id, `step_${i}`),
      label,
      caption,
      highlightIds: highlightIds && highlightIds.length > 0 ? highlightIds : undefined,
      tone: safeTone(item.tone, "accent")
    });
  }
  return out;
}

function sanitizeKeyFacts(raw: unknown): LearnKeyFact[] {
  if (!Array.isArray(raw)) return [];
  const out: LearnKeyFact[] = [];
  for (let i = 0; i < Math.min(6, raw.length); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") continue;
    const label = safeStr(item.label, 32);
    const value = safeStr(item.value, 32);
    if (!label || !value) continue;
    out.push({
      label,
      value,
      note: safeStr(item.note, 48) || undefined,
      tone: safeTone(item.tone, "accent")
    });
  }
  return out;
}

function sanitizeSections(raw: unknown): LearnExplanationSection[] {
  if (!Array.isArray(raw)) return [];
  const out: LearnExplanationSection[] = [];
  for (let i = 0; i < Math.min(6, raw.length); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") continue;
    const heading = safeStr(item.heading, 64);
    const body = safeStr(item.body, 420);
    if (!heading || !body) continue;
    const bullets = Array.isArray(item.bullets)
      ? item.bullets
          .slice(0, 6)
          .map((b) => safeStr(b, 180))
          .filter(Boolean)
      : undefined;
    out.push({
      heading,
      badge: safeStr(item.badge, 24) || undefined,
      body,
      bullets: bullets && bullets.length > 0 ? bullets : undefined
    });
  }
  return out;
}

export function unwrapAgyLearnEnvelope(stdout: string): string {
  let env: Record<string, unknown>;
  try {
    env = JSON.parse(String(stdout ?? "").trim()) as Record<string, unknown>;
  } catch {
    return stdout;
  }
  if (!env || typeof env !== "object" || Array.isArray(env)) {
    return stdout;
  }
  if (env.status && env.status !== "SUCCESS") {
    throw new Error(
      `AGY CLI 返回异常状态: ${String(env.status)} ${String(env.error ?? "")}`.trim()
    );
  }
  if (env.structured_output && typeof env.structured_output === "object") {
    return JSON.stringify(env.structured_output);
  }
  if (typeof env.response === "string") {
    return env.response;
  }
  if (typeof env.result === "string") {
    return env.result;
  }
  return stdout;
}

function inferDiagramKind(obj: Record<string, unknown>): LearnDiagramKind | null {
  const normalized = String(obj.diagramKind ?? "").trim().toLowerCase() as LearnDiagramKind;
  if (ALLOWED_GENERIC_KINDS.has(normalized)) {
    return normalized;
  }
  if (obj.compareData && typeof obj.compareData === "object") return "compare";
  if (Array.isArray(obj.pipelineNodes) && obj.pipelineNodes.length >= 2) return "pipeline";
  if (Array.isArray(obj.layerItems) && obj.layerItems.length >= 2) return "layers";
  if (Array.isArray(obj.timelineLanes) && obj.timelineLanes.length >= 2) return "timeline";
  return null;
}

function parseGeneratedLearnLabJsonInternal(
  rawText: string,
  questionId: string,
  depth: number
): LearnLabSpec {
  const obj = extractJsonObject(rawText);

  // Safety unwrap if caller passed a raw AGY CLI envelope directly
  if (
    depth === 0 &&
    typeof obj.response === "string" &&
    !obj.diagramKind &&
    !obj.controls
  ) {
    return parseGeneratedLearnLabJsonInternal(obj.response, questionId, 1);
  }

  // Reject legacy v1 interactive-lab JSON (controls-only) cleanly
  if (
    obj.schemaVersion === 1 ||
    obj.schemaVersion === "1" ||
    (!obj.diagramKind && Array.isArray(obj.controls))
  ) {
    throw new Error("检测到旧版实验台缓存格式（v1），请重新生成新版原理图解。");
  }

  // Tolerate missing or string "2" schemaVersion when LLM outputs a valid v2 concept payload
  if (
    obj.schemaVersion !== undefined &&
    obj.schemaVersion !== 2 &&
    obj.schemaVersion !== "2"
  ) {
    throw new Error("原理图解配置版本不兼容（需要 schemaVersion: 2）。");
  }

  const rawKind = inferDiagramKind(obj);
  if (!rawKind || !ALLOWED_GENERIC_KINDS.has(rawKind)) {
    throw new Error("diagramKind 必须为 pipeline / compare / layers / timeline。");
  }

  const title = safeStr(obj.title, 72) || `${questionId} 原理图解`;
  const analogy = safeStr(obj.analogy, 240);
  if (!analogy) {
    throw new Error("原理图解缺少通俗类比（analogy）。");
  }

  const steps = sanitizeSteps(obj.steps);
  if (steps.length < 2) {
    throw new Error("原理图解至少需要 2 个分步说明（steps）。");
  }

  const sections = sanitizeSections(obj.sections);
  if (sections.length < 1) {
    throw new Error("原理图解缺少正文讲解模块（sections）。");
  }

  const keyFacts = sanitizeKeyFacts(obj.keyFacts);
  const interviewTips = Array.isArray(obj.interviewTips)
    ? obj.interviewTips
        .slice(0, 5)
        .map((t) => safeStr(t, 180))
        .filter(Boolean)
    : [];

  const sourceDocs = Array.isArray(obj.sourceDocs)
    ? obj.sourceDocs
        .slice(0, 6)
        .map((d) => safeStr(d, 80))
        .filter(Boolean)
    : undefined;

  const base: LearnLabSpec = {
    schemaVersion: 2,
    questionId,
    source: "ai-cached",
    title,
    analogy,
    diagramKind: rawKind,
    diagramCaption: safeStr(obj.diagramCaption, 140) || undefined,
    steps,
    keyFacts,
    sections,
    interviewTips,
    sourceDocs: sourceDocs && sourceDocs.length > 0 ? sourceDocs : undefined
  };

  if (rawKind === "pipeline") {
    const rawNodes = Array.isArray(obj.pipelineNodes) ? obj.pipelineNodes : [];
    const pipelineNodes: LearnPipelineNode[] = rawNodes
      .slice(0, 8)
      .map((n, i) => {
        const item = n as Record<string, unknown>;
        return {
          id: safeId(item?.id, `n_${i}`),
          title: safeStr(item?.title, 28),
          sub: safeStr(item?.sub, 34) || undefined,
          tone: safeTone(item?.tone, "accent")
        };
      })
      .filter((n) => n.title);
    if (pipelineNodes.length < 2) {
      throw new Error("pipeline 图解至少需要 2 个 pipelineNodes。");
    }
    base.pipelineNodes = pipelineNodes;
  } else if (rawKind === "compare") {
    const cmp = (obj.compareData ?? {}) as Record<string, unknown>;
    const leftTitle = safeStr(cmp.leftTitle, 28) || "方案 A";
    const rightTitle = safeStr(cmp.rightTitle, 28) || "方案 B";
    const rowsRaw = Array.isArray(cmp.rows) ? cmp.rows : [];
    const rows = rowsRaw
      .slice(0, 8)
      .map((r, i) => {
        const item = r as Record<string, unknown>;
        return {
          id: safeId(item?.id, `r_${i}`),
          aspect: safeStr(item?.aspect, 24),
          left: safeStr(item?.left, 38),
          right: safeStr(item?.right, 38)
        };
      })
      .filter((r) => r.aspect && (r.left || r.right));
    if (rows.length < 2) {
      throw new Error("compare 图解至少需要 2 行对比项（compareData.rows）。");
    }
    const compareData: LearnCompareData = { leftTitle, rightTitle, rows };
    base.compareData = compareData;
  } else if (rawKind === "layers") {
    const rawLayers = Array.isArray(obj.layerItems) ? obj.layerItems : [];
    const layerItems: LearnLayerItem[] = rawLayers
      .slice(0, 8)
      .map((l, i) => {
        const item = l as Record<string, unknown>;
        return {
          id: safeId(item?.id, `l_${i}`),
          title: safeStr(item?.title, 36),
          sub: safeStr(item?.sub, 52),
          tag: safeStr(item?.tag, 28) || undefined,
          tone: safeTone(item?.tone, "accent")
        };
      })
      .filter((l) => l.title);
    if (layerItems.length < 2) {
      throw new Error("layers 图解至少需要 2 个层级（layerItems）。");
    }
    base.layerItems = layerItems;
  } else if (rawKind === "timeline") {
    const rawLanes = Array.isArray(obj.timelineLanes) ? obj.timelineLanes : [];
    const timelineLanes: LearnTimelineLane[] = rawLanes
      .slice(0, 6)
      .map((l, i) => {
        const item = l as Record<string, unknown>;
        const startPct = Number.isFinite(Number(item?.startPct))
          ? Math.max(0, Math.min(90, Number(item.startPct)))
          : 0;
        const widthPct = Number.isFinite(Number(item?.widthPct))
          ? Math.max(8, Math.min(100, Number(item.widthPct)))
          : 40;
        return {
          id: safeId(item?.id, `t_${i}`),
          label: safeStr(item?.label, 24),
          startPct,
          widthPct,
          valueText: safeStr(item?.valueText, 24),
          tone: safeTone(item?.tone, "accent")
        };
      })
      .filter((l) => l.label);
    if (timelineLanes.length < 2) {
      throw new Error("timeline 图解至少需要 2 条泳道（timelineLanes）。");
    }
    base.timelineLanes = timelineLanes;
    const mk = obj.timelineMarker as Record<string, unknown> | undefined;
    if (mk && Number.isFinite(Number(mk.pct))) {
      base.timelineMarker = {
        pct: Math.max(10, Math.min(95, Number(mk.pct))),
        label: safeStr(mk.label, 24) || "阈值线"
      };
    }
  }

  return base;
}

export function parseGeneratedLearnLabJson(
  rawText: string,
  questionId: string
): LearnLabSpec {
  return parseGeneratedLearnLabJsonInternal(rawText, questionId, 0);
}

function stripFrontmatter(md: string): string {
  const s = String(md ?? "");
  if (s.startsWith("---")) {
    const end = s.indexOf("\n---", 3);
    if (end !== -1) return s.slice(end + 4).trim();
  }
  return s.trim();
}

function baseFileName(p: string): string {
  return p.split(/[/\\]/).pop() ?? p;
}

function deriveCareerOsRoot(questionBankPath: string): string {
  const norm = normalizePath(questionBankPath);
  const idx = norm.indexOf("/05-面试题库/");
  if (idx !== -1) return norm.slice(0, idx);
  const parts = norm.split("/");
  if (parts.length >= 2) return parts.slice(0, -2).join("/");
  return "";
}

function extractHeadingExcerpt(body: string, heading: string | undefined, maxLen: number): string {
  if (!heading) return body.slice(0, maxLen).trim();
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = body.match(new RegExp(`^#{1,6}\\s+.*${escaped}.*$`, "m"));
  if (m && typeof m.index === "number") {
    return body.slice(m.index, m.index + maxLen).trim();
  }
  return body.slice(0, maxLen).trim();
}

export async function collectLearnVaultContext(
  app: App,
  settings: CareerDrillSettings,
  question: DrillQuestion,
  guide: SpokenGuideEntry | null,
  diagnostic: DiagnosticRescueEntry | null
): Promise<LearnVaultContext> {
  const sourceDocs: string[] = [];
  const pushDoc = (name: string) => {
    const clean = safeStr(name, 80);
    if (clean && !sourceDocs.includes(clean) && sourceDocs.length < 6) {
      sourceDocs.push(clean);
    }
  };

  const anchorText = (question.anchor ?? "").trim();
  if (anchorText) {
    pushDoc("00-高频面试刷题总表.md");
  }
  if (guide?.sourceFile && guide.sourceFile !== "summary-only") {
    pushDoc(baseFileName(guide.sourceFile));
  }
  if (diagnostic && (diagnostic.lossReason || diagnostic.p7Rewrite)) {
    pushDoc("00-个人20次作答深度诊断与急救手册.md");
  }

  let conceptNoteTitle: string | undefined;
  let conceptNoteExcerpt: string | undefined;
  let detailNoteTitle: string | undefined;
  let detailNoteExcerpt: string | undefined;

  const adapter = app?.vault?.adapter;
  const careerOsRoot = deriveCareerOsRoot(settings.questionBankPath);
  const qidRegex = new RegExp(`\\b${question.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);

  // 1. Auto-match dedicated concept card in 10-概念与经验知识网/ (READ-ONLY)
  if (adapter && careerOsRoot) {
    try {
      const conceptDir = normalizePath(`${careerOsRoot}/10-概念与经验知识网`);
      if (await adapter.exists(conceptDir)) {
        const listed = await adapter.list(conceptDir);
        const candidates = (listed.files ?? []).filter((f) => {
          if (!f.endsWith(".md")) return false;
          const b = baseFileName(f);
          return !b.startsWith("_模板") && !b.startsWith("00-知识网络总索引");
        });
        for (const filePath of candidates) {
          try {
            const raw = await adapter.read(filePath);
            if (qidRegex.test(raw)) {
              conceptNoteTitle = baseFileName(filePath);
              conceptNoteExcerpt = stripFrontmatter(raw).slice(0, 2200).trim();
              pushDoc(conceptNoteTitle);
              break;
            }
          } catch {
            // skip unreadable file
          }
        }
      }
    } catch {
      // missing folder is completely fine
    }
  }

  // 2. Read detailLink note if configured (READ-ONLY)
  if (adapter && question.detailLink) {
    try {
      const linkName = question.detailLink.replace(/\.md$/i, "").trim();
      let detailPath: string | null = null;
      const metaCache = (app as unknown as {
        metadataCache?: {
          getFirstLinkpathDest?: (lp: string, src: string) => { path: string } | null;
        };
      })?.metadataCache;
      if (metaCache?.getFirstLinkpathDest) {
        const dest = metaCache.getFirstLinkpathDest(linkName, settings.questionBankPath);
        if (dest?.path) detailPath = normalizePath(dest.path);
      }
      if (!detailPath && careerOsRoot) {
        const fallbacks = [
          `${careerOsRoot}/05-面试题库/${linkName}.md`,
          `${careerOsRoot}/08-顶尖测开知识体系/${linkName}.md`,
          `${careerOsRoot}/10-概念与经验知识网/${linkName}.md`
        ];
        for (const cand of fallbacks) {
          const normCand = normalizePath(cand);
          if (await adapter.exists(normCand)) {
            detailPath = normCand;
            break;
          }
        }
      }
      if (detailPath && baseFileName(detailPath) !== conceptNoteTitle) {
        const raw = await adapter.read(detailPath);
        const body = stripFrontmatter(raw);
        const maxDetail = conceptNoteExcerpt ? 1200 : 1800;
        detailNoteTitle = baseFileName(detailPath);
        detailNoteExcerpt = extractHeadingExcerpt(body, question.detailHeading, maxDetail);
        pushDoc(detailNoteTitle);
      }
    } catch {
      // missing detail note is completely fine
    }
  }

  return {
    anchorText: anchorText || undefined,
    guide,
    diagnostic,
    conceptNoteTitle,
    conceptNoteExcerpt,
    detailNoteTitle,
    detailNoteExcerpt,
    sourceDocs
  };
}

function isVaultContext(
  v: SpokenGuideEntry | LearnVaultContext | null | undefined
): v is LearnVaultContext {
  return Boolean(v && typeof v === "object" && "sourceDocs" in v && Array.isArray(v.sourceDocs));
}

export function buildLearnLabPrompt(
  question: DrillQuestion,
  guideOrContext?: SpokenGuideEntry | LearnVaultContext | null
): string {
  const ctx: LearnVaultContext = isVaultContext(guideOrContext)
    ? guideOrContext
    : {
        anchorText: question.anchor || undefined,
        guide: guideOrContext ?? null,
        sourceDocs: []
      };
  const guide = ctx.guide ?? null;

  const refBlocks: string[] = [];
  if (ctx.anchorText) {
    refBlocks.push(`【1. 题库标准得分锚点（务必完整覆盖）】\n${ctx.anchorText}`);
  }
  if (ctx.conceptNoteTitle && ctx.conceptNoteExcerpt) {
    refBlocks.push(`【2. OB 专属概念卡：${ctx.conceptNoteTitle}】\n${ctx.conceptNoteExcerpt}`);
  }
  if (guide) {
    const gLines: string[] = [];
    if (guide.oneLiner) gLines.push(`一句话口诀：${guide.oneLiner}`);
    if (guide.coreConclusion) gLines.push(`核心结论：${guide.coreConclusion}`);
    if (guide.actionHooks?.length) gLines.push(`动作抓手：\n- ${guide.actionHooks.join("\n- ")}`);
    if (guide.pitfallGuard) gLines.push(`避坑提醒：${guide.pitfallGuard}`);
    if (guide.pitfallBoundary?.length) gLines.push(`诚实边界：\n- ${guide.pitfallBoundary.join("\n- ")}`);
    if (guide.ammoHint) gLines.push(`项目弹药提示：${guide.ammoHint}`);
    if (guide.followUpDefenses?.length) {
      gLines.push(
        `高频追问防御：\n${guide.followUpDefenses
          .slice(0, 3)
          .map((d) => `- Q: ${d.question} | A: ${d.answer}`)
          .join("\n")}`
      );
    }
    if (gLines.length > 0) {
      refBlocks.push(`【3. 百题口语详答与避坑边界】\n${gLines.join("\n")}`);
    }
  }
  if (ctx.diagnostic && (ctx.diagnostic.lossReason || ctx.diagnostic.p7Rewrite)) {
    const dLines: string[] = [];
    if (ctx.diagnostic.lossReason) dLines.push(`历史丢分点：${ctx.diagnostic.lossReason}`);
    if (ctx.diagnostic.p7Rewrite) dLines.push(`P7 急救话术：${ctx.diagnostic.p7Rewrite}`);
    refBlocks.push(`【4. 个人作答诊断薄弱点（请重点讲透）】\n${dLines.join("\n")}`);
  }
  if (ctx.detailNoteTitle && ctx.detailNoteExcerpt) {
    refBlocks.push(`【5. 关联专题笔记：${ctx.detailNoteTitle}】\n${ctx.detailNoteExcerpt}`);
  }

  return [
    "你是一名擅长「把晦涩技术讲得初学者秒懂」的前端教学设计师。请为下面这道面试题设计一份「可视化原理图解 + 通俗讲解」JSON。",
    "严格只输出一个 JSON 对象（不要 Markdown 解释文字，不要 HTML，不要脚本）。",
    "",
    "【硬性事实 grounding 规则】",
    "1. 必须严格以「用户 OB 知识库参考资料」为第一事实源！",
    "2. 若参考资料明确列出 N 个方法 / 分类 / 条件 / 步骤（例如黑盒测试 6 大方法、死锁 4 大必要条件），图解节点（pipelineNodes / compareData.rows / layerItems）必须完整呈现全部 N 项，严禁为了凑 4 个而强行合并、删减或漏项！（最多支持 8 项，steps 最多 6 步）",
    "3. 优先保留参考资料中已核实的真实项目例子、顺口溜、常见误区与诚实边界；参考资料里标明「没做过」的内容绝不能吹成做过。",
    "",
    `题号：${question.id}`,
    `赛道：${question.track} | 难度：${question.level}`,
    `题目：${question.question}`,
    refBlocks.length > 0 ? `\n=== 用户 OB 知识库参考资料 ===\n${refBlocks.join("\n\n")}` : "",
    "",
    "JSON 字段契约（务必包含 schemaVersion: 2）：",
    "{",
    '  "schemaVersion": 2,',
    '  "title": "简短标题",',
    '  "analogy": "1-2 句生活化通俗类比，帮初学者秒懂（优先复用 OB 概念卡里的好比喻）",',
    '  "diagramKind": "pipeline" | "compare" | "layers" | "timeline",',
    '  "steps": [ // 2~6 步分步图解讲解，点击可切换高亮',
    '    { "id": "s1", "label": "① 简短标题", "caption": "1-2 句大白话图解说明", "highlightIds": ["n1"], "tone": "accent"|"ok"|"warn"|"error" }',
    "  ],",
    '  "keyFacts": [ // 2~6 个关键指标/速查点',
    '    { "label": "指标名", "value": "短值", "note": "补充", "tone": "accent"|"ok"|"warn"|"error" }',
    "  ],",
    '  "sections": [ // 2~6 个通俗易懂的核心知识点精讲块',
    '    { "heading": "小标题", "badge": "标签", "body": "清晰连贯的解释段落", "bullets": ["要点1", "要点2"] }',
    "  ],",
    '  "interviewTips": ["面试答题技巧1", "面试答题技巧2"],',
    '  // 按 diagramKind 填对应结构之一（最多支持 8 项，不要漏项！）：',
    '  "pipelineNodes": [{ "id": "n1", "title": "节点名", "sub": "短说明", "tone": "accent" }],',
    '  "compareData": { "leftTitle": "A", "rightTitle": "B", "rows": [{ "id": "r1", "aspect": "维度", "left": "A表现", "right": "B表现" }] },',
    '  "layerItems": [{ "id": "l1", "title": "层名", "sub": "作用", "tag": "重点", "tone": "accent" }],',
    '  "timelineLanes": [{ "id": "t1", "label": "泳道", "startPct": 0, "widthPct": 40, "valueText": "5ms", "tone": "ok" }],',
    '  "timelineMarker": { "pct": 65, "label": "阈值线" }',
    "}"
  ]
    .filter(Boolean)
    .join("\n");
}

export async function generateLearnLabWithActiveEngine(
  settings: CareerDrillSettings,
  question: DrillQuestion,
  guideOrContext: SpokenGuideEntry | LearnVaultContext | null,
  vaultBasePath: string
): Promise<LearnLabSpec> {
  const prompt = buildLearnLabPrompt(question, guideOrContext);
  const attachSourceDocs = (spec: LearnLabSpec): LearnLabSpec => {
    if (isVaultContext(guideOrContext) && guideOrContext.sourceDocs.length > 0) {
      spec.sourceDocs = guideOrContext.sourceDocs;
    }
    return spec;
  };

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
        reject(new Error(`AGY CLI 生成原理图解超时（>${Math.round(timeoutMs / 1000)}s）。`));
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
          resolve(unwrapAgyLearnEnvelope(stdout));
        } catch (err) {
          reject(err);
        }
      });
    });
    return attachSourceDocs(parseGeneratedLearnLabJson(rawOut, question.id));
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
    return attachSourceDocs(parseGeneratedLearnLabJson(text, question.id));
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
  return attachSourceDocs(parseGeneratedLearnLabJson(content, question.id));
}
