import { addDays, formatLocalDate, getMastery, scoreToMastery } from "./sm2";
import type { DrillAttempt, DrillQuestion, Mastery, ProgressStore } from "./types";

export interface WeeklyQuestionChange {
  questionId: string;
  question: string;
  track: string;
  beforeScore: number;
  afterScore: number;
  delta: number;
  attemptsInWindow: number;
}

export interface WeeklyReviewItem {
  questionId: string;
  question: string;
  track: string;
  mastery: Mastery;
  lastScore: number;
  avgScore: number;
  attemptsCount: number;
  nextReviewDate: string;
  isDue: boolean;
}

export interface WeeklyRedFlagAgg {
  flag: string;
  count: number;
  questionIds: string[];
}

export interface WeeklyDayBucket {
  date: string;
  label: string;
  count: number;
  avgScore: number | null;
}

export interface WeeklyReportData {
  reportDate: string;
  dateRangeStart: string;
  dateRangeEnd: string;
  totalQuestionsInBank: number;
  coveredQuestionsTotal: number;
  coveragePct: number;
  totalAttemptsInWeek: number;
  distinctQuestionsInWeek: number;
  avgScoreInWeek: number | null;
  masteryNow: { green: number; yellow: number; red: number; unseen: number };
  masteryBefore: { green: number; yellow: number; red: number; unseen: number };
  masteryDelta: { green: number; yellow: number; red: number; unseen: number };
  verdictCountsInWeek: { green: number; yellow: number; red: number };
  dailyBuckets: WeeklyDayBucket[];
  fastestImproved: WeeklyQuestionChange[];
  needsReviewTop: WeeklyReviewItem[];
  redFlagAgg: WeeklyRedFlagAgg[];
  nextWeekPlan: string[];
}

function getLocalDateKey(iso: string): string | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return formatLocalDate(dt);
}

function normalizeFlagKey(flag: string): string {
  return flag
    .trim()
    .toLowerCase()
    .replace(/[，。；：、！？,.!?;:（）()\[\]"'“”‘’]/g, "")
    .replace(/\s+/g, "");
}

export function formatWeeklyReportFilename(reportDate: string): string {
  return `刷题周报-${reportDate}.md`;
}

export function buildWeeklyReport(
  store: ProgressStore,
  questions: DrillQuestion[],
  now: Date = new Date()
): WeeklyReportData {
  const reportDate = formatLocalDate(now);
  const dateRangeStart = addDays(reportDate, -6);
  const dateRangeEnd = reportDate;
  const qMap = new Map<string, DrillQuestion>();
  for (const q of questions) qMap.set(q.id, q);

  const dayScores = new Map<string, number[]>();
  const dayKeys: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const dk = addDays(reportDate, -i);
    dayKeys.push(dk);
    dayScores.set(dk, []);
  }

  let totalAttemptsInWeek = 0;
  let scoreSumInWeek = 0;
  const distinctWeekIds = new Set<string>();
  const verdictCountsInWeek = { green: 0, yellow: 0, red: 0 };

  const masteryNow = { green: 0, yellow: 0, red: 0, unseen: 0 };
  const masteryBefore = { green: 0, yellow: 0, red: 0, unseen: 0 };

  const improvedList: WeeklyQuestionChange[] = [];
  const flagMap = new Map<string, { display: string; count: number; qids: Set<string> }>();

  // Evaluate mastery deltas across the real bank
  for (const q of questions) {
    const prog = store.items[q.id];
    const nowM = getMastery(store.items, q.id);
    masteryNow[nowM]++;

    if (!prog || !Array.isArray(prog.history) || prog.history.length === 0) {
      masteryBefore.unseen++;
      continue;
    }

    const sorted = [...prog.history].sort((a, b) =>
      String(a.timestamp).localeCompare(String(b.timestamp))
    );
    const beforeAttempts = sorted.filter((h) => {
      const k = getLocalDateKey(h.timestamp);
      return k !== null && k < dateRangeStart;
    });
    if (beforeAttempts.length === 0) {
      masteryBefore.unseen++;
    } else {
      const lastBefore = beforeAttempts[beforeAttempts.length - 1];
      masteryBefore[scoreToMastery(lastBefore.score)]++;
    }
  }

  // Aggregate weekly attempts across ALL progress items (including custom cards)
  for (const [qId, prog] of Object.entries(store.items ?? {})) {
    if (!prog || !Array.isArray(prog.history) || prog.history.length === 0) continue;
    const sorted = [...prog.history].sort((a, b) =>
      String(a.timestamp).localeCompare(String(b.timestamp))
    );

    const beforeAttempts: DrillAttempt[] = [];
    const weekAttempts: DrillAttempt[] = [];
    for (const h of sorted) {
      const dk = getLocalDateKey(h.timestamp);
      if (!dk) continue;
      if (dk < dateRangeStart) {
        beforeAttempts.push(h);
      } else if (dk >= dateRangeStart && dk <= dateRangeEnd) {
        weekAttempts.push(h);
      }
    }

    if (weekAttempts.length === 0) continue;
    distinctWeekIds.add(qId);

    for (const h of weekAttempts) {
      totalAttemptsInWeek++;
      scoreSumInWeek += h.score;
      if (h.verdict === "green") verdictCountsInWeek.green++;
      else if (h.verdict === "yellow") verdictCountsInWeek.yellow++;
      else verdictCountsInWeek.red++;

      const dk = getLocalDateKey(h.timestamp);
      if (dk && dayScores.has(dk)) {
        dayScores.get(dk)!.push(h.score);
      }

      for (const rf of h.redFlags ?? []) {
        const cleaned = String(rf ?? "").trim();
        if (!cleaned) continue;
        const key = normalizeFlagKey(cleaned) || cleaned;
        const entry = flagMap.get(key) ?? {
          display: cleaned,
          count: 0,
          qids: new Set<string>()
        };
        entry.count++;
        entry.qids.add(qId);
        flagMap.set(key, entry);
      }
    }

    const q = qMap.get(qId);
    const baselineScore =
      beforeAttempts.length > 0
        ? beforeAttempts[beforeAttempts.length - 1].score
        : weekAttempts.length >= 2
        ? weekAttempts[0].score
        : null;
    const afterScore = weekAttempts[weekAttempts.length - 1].score;

    if (baselineScore !== null && afterScore > baselineScore) {
      improvedList.push({
        questionId: qId,
        question: q?.question ?? weekAttempts[weekAttempts.length - 1].followUpQuestion ?? qId,
        track: q?.track ?? "自定义",
        beforeScore: baselineScore,
        afterScore,
        delta: afterScore - baselineScore,
        attemptsInWindow: weekAttempts.length
      });
    }
  }

  improvedList.sort(
    (a, b) => b.delta - a.delta || b.afterScore - a.afterScore || a.questionId.localeCompare(b.questionId)
  );

  // Needs review Top questions (prioritize red, then yellow, overdue first, lowest score first)
  const needsReviewTop: WeeklyReviewItem[] = [];
  for (const q of questions) {
    const prog = store.items[q.id];
    if (!prog || prog.attemptsCount <= 0) continue;
    const m = getMastery(store.items, q.id);
    if (m === "red" || m === "yellow" || prog.nextReviewDate <= reportDate) {
      needsReviewTop.push({
        questionId: q.id,
        question: q.question,
        track: q.track,
        mastery: m,
        lastScore: prog.lastScore,
        avgScore: prog.avgScore,
        attemptsCount: prog.attemptsCount,
        nextReviewDate: prog.nextReviewDate,
        isDue: prog.nextReviewDate <= reportDate
      });
    }
  }

  needsReviewTop.sort((a, b) => {
    const rank = (m: Mastery) => (m === "red" ? 0 : m === "yellow" ? 1 : 2);
    if (rank(a.mastery) !== rank(b.mastery)) return rank(a.mastery) - rank(b.mastery);
    if (a.lastScore !== b.lastScore) return a.lastScore - b.lastScore;
    if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
    if (b.attemptsCount !== a.attemptsCount) return b.attemptsCount - a.attemptsCount;
    return a.questionId.localeCompare(b.questionId);
  });

  const redFlagAgg: WeeklyRedFlagAgg[] = Array.from(flagMap.values())
    .map((entry) => ({
      flag: entry.display,
      count: entry.count,
      questionIds: Array.from(entry.qids).sort()
    }))
    .sort((a, b) => b.count - a.count || a.flag.localeCompare(b.flag))
    .slice(0, 10);

  const coveredQuestionsTotal =
    masteryNow.green + masteryNow.yellow + masteryNow.red;
  const totalQuestionsInBank = questions.length;
  const coveragePct =
    totalQuestionsInBank > 0
      ? Math.round((coveredQuestionsTotal / totalQuestionsInBank) * 100)
      : 0;

  const dailyBuckets: WeeklyDayBucket[] = dayKeys.map((dk) => {
    const arr = dayScores.get(dk) ?? [];
    const avg =
      arr.length > 0
        ? Number((arr.reduce((acc, s) => acc + s, 0) / arr.length).toFixed(1))
        : null;
    return {
      date: dk,
      label: dk.slice(5),
      count: arr.length,
      avgScore: avg
    };
  });

  const masteryDelta = {
    green: masteryNow.green - masteryBefore.green,
    yellow: masteryNow.yellow - masteryBefore.yellow,
    red: masteryNow.red - masteryBefore.red,
    unseen: masteryNow.unseen - masteryBefore.unseen
  };

  // Next week action plan grounded in actual weekly data
  const nextWeekPlan: string[] = [];
  const topReds = needsReviewTop.filter((r) => r.mastery === "red").slice(0, 5);
  if (topReds.length > 0) {
    nextWeekPlan.push(
      `先用「红题攻坚」专卷清空红题（当前共 ${masteryNow.red} 题），优先拿下：${topReds
        .map((r) => `${r.questionId}（${r.lastScore}分）`)
        .join("、")}。`
    );
  } else if (masteryNow.yellow > 0) {
    nextWeekPlan.push(
      `本周已无红题！下一步把 ${masteryNow.yellow} 道黄题推升至 8 分稳过线。`
    );
  }
  const dueCount = needsReviewTop.filter((r) => r.isDue).length;
  if (dueCount > 0) {
    nextWeekPlan.push(
      `按 SM-2 调度清零 ${dueCount} 道到期复刷题，避免已掌握题出现遗忘回落。`
    );
  }
  if (masteryNow.unseen > 0) {
    const batchTarget = Math.min(10, masteryNow.unseen);
    nextWeekPlan.push(
      `推进未刷题覆盖率（当前 ${coveragePct}%，剩余 ${masteryNow.unseen} 题），建议下周新增至少 ${batchTarget} 道新题。`
    );
  }
  if (redFlagAgg.length > 0) {
    nextWeekPlan.push(
      `重点盯防高频表达雷区「${redFlagAgg[0].flag}」（本周触发 ${redFlagAgg[0].count} 次），作答前先展开「P7 口语框架速查」。`
    );
  }
  nextWeekPlan.push(
    topReds.length >= 3
      ? "周末安排 1 场「错题压力面（红题 Top 5 · 25 min）」+ 1 场主赛道模拟一面检验提分。"
      : "安排 2 场「模拟面试」（Track B / Track D / 广佛外企各选 1 场），固化 30 分钟整场节奏。"
  );

  return {
    reportDate,
    dateRangeStart,
    dateRangeEnd,
    totalQuestionsInBank,
    coveredQuestionsTotal,
    coveragePct,
    totalAttemptsInWeek,
    distinctQuestionsInWeek: distinctWeekIds.size,
    avgScoreInWeek:
      totalAttemptsInWeek > 0
        ? Number((scoreSumInWeek / totalAttemptsInWeek).toFixed(1))
        : null,
    masteryNow,
    masteryBefore,
    masteryDelta,
    verdictCountsInWeek,
    dailyBuckets,
    fastestImproved: improvedList.slice(0, 5),
    needsReviewTop: needsReviewTop.slice(0, 8),
    redFlagAgg,
    nextWeekPlan
  };
}

function fmtDelta(n: number): string {
  if (n > 0) return `+${n}`;
  return `${n}`;
}

function esc(text: string): string {
  return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function formatWeeklyReportMarkdown(data: WeeklyReportData): string {
  const lines: string[] = [
    "---",
    `title: 刷题周报 · ${data.dateRangeStart} 至 ${data.dateRangeEnd}`,
    `date: ${data.reportDate}`,
    `range: ${data.dateRangeStart}..${data.dateRangeEnd}`,
    `attempts: ${data.totalAttemptsInWeek}`,
    `coverage_pct: ${data.coveragePct}`,
    "tags:",
    "  - 职业OS",
    "  - career-drill",
    "  - 刷题周报",
    "---",
    "",
    `# 近 7 天刷题周报（${data.dateRangeStart} ～ ${data.dateRangeEnd}）`,
    "",
    `> 由 \`career-drill\` 插件基于 \`progress.json\` 自动生成，100% 存储于 OB 库支持 Syncthing 多设备同步。`,
    "",
    "## 一、核心指标总览",
    "",
    "| 指标 | 本周数据 |",
    "|---|---|",
    `| 近 7 天总作答数 | **${data.totalAttemptsInWeek}** 次（覆盖 **${data.distinctQuestionsInWeek}** 道不同题） |`,
    `| 近 7 天平均得分 | **${data.avgScoreInWeek !== null ? `${data.avgScoreInWeek} / 10` : "—"}** |`,
    `| 累计题库覆盖率 | **${data.coveredQuestionsTotal} / ${data.totalQuestionsInBank}**（**${data.coveragePct}%**） |`,
    `| 本周作答分档 | 🟢 ${data.verdictCountsInWeek.green} · 🟡 ${data.verdictCountsInWeek.yellow} · 🔴 ${data.verdictCountsInWeek.red} |`,
    "",
    "## 二、绿 / 黄 / 红 掌握度变化（对比 7 天前）",
    "",
    "| 状态 | 7 天前 | 当前 | 净变化 |",
    "|---|---|---|---|",
    `| 🟢 掌握（≥8 分） | ${data.masteryBefore.green} | **${data.masteryNow.green}** | ${fmtDelta(data.masteryDelta.green)} |`,
    `| 🟡 待稳固（6–7 分） | ${data.masteryBefore.yellow} | **${data.masteryNow.yellow}** | ${fmtDelta(data.masteryDelta.yellow)} |`,
    `| 🔴 错题（≤5 分） | ${data.masteryBefore.red} | **${data.masteryNow.red}** | ${fmtDelta(data.masteryDelta.red)} |`,
    `| ⬜ 未刷 | ${data.masteryBefore.unseen} | ${data.masteryNow.unseen} | ${fmtDelta(data.masteryDelta.unseen)} |`,
    "",
    "## 三、近 7 天每日作答分布",
    "",
    "| 日期 | 作答次数 | 当日均分 |",
    "|---|---|---|"
  ];

  for (const d of data.dailyBuckets) {
    lines.push(
      `| ${d.date} | ${d.count} | ${d.avgScore !== null ? `${d.avgScore}/10` : "—"} |`
    );
  }

  lines.push("", "## 四、进步最快 Top 题", "");
  if (data.fastestImproved.length === 0) {
    lines.push("- *近 7 天暂无同题提分记录，复刷旧题后这里会自动统计进步幅度。*");
  } else {
    lines.push("| 题号 | 赛道 | 提分变化 | 题目 |", "|---|---|---|---|");
    for (const item of data.fastestImproved) {
      lines.push(
        `| \`${item.questionId}\` | ${esc(item.track)} | ${item.beforeScore} → **${item.afterScore}** (+${item.delta}) | ${esc(item.question)} |`
      );
    }
  }

  lines.push("", "## 五、最需复习 Top 题", "");
  if (data.needsReviewTop.length === 0) {
    lines.push("- 🎉 暂无红黄题或到期复刷题！");
  } else {
    lines.push("| 题号 | 状态 | 最近分 | 下次复习 | 题目 |", "|---|---|---|---|---|");
    for (const item of data.needsReviewTop) {
      const badge =
        item.mastery === "red"
          ? "🔴 错题"
          : item.mastery === "yellow"
          ? "🟡 卡壳"
          : "🟢 到期";
      lines.push(
        `| \`${item.questionId}\` | ${badge} | ${item.lastScore}/10 | ${item.nextReviewDate}${item.isDue ? "（到期）" : ""} | ${esc(item.question)} |`
      );
    }
  }

  lines.push("", "## 六、高危表达雷区聚合", "");
  if (data.redFlagAgg.length === 0) {
    lines.push("- 🎉 近 7 天未触发表达雷区。");
  } else {
    lines.push("| 频次 | 表达雷区 | 触发题号 |", "|---|---|---|");
    for (const rf of data.redFlagAgg) {
      lines.push(
        `| **${rf.count}** 次 | ${esc(rf.flag)} | ${rf.questionIds.map((id) => `\`${id}\``).join("、")} |`
      );
    }
  }

  lines.push("", "## 七、下周行动计划", "");
  data.nextWeekPlan.forEach((p) => lines.push(`- [ ] ${p}`));

  return lines.join("\n") + "\n";
}
