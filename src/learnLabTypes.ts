export type LearnTone = "ok" | "warn" | "error" | "accent";

export type LearnDiagramKind =
  | "custom-track-b"
  | "pipeline"
  | "compare"
  | "layers"
  | "timeline";

export type TrackBDiagramVariant =
  | "vsync"
  | "anr"
  | "tombstone"
  | "meminfo"
  | "thermal"
  | "asw"
  | "ai-glasses"
  | "creed-sdk"
  | "observer"
  | "edge-pop"
  | "apk-hardening"
  | "unity-profiler"
  | "state-vs-lockstep"
  | "cockpit-hil"
  | "hw-efficiency";

export interface LearnWalkthroughStep {
  id: string;
  label: string;
  caption: string;
  highlightIds?: string[];
  tone?: LearnTone;
}

export interface LearnKeyFact {
  label: string;
  value: string;
  note?: string;
  tone?: LearnTone;
}

export interface LearnExplanationSection {
  heading: string;
  badge?: string;
  body: string;
  bullets?: string[];
}

export interface LearnPipelineNode {
  id: string;
  title: string;
  sub?: string;
  tone?: LearnTone;
}

export interface LearnCompareData {
  leftTitle: string;
  rightTitle: string;
  rows: Array<{
    id: string;
    aspect: string;
    left: string;
    right: string;
  }>;
}

export interface LearnLayerItem {
  id: string;
  title: string;
  sub: string;
  tag?: string;
  tone?: LearnTone;
}

export interface LearnTimelineLane {
  id: string;
  label: string;
  startPct: number;
  widthPct: number;
  valueText: string;
  tone?: LearnTone;
}

export interface LearnTimelineMarker {
  pct: number;
  label: string;
}

export interface LearnLabSpec {
  schemaVersion: 2;
  questionId: string;
  source: "builtin" | "ai-cached";
  title: string;
  analogy: string;
  diagramKind: LearnDiagramKind;
  variant?: TrackBDiagramVariant;
  diagramCaption?: string;
  steps: LearnWalkthroughStep[];
  keyFacts: LearnKeyFact[];
  sections: LearnExplanationSection[];
  interviewTips: string[];
  sourceDocs?: string[];
  pipelineNodes?: LearnPipelineNode[];
  compareData?: LearnCompareData;
  layerItems?: LearnLayerItem[];
  timelineLanes?: LearnTimelineLane[];
  timelineMarker?: LearnTimelineMarker;
}

export const TRACK_B_VARIANTS: readonly TrackBDiagramVariant[] = [
  "vsync",
  "anr",
  "tombstone",
  "meminfo",
  "thermal",
  "asw",
  "ai-glasses",
  "creed-sdk",
  "observer",
  "edge-pop",
  "apk-hardening",
  "unity-profiler",
  "state-vs-lockstep",
  "cockpit-hil",
  "hw-efficiency"
];

export function clampStepIndex(spec: LearnLabSpec, idx: number): number {
  const len = spec.steps.length;
  if (len <= 0) return 0;
  if (!Number.isFinite(idx)) return 0;
  const n = Math.floor(idx);
  if (n < 0) return 0;
  if (n >= len) return len - 1;
  return n;
}
