import { App, normalizePath } from "obsidian";
import type { LearnLabSpec } from "./learnLabTypes";
import { parseGeneratedLearnLabJson } from "./learnLabGenerator";
import {
  formatMockReportMarkdown
} from "./mockInterview";
import { formatLocalDate, getMastery } from "./sm2";
import type {
  CareerDrillSettings,
  DrillAttempt,
  DrillQuestion,
  FactInboxStore,
  LearnProgressStore,
  MockInterviewReport,
  MockReportStore,
  PendingFact,
  ProgressStore,
  RubricOverrideStore
} from "./types";
import {
  formatWeeklyReportFilename,
  formatWeeklyReportMarkdown,
  type WeeklyReportData
} from "./weeklyReport";

const EMPTY_MOCK_REPORTS = (): MockReportStore => ({
  version: 1,
  updatedAt: new Date().toISOString(),
  reports: []
});

const EMPTY_OVERRIDES = (): RubricOverrideStore => ({
  version: 1,
  updatedAt: new Date().toISOString(),
  rules: []
});

const EMPTY_PROGRESS = (): ProgressStore => ({
  version: 1,
  updatedAt: new Date().toISOString(),
  items: {}
});

const EMPTY_INBOX = (): FactInboxStore => ({
  version: 1,
  updatedAt: new Date().toISOString(),
  items: []
});

async function ensureFolder(app: App, folderPath: string): Promise<void> {
  const norm = normalizePath(folderPath);
  if (!norm || norm === ".") return;
  const parts = norm.split("/").filter(Boolean);
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    if (!(await app.vault.adapter.exists(current))) {
      await app.vault.adapter.mkdir(current);
    }
  }
}

export async function loadProgressStore(
  app: App,
  settings: CareerDrillSettings
): Promise<ProgressStore> {
  const filePath = normalizePath(`${settings.dataFolder}/progress.json`);
  try {
    if (!(await app.vault.adapter.exists(filePath))) {
      return EMPTY_PROGRESS();
    }
    const raw = await app.vault.adapter.read(filePath);
    const parsed = JSON.parse(raw) as ProgressStore;
    if (!parsed || typeof parsed.items !== "object") return EMPTY_PROGRESS();
    return parsed;
  } catch {
    return EMPTY_PROGRESS();
  }
}

export async function saveProgressStore(
  app: App,
  settings: CareerDrillSettings,
  store: ProgressStore
): Promise<void> {
  await ensureFolder(app, settings.dataFolder);
  store.updatedAt = new Date().toISOString();
  const filePath = normalizePath(`${settings.dataFolder}/progress.json`);
  await app.vault.adapter.write(filePath, JSON.stringify(store, null, 2));
}

export async function loadFactInbox(
  app: App,
  settings: CareerDrillSettings
): Promise<FactInboxStore> {
  const filePath = normalizePath(`${settings.dataFolder}/fact-inbox.json`);
  try {
    if (!(await app.vault.adapter.exists(filePath))) {
      return EMPTY_INBOX();
    }
    const raw = await app.vault.adapter.read(filePath);
    const parsed = JSON.parse(raw) as FactInboxStore;
    if (!parsed || !Array.isArray(parsed.items)) return EMPTY_INBOX();
    return parsed;
  } catch {
    return EMPTY_INBOX();
  }
}

export async function saveFactInbox(
  app: App,
  settings: CareerDrillSettings,
  store: FactInboxStore
): Promise<void> {
  await ensureFolder(app, settings.dataFolder);
  store.updatedAt = new Date().toISOString();
  const filePath = normalizePath(`${settings.dataFolder}/fact-inbox.json`);
  await app.vault.adapter.write(filePath, JSON.stringify(store, null, 2));
}

export async function loadRubricOverrides(
  app: App,
  settings: CareerDrillSettings
): Promise<RubricOverrideStore> {
  const filePath = normalizePath(`${settings.dataFolder}/rubric-overrides.json`);
  try {
    if (!(await app.vault.adapter.exists(filePath))) {
      return EMPTY_OVERRIDES();
    }
    const raw = await app.vault.adapter.read(filePath);
    const parsed = JSON.parse(raw) as RubricOverrideStore;
    if (!parsed || !Array.isArray(parsed.rules)) return EMPTY_OVERRIDES();
    return parsed;
  } catch {
    return EMPTY_OVERRIDES();
  }
}

export async function saveRubricOverrides(
  app: App,
  settings: CareerDrillSettings,
  store: RubricOverrideStore
): Promise<void> {
  await ensureFolder(app, settings.dataFolder);
  store.updatedAt = new Date().toISOString();
  const filePath = normalizePath(`${settings.dataFolder}/rubric-overrides.json`);
  await app.vault.adapter.write(filePath, JSON.stringify(store, null, 2));
}

export async function loadMockReports(
  app: App,
  settings: CareerDrillSettings
): Promise<MockReportStore> {
  const filePath = normalizePath(`${settings.dataFolder}/mock-reports.json`);
  try {
    if (!(await app.vault.adapter.exists(filePath))) {
      return EMPTY_MOCK_REPORTS();
    }
    const raw = await app.vault.adapter.read(filePath);
    const parsed = JSON.parse(raw) as MockReportStore;
    if (!parsed || !Array.isArray(parsed.reports)) return EMPTY_MOCK_REPORTS();
    return parsed;
  } catch {
    return EMPTY_MOCK_REPORTS();
  }
}

export async function saveMockReports(
  app: App,
  settings: CareerDrillSettings,
  store: MockReportStore
): Promise<void> {
  await ensureFolder(app, settings.dataFolder);
  store.updatedAt = new Date().toISOString();
  const filePath = normalizePath(`${settings.dataFolder}/mock-reports.json`);
  await app.vault.adapter.write(filePath, JSON.stringify(store, null, 2));
}

export async function saveMockReportMarkdown(
  app: App,
  settings: CareerDrillSettings,
  report: MockInterviewReport
): Promise<string> {
  const outPath = normalizePath(report.markdownPath);
  const parent = outPath.split("/").slice(0, -1).join("/");
  if (parent) await ensureFolder(app, parent);
  await app.vault.adapter.write(outPath, formatMockReportMarkdown(report));
  return outPath;
}

export async function exportWeeklyReportMarkdown(
  app: App,
  settings: CareerDrillSettings,
  report: WeeklyReportData
): Promise<string> {
  await ensureFolder(app, settings.dataFolder);
  const filename = formatWeeklyReportFilename(report.reportDate);
  const outPath = normalizePath(`${settings.dataFolder}/${filename}`);
  await app.vault.adapter.write(outPath, formatWeeklyReportMarkdown(report));
  return outPath;
}

export async function approveFactToPool(
  app: App,
  settings: CareerDrillSettings,
  fact: PendingFact
): Promise<void> {
  const target = normalizePath(settings.factPoolPath);
  const dateStr = formatLocalDate(new Date());
  const block = [
    "",
    `### [${dateStr}] · ${fact.category}（来源：\`career-drill\` / \`${fact.questionId}\`）`,
    `- **触发题目**：${fact.questionText}`,
    `- **口述原话（未篡改）**：`,
    `  > ${fact.quote.replace(/\r?\n/g, "\n  > ")}`,
    `- **一句话事实提炼**：${fact.summary}`,
    `- **建议归属文档**：\`${fact.suggested_target}\``,
    ""
  ].join("\n");

  const exists = await app.vault.adapter.exists(target);
  if (exists) {
    const prev = await app.vault.adapter.read(target);
    await app.vault.adapter.write(target, prev.trimEnd() + "\n" + block);
  } else {
    const parent = target.split("/").slice(0, -1).join("/");
    if (parent) await ensureFolder(app, parent);
    await app.vault.adapter.write(
      target,
      `# 原话与细节采集池\n\n> 由 career-drill 插件受控追加。\n${block}`
    );
  }
}

export function formatDailyLogEntry(
  question: DrillQuestion,
  attempt: DrillAttempt
): string {
  const dt = new Date(attempt.timestamp);
  const hh = Number.isNaN(dt.getTime())
    ? "--"
    : String(dt.getHours()).padStart(2, "0");
  const mm = Number.isNaN(dt.getMinutes())
    ? "--"
    : String(dt.getMinutes()).padStart(2, "0");
  const badge =
    attempt.verdict === "green"
      ? "🟢"
      : attempt.verdict === "yellow"
      ? "🟡"
      : "🔴";
  const roundLabel = attempt.isFollowUp ? " · 连环追问" : "";
  const dur =
    typeof attempt.durationSec === "number"
      ? ` · ${attempt.durationSec.toFixed(1)}s`
      : "";

  const lines: string[] = [
    "",
    `### ${hh}:${mm} · \`${question.id}\`${roundLabel} — ${badge} **${attempt.score}/10**`,
    `> **题目**：${
      attempt.isFollowUp && attempt.followUpQuestion
        ? attempt.followUpQuestion
        : question.question
    }`,
    `> **元信息**：${question.track} · ${question.level} · 引擎 \`${attempt.engine}\`${dur}${
      question.detailLink ? ` · [[${question.detailLink}\\|查看详答]]` : ""
    }`,
    "",
    "**我的作答（原话保留）**：",
    ...attempt.userAnswer
      .trim()
      .split(/\r?\n/)
      .map((l) => `> ${l}`),
    "",
    `**总评**：${attempt.summary}`
  ];

  if (attempt.hitPoints && attempt.hitPoints.length > 0) {
    lines.push("", "**✅ 命中得分点**：");
    attempt.hitPoints.forEach((p) => lines.push(`- ${p}`));
  }
  if (attempt.missingPoints.length > 0) {
    lines.push("", "**❗ 遗漏关键点（扣分项）**：");
    attempt.missingPoints.forEach((p) => lines.push(`- ${p}`));
  }
  if (attempt.bonusReminders && attempt.bonusReminders.length > 0) {
    lines.push("", "**💡 提分提醒区（不扣分 · 仅了解）**：");
    attempt.bonusReminders.forEach((b) => {
      const note = b.user_note ? `（你的备注：${b.user_note}）` : "";
      const tip = b.tip ? ` — *${b.tip}*` : "";
      lines.push(`- **${b.point}**${note}${tip}`);
    });
  }
  if (attempt.redFlags.length > 0) {
    lines.push("", "**⚠️ 表达雷区**：");
    attempt.redFlags.forEach((p) => lines.push(`- ${p}`));
  }
  if (attempt.corrections && attempt.corrections.length > 0) {
    lines.push("", "**✍️ 逐句纠错替换**：");
    attempt.corrections.forEach((c) => {
      const oldTxt = c.original ? `~~${c.original}~~ → ` : "";
      const reasonTxt = c.reason ? ` *(${c.reason})*` : "";
      lines.push(`- ${oldTxt}**${c.improved}**${reasonTxt}`);
    });
  }
  if (attempt.idealZh) {
    lines.push(
      "",
      "> [!success]- P6/P7 标杆答法（中文）",
      ...attempt.idealZh.split(/\r?\n/).map((l) => `> ${l}`)
    );
  }
  if (attempt.idealEn) {
    lines.push(
      "",
      "> [!info]- 外企 L2 英文版",
      ...attempt.idealEn.split(/\r?\n/).map((l) => `> ${l}`)
    );
  }
  lines.push("", "---", "");
  return lines.join("\n");
}

export async function appendDailyLogMarkdown(
  app: App,
  settings: CareerDrillSettings,
  question: DrillQuestion,
  attempt: DrillAttempt
): Promise<string> {
  const dt = new Date(attempt.timestamp);
  const day = Number.isNaN(dt.getTime())
    ? formatLocalDate(new Date())
    : formatLocalDate(dt);
  const logDir = normalizePath(`${settings.dataFolder}/练习日志`);
  await ensureFolder(app, settings.dataFolder);
  await ensureFolder(app, logDir);
  const filePath = normalizePath(`${logDir}/${day}.md`);
  const entry = formatDailyLogEntry(question, attempt);

  if (await app.vault.adapter.exists(filePath)) {
    const prev = await app.vault.adapter.read(filePath);
    await app.vault.adapter.write(filePath, prev.trimEnd() + "\n" + entry);
  } else {
    const header = [
      "---",
      `title: 面试精练日志 · ${day}`,
      `date: ${day}`,
      "tags:",
      "  - 职业OS",
      "  - career-drill",
      "  - 练习日志",
      "---",
      "",
      `# 面试精练日志 · ${day}`,
      "",
      "> 本文件由 `career-drill` 插件自动追加，完整记录当日作答原话、评分、纠错与标杆答法；**源题库保持 100% 只读不受影响**。",
      ""
    ].join("\n");
    await app.vault.adapter.write(filePath, header + entry);
  }
  return filePath;
}

export async function syncDashboardMarkdown(
  app: App,
  settings: CareerDrillSettings,
  questions: DrillQuestion[],
  store: ProgressStore
): Promise<string> {
  await ensureFolder(app, settings.dataFolder);
  const today = formatLocalDate(new Date());
  const items = store.items;

  let green = 0;
  let yellow = 0;
  let red = 0;
  let unseen = 0;
  let dueToday = 0;
  let practicedSum = 0;
  let practicedCount = 0;
  let totalAttempts = 0;

  const sectionStats = new Map<
    string,
    { total: number; done: number; green: number; scoreSum: number }
  >();

  for (const q of questions) {
    const m = getMastery(items, q.id);
    const p = items[q.id];
    if (m === "green") green++;
    else if (m === "yellow") yellow++;
    else if (m === "red") red++;
    else unseen++;

    if (p && p.nextReviewDate <= today) dueToday++;
    if (p && p.attemptsCount > 0) {
      practicedSum += p.lastScore;
      practicedCount++;
      totalAttempts += p.attemptsCount;
    }

    const st = sectionStats.get(q.section) ?? {
      total: 0,
      done: 0,
      green: 0,
      scoreSum: 0
    };
    st.total++;
    if (p && p.attemptsCount > 0) {
      st.done++;
      st.scoreSum += p.lastScore;
      if (m === "green") st.green++;
    }
    sectionStats.set(q.section, st);
  }

  const avgText =
    practicedCount > 0 ? (practicedSum / practicedCount).toFixed(1) : "—";

  const lines: string[] = [
    "---",
    "title: 刷题准确率看板（自动生成 · 请勿手动改）",
    `updated: ${today}`,
    "tags:",
    "  - 职业OS",
    "  - career-drill",
    "  - 刷题统计",
    "---",
    "",
    "# 刷题准确率看板（`career-drill` 自动同步）",
    "",
    `> 最后更新：\`${new Date().toLocaleString("zh-CN")}\` ｜ **题库源保持只读**，本文件由插件从 \`progress.json\` 自动重绘。`,
    "",
    "## 一、总体进度",
    "",
    "| 指标 | 数值 |",
    "|---|---|",
    `| 题库总数 | **${questions.length}** |`,
    `| 已刷题数 / 总作答次数 | **${practicedCount}** / ${totalAttempts} |`,
    `| 🟢 掌握（≥8 分） | **${green}** |`,
    `| 🟡 待稳固（6–7 分） | **${yellow}** |`,
    `| 🔴 错题重点（≤5 分） | **${red}** |`,
    `| ⬜ 未刷 | ${unseen} |`,
    `| 当前最近均分 | **${avgText} / 10** |`,
    `| 今日到期复刷 | **${dueToday}** |`,
    "",
    "## 二、分模块准确率",
    "",
    "| 模块 | 进度 | 🟢 掌握率 | 最近均分 |",
    "|---|---|---|---|"
  ];

  for (const [sec, st] of sectionStats.entries()) {
    const rate =
      st.done > 0 ? `${Math.round((st.green / st.done) * 100)}%` : "—";
    const avg = st.done > 0 ? (st.scoreSum / st.done).toFixed(1) : "—";
    lines.push(
      `| ${sec.replace(/\|/g, "\\|")} | ${st.done}/${st.total} | ${rate} | ${avg} |`
    );
  }

  const dueRows = questions
    .filter((q) => items[q.id] && items[q.id].nextReviewDate <= today)
    .sort((a, b) => items[a.id].lastScore - items[b.id].lastScore)
    .slice(0, 20);

  lines.push("", "## 三、今日到期复刷 / 高危错题", "");
  if (dueRows.length === 0) {
    lines.push("- *今日暂无到期错题，可在 `career-drill` 插件直接刷未练新题！*");
  } else {
    lines.push("| ID | 状态 | 最近分 | 下次复习 | 题目 |", "|---|---|---|---|---|");
    for (const q of dueRows) {
      const p = items[q.id];
      const badge =
        p.mastery === "red"
          ? "🔴"
          : p.mastery === "yellow"
          ? "🟡"
          : "🟢";
      lines.push(
        `| \`${q.id}\` | ${badge} | ${p.lastScore}/10 | ${p.nextReviewDate} | ${q.question.replace(/\|/g, "\\|")} |`
      );
    }
  }

  const outPath = normalizePath(`${settings.dataFolder}/刷题准确率看板.md`);
  await app.vault.adapter.write(outPath, lines.join("\n") + "\n");
  return outPath;
}

const EMPTY_LEARN_PROGRESS = (): LearnProgressStore => ({
  version: 1,
  updatedAt: new Date().toISOString(),
  items: {}
});

export async function loadLearnProgressStore(
  app: App,
  settings: CareerDrillSettings
): Promise<LearnProgressStore> {
  const filePath = normalizePath(`${settings.dataFolder}/learn-progress.json`);
  try {
    if (!(await app.vault.adapter.exists(filePath))) {
      return EMPTY_LEARN_PROGRESS();
    }
    const raw = await app.vault.adapter.read(filePath);
    const parsed = JSON.parse(raw) as LearnProgressStore;
    if (!parsed || typeof parsed.items !== "object") {
      return EMPTY_LEARN_PROGRESS();
    }
    return parsed;
  } catch {
    return EMPTY_LEARN_PROGRESS();
  }
}

export async function saveLearnProgressStore(
  app: App,
  settings: CareerDrillSettings,
  store: LearnProgressStore
): Promise<void> {
  await ensureFolder(app, settings.dataFolder);
  store.updatedAt = new Date().toISOString();
  const filePath = normalizePath(`${settings.dataFolder}/learn-progress.json`);
  await app.vault.adapter.write(filePath, JSON.stringify(store, null, 2));
}

export async function loadCachedLearnLabs(
  app: App,
  settings: CareerDrillSettings
): Promise<Record<string, LearnLabSpec>> {
  const folder = normalizePath(`${settings.dataFolder}/learn-labs`);
  const out: Record<string, LearnLabSpec> = {};
  try {
    if (!(await app.vault.adapter.exists(folder))) return out;
    const listed = await app.vault.adapter.list(folder);
    for (const filePath of listed.files ?? []) {
      if (!filePath.endsWith(".json")) continue;
      const base = filePath.split(/[/\\]/).pop() ?? "";
      const qid = base.replace(/\.json$/i, "");
      if (!/^Q-\d{3,}$/.test(qid)) continue;
      try {
        const raw = await app.vault.adapter.read(filePath);
        out[qid] = parseGeneratedLearnLabJson(raw, qid);
      } catch {
        // skip corrupted cache file safely
      }
    }
  } catch {
    return out;
  }
  return out;
}

export async function saveCachedLearnLab(
  app: App,
  settings: CareerDrillSettings,
  spec: LearnLabSpec
): Promise<void> {
  const folder = normalizePath(`${settings.dataFolder}/learn-labs`);
  await ensureFolder(app, folder);
  const safeId = spec.questionId.replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeId) return;
  const filePath = normalizePath(`${folder}/${safeId}.json`);
  await app.vault.adapter.write(filePath, JSON.stringify(spec, null, 2));
}
