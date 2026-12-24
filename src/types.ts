export type EngineMode = "agy-cli" | "llm-api";
export type ApiFormat = "openai-compatible" | "gemini";
export type AgyEffort = "low" | "medium" | "high";
export type Mastery = "unseen" | "red" | "yellow" | "green";
export type PickMode = "smart" | "sequential" | "random";
export type SlotStatus = "idle" | "queued" | "grading" | "done" | "error";

export interface SlotEvalRound {
  round: number;
  isFollowUp: boolean;
  promptQuestion: string;
  userAnswer: string;
  evalResult: EvalResult;
  engineLabel: string;
  durationSec?: number;
  timestamp: string;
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
}

export interface GradingTask {
  id: string;
  questionId: string;
  questionTitle: string;
  isFollowUp: boolean;
  round: number;
  answer: string;
  conversationId?: string;
  followUpContext?: { prevQuestion: string; prevSummary: string };
  source?: "studio" | "mock";
  mockSessionId?: string;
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
  autoSyncDashboard: boolean;
  autoWriteDailyLog: boolean;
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
  autoSyncDashboard: true,
  autoWriteDailyLog: true
};
