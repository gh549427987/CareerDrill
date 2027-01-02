export type EngineMode = "agy-cli" | "llm-api";
export type ApiFormat = "openai-compatible" | "gemini";
export type AgyEffort = "low" | "medium" | "high";
export type Mastery = "unseen" | "red" | "yellow" | "green";
export type PickMode = "smart" | "sequential" | "random";
export type SlotStatus = "idle" | "queued" | "grading" | "done" | "error";
export type InterviewerPersona =
  | "friendly-lead"
  | "deep-architect"
  | "bar-raiser";
export type PacingTargetSec = 60 | 90 | 120;
export type DrillLanguageMode = "zh" | "en-l2";
export type UiThemePreset = "porcelain" | "sage" | "azure";
export type UiSurfaceEdition =
  | "atelier-3d"
  | "atelier-glass"
  | "atelier-spatial"
  | "atelier-zen"
  | "classic";
export type UiColorPalette =
  | "linen"
  | "matcha"
  | "twilight"
  | "aurora"
  | "rose"
  | "ink";
export type WorkspaceTab =
  | "learn"
  | "studio"
  | "english"
  | "mock"
  | "history"
  | "bank"
  | "analytics"
  | "inbox";

export const WORKSPACE_TABS: readonly WorkspaceTab[] = [
  "learn",
  "studio",
  "english",
  "mock",
  "history",
  "bank",
  "analytics",
  "inbox"
];

export type LearnMasteryStatus = "unseen" | "learning" | "mastered";

export interface LearnProgressItem {
  questionId: string;
  status: LearnMasteryStatus;
  challengeSolved: boolean;
  updatedAt: string;
}

export interface LearnProgressStore {
  version: 1;
  updatedAt: string;
  items: Record<string, LearnProgressItem>;
}

export function isWorkspaceTab(value: unknown): value is WorkspaceTab {
  return (
    typeof value === "string" &&
    (WORKSPACE_TABS as readonly string[]).includes(value)
  );
}

export const UI_THEME_PRESETS: readonly UiThemePreset[] = [
  "porcelain",
  "sage",
  "azure"
];

export function normalizeUiThemePreset(raw: unknown): UiThemePreset {
  if (raw === "porcelain" || raw === "sage" || raw === "azure") {
    return raw;
  }
  return "porcelain";
}

export const UI_SURFACE_EDITIONS: ReadonlyArray<{
  id: UiSurfaceEdition;
  label: string;
  desc: string;
}> = [
  {
    id: "atelier-3d",
    label: "3D 软浮雕",
    desc: "立体双层阴影 · 可按压 3D 按钮（默认）"
  },
  {
    id: "atelier-glass",
    label: "毛玻璃流光",
    desc: "氛围极光画布 · 通透毛玻璃面板"
  },
  {
    id: "atelier-spatial",
    label: "空间景深",
    desc: "点阵舞台 · 悬浮空间玻璃窗"
  },
  {
    id: "atelier-zen",
    label: "Atelier 基准",
    desc: "静谧纸本 · 极简阅读"
  },
  {
    id: "classic",
    label: "原版经典",
    desc: "Classic v4.6（瓷白 / 暖纸 / 晴空）"
  }
];

export const UI_COLOR_PALETTES: ReadonlyArray<{
  id: UiColorPalette;
  label: string;
  swatch: string;
}> = [
  { id: "linen", label: "暖亚麻", swatch: "#b5462a" },
  { id: "matcha", label: "青瓷抹茶", swatch: "#1f6b52" },
  { id: "twilight", label: "暮光靛蓝", swatch: "#2553a8" },
  { id: "aurora", label: "极光紫青", swatch: "#6d28d9" },
  { id: "rose", label: "烟粉陶釉", swatch: "#9d3454" },
  { id: "ink", label: "玄墨黑金", swatch: "#18181b" }
];

export function normalizeUiSurfaceEdition(raw: unknown): UiSurfaceEdition {
  if (
    raw === "atelier-3d" ||
    raw === "atelier-glass" ||
    raw === "atelier-spatial" ||
    raw === "atelier-zen" ||
    raw === "classic"
  ) {
    return raw;
  }
  if (raw === "atelier" || raw === "atelier-gallery") {
    return "atelier-zen";
  }
  return "atelier-3d";
}

export function normalizeUiColorPalette(raw: unknown): UiColorPalette {
  if (
    raw === "linen" ||
    raw === "matcha" ||
    raw === "twilight" ||
    raw === "aurora" ||
    raw === "rose" ||
    raw === "ink"
  ) {
    return raw;
  }
  return "linen";
}

export interface FollowUpHistoryDigestItem {
  round: number;
  question: string;
  score: number;
  summary: string;
  remainingGaps: string[];
}

export interface FollowUpPromptContext {
  prevQuestion: string;
  prevSummary: string;
  round?: number;
  maxRounds?: number;
  historyDigest?: FollowUpHistoryDigestItem[];
}

export interface SlotEvalRound {
  round: number;
  isFollowUp: boolean;
  promptQuestion: string;
  userAnswer: string;
  evalResult: EvalResult;
  engineLabel: string;
  durationSec?: number;
  timestamp: string;
  nonBlind?: boolean;
  persona?: InterviewerPersona;
  languageMode?: DrillLanguageMode;
}

export interface SessionSlot {
  question: DrillQuestion;
  draft: string;
  followUpDraft: string;
  status: SlotStatus;
  activeTaskId?: string;
  evalRounds: SlotEvalRound[];
  conversationId?: string;
  currentFollowUpQuestion: string;
  errorMessage?: string;
  showAnchor: boolean;
  nonBlindRevealed?: boolean;
  draftAutoRestored?: boolean;
}

export interface GradingTask {
  id: string;
  questionId: string;
  questionTitle: string;
  isFollowUp: boolean;
  round: number;
  answer: string;
  conversationId?: string;
  followUpContext?: FollowUpPromptContext;
  persona?: InterviewerPersona;
  languageMode?: DrillLanguageMode;
  source?: "studio" | "mock";
  mockSessionId?: string;
  nonBlind?: boolean;
  status: "queued" | "running" | "done" | "error";
  enqueuedAt: number;
  startedAt?: number;
  finishedAt?: number;
  score?: number;
  verdict?: "green" | "yellow" | "red";
  error?: string;
}

export type MockTemplateId =
  | "track-b-xr-hw"
  | "track-d-ai-agent"
  | "foreign-l2-behavioral"
  | "red-pressure";

export type MockVerdict = "pass" | "borderline" | "needs-work";

export interface MockInterviewTemplate {
  id: MockTemplateId;
  slug: string;
  name: string;
  shortName: string;
  subtitle: string;
  description: string;
  questionCount: number;
  durationMinutes: number;
  primaryTracks: string[];
  secondaryTracks: string[];
  mode: "track" | "red-pressure";
}

export interface MockReportItem {
  questionId: string;
  section: string;
  track: string;
  level: string;
  question: string;
  userAnswer: string;
  score: number | null;
  verdict: "green" | "yellow" | "red" | "unanswered" | "ungraded";
  summary: string;
  hitPoints: string[];
  missingPoints: string[];
  redFlags: string[];
  durationSec?: number;
}

export interface MockWeaknessItem {
  questionId: string;
  score: number;
  question: string;
  summary: string;
  missingPoints: string[];
  redFlags: string[];
}

export interface MockInterviewReport {
  id: string;
  templateId: MockTemplateId;
  templateSlug: string;
  templateName: string;
  selectionNote: string;
  startedAt: string;
  finishedAt: string;
  durationPlannedSec: number;
  durationUsedSec: number;
  earlySubmit: boolean;
  totalQuestions: number;
  answeredCount: number;
  gradedCount: number;
  avgScore: number;
  verdict: MockVerdict;
  verdictLabel: "稳过" | "边缘" | "需加强";
  items: MockReportItem[];
  strengths: string[];
  weaknesses: MockWeaknessItem[];
  nextActions: string[];
  markdownPath: string;
}

export interface MockReportStore {
  version: number;
  updatedAt: string;
  reports: MockInterviewReport[];
}

export type MockSessionStatus = "running" | "paused" | "awaiting-grades";

export interface MockSessionState {
  id: string;
  template: MockInterviewTemplate;
  selectionNote: string;
  slots: SessionSlot[];
  activeSlotIndex: number;
  startedAt: string;
  durationPlannedSec: number;
  remainingSec: number;
  status: MockSessionStatus;
  earlySubmit: boolean;
}

export interface DrillQuestion {
  id: string;
  section: string;
  track: string;
  level: string;
  question: string;
  anchor: string;
  detailLink: string;
  detailNote: string;
  detailHeading: string;
  isCustom?: boolean;
  sourceFile?: string;
}

export interface EvalCorrection {
  original: string;
  improved: string;
  reason: string;
}

export interface ExtractedFact {
  quote: string;
  summary: string;
  suggested_target: string;
  category: string;
}

export interface BonusReminder {
  point: string;
  user_note: string;
  tip: string;
}

export type SoftPointScope = "question" | "global";

export interface SoftPointRule {
  id: string;
  questionId?: string;
  point: string;
  note: string;
  scope: SoftPointScope;
  createdAt: string;
}

export interface RubricOverrideStore {
  version: number;
  updatedAt: string;
  rules: SoftPointRule[];
}

export interface EvalResult {
  score: number;
  verdict: "green" | "yellow" | "red";
  summary: string;
  hit_points: string[];
  missing_points: string[];
  bonus_reminders: BonusReminder[];
  red_flags: string[];
  corrections: EvalCorrection[];
  ideal_answer_zh: string;
  ideal_answer_en: string;
  follow_up_question: string;
  extracted_facts: ExtractedFact[];
}

export interface EvalResponseMeta {
  evalResult: EvalResult;
  conversationId?: string;
  durationSec?: number;
  engineLabel: string;
  rawText?: string;
}

export interface DrillAttempt {
  timestamp: string;
  engine: string;
  userAnswer: string;
  score: number;
  verdict: "green" | "yellow" | "red";
  durationSec?: number;
  isFollowUp?: boolean;
  followUpQuestion?: string;
  summary: string;
  hitPoints?: string[];
  missingPoints: string[];
  bonusReminders?: BonusReminder[];
  redFlags: string[];
  corrections?: EvalCorrection[];
  idealZh?: string;
  idealEn?: string;
  calibratedScore?: number;
  nonBlind?: boolean;
  persona?: InterviewerPersona;
  languageMode?: DrillLanguageMode;
  followUpRound?: number;
}

export interface QuestionProgress {
  id: string;
  mastery: Mastery;
  attemptsCount: number;
  bestScore: number;
  lastScore: number;
  avgScore: number;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewDate: string; // YYYY-MM-DD
  lastPracticedAt: string; // ISO
  history: DrillAttempt[];
}

export interface ProgressStore {
  version: number;
  updatedAt: string;
  items: Record<string, QuestionProgress>;
}

export interface PendingFact extends ExtractedFact {
  id: string;
  questionId: string;
  questionText: string;
  createdAt: string;
  status: "pending" | "approved" | "dismissed";
}

export interface FactInboxStore {
  version: number;
  updatedAt: string;
  items: PendingFact[];
}

export interface SpokenGuideSummaryRow {
  questionId: string;
  oneLiner: string;
  pitfallGuard: string;
  ammoHint: string;
  tags: string[];
}

export interface L2BufferLine {
  index: number;
  en: string;
  zh: string;
}

export interface FollowUpDefenseItem {
  question: string;
  answer: string;
}

export interface SpokenGuideEntry {
  questionId: string;
  title: string;
  sourceFile: string;
  sourceHeading?: string;
  sourceLine?: number;
  moduleTag: string;
  suggestedDuration: string;
  oneLiner: string;
  pitfallGuard: string;
  ammoHint: string;
  coreConclusion: string;
  actionHooks: string[];
  followUpDefenses: FollowUpDefenseItem[];
  pitfallBoundary: string[];
  l2English: string;
  l2Keywords: string[];
}

export interface DiagnosticRescueEntry {
  questionId: string;
  status: "red" | "yellow" | "green" | "unknown";
  attemptsCount: number | null;
  scoreTrail: string;
  statsSummary: string;
  mainDuration: string;
  easeFactor: string;
  lossReason: string;
  originalQuoteIssue: string;
  p7Rewrite: string;
  severity: "critical" | "warning" | "normal";
}

export interface SpokenGuideBundle {
  guidesById: Record<string, SpokenGuideEntry>;
  diagnosticsById: Record<string, DiagnosticRescueEntry>;
  l2BufferLines: L2BufferLine[];
  snapshotSummary: {
    distribution: string;
    avgScore: string;
    medianDuration: string;
  };
  warnings: string[];
  loadedFiles: string[];
}

export type ProjectTier = "S" | "A" | "B";
export type ProjectOriginKind = "commercial" | "personal-experiment";
export type ProjectTierCategory =
  | "commercial-verified"
  | "commercial-support"
  | "personal-experiment";

export interface ProjectAmmoCard {
  id: string;
  title: string;
  fileName: string;
  sourceFile: string;
  tier: ProjectTier;
  originKind: ProjectOriginKind;
  tierCategory: ProjectTierCategory;
  tierBadgeLabel: string;
  subCategory: string;
  status: string;
  tracks: string[];
  rawTracks: string[];
  tags: string[];
  oneLinePitch: string;
  statusStatement: string;
  highlights: string[];
  honestBoundaries: string[];
  englishHook: string;
  hasUnverified: boolean;
  unverifiedFlags: string[];
  doNotCite: boolean;
  doNotCiteReason: string;
}

export interface RankedProjectAmmo {
  card: ProjectAmmoCard;
  score: number;
  matchReasons: string[];
}

export interface ProjectAmmoBundle {
  cards: ProjectAmmoCard[];
  ignoredFiles: string[];
  warnings: string[];
}

export interface CareerDrillSettings {
  engineMode: EngineMode;
  agyCliPath: string;
  agyEffort: AgyEffort;
  agyModel: string;
  agyTimeoutSec: number;
  apiFormat: ApiFormat;
  apiBaseUrl: string;
  apiKey: string;
  apiModel: string;
  apiTemperature: number;
  questionBankPath: string;
  dataFolder: string;
  factPoolPath: string;
  spokenGuideFolder: string;
  projectReviewFolders: string[];
  autoSyncDashboard: boolean;
  autoWriteDailyLog: boolean;
  interviewerPersona: InterviewerPersona;
  defaultTargetDurationSec: PacingTargetSec;
  defaultLanguageMode?: DrillLanguageMode;
  uiThemePreset?: UiThemePreset;
  uiSurfaceEdition?: UiSurfaceEdition;
  uiColorPalette?: UiColorPalette;
}

export const DEFAULT_SETTINGS: CareerDrillSettings = {
  engineMode: "agy-cli",
  agyCliPath: "",
  agyEffort: "low",
  agyModel: "",
  agyTimeoutSec: 90,
  apiFormat: "openai-compatible",
  apiBaseUrl: "https://api.deepseek.com/v1",
  apiKey: "",
  apiModel: "deepseek-chat",
  apiTemperature: 0.2,
  questionBankPath:
    "02-Areas/04-工作领域/01-工作参考/职业OS/05-面试题库/00-高频面试刷题总表.md",
  dataFolder: "02-Areas/04-工作领域/01-工作参考/职业OS/_drill_data",
  factPoolPath:
    "02-Areas/04-工作领域/01-工作参考/职业OS/09-真实面试回答指南/_原话与细节采集池.md",
  spokenGuideFolder:
    "02-Areas/04-工作领域/01-工作参考/职业OS/_staging_20261224/C-诊断与百题详答",
  projectReviewFolders: [
    "02-Areas/04-工作领域/01-工作参考/职业OS/03-项目复盘",
    "02-Areas/04-工作领域/01-工作参考/职业OS/_staging_20261224/B-项目沉淀"
  ],
  autoSyncDashboard: true,
  autoWriteDailyLog: true,
  interviewerPersona: "friendly-lead",
  defaultTargetDurationSec: 60,
  defaultLanguageMode: "zh",
  uiThemePreset: "porcelain",
  uiSurfaceEdition: "atelier-3d",
  uiColorPalette: "linen"
};
