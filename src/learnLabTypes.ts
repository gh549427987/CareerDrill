export type LearnLabEngine =
  | "signal-lab"
  | "profiler-lab"
  | "layer-lab"
  | "sync-lab";

export type LabSeverity = "ok" | "warn" | "error";

export interface LabMetric {
  label: string;
  value: string;
  tone?: LabSeverity | "accent";
}

export interface LabSliderControl {
  kind: "slider";
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface LabToggleControl {
  kind: "toggle";
  id: string;
  label: string;
  onLabel?: string;
  offLabel?: string;
  defaultValue: boolean;
}

export interface LabChoiceControl {
  kind: "choice";
  id: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  defaultValue: string;
}

export type LabControl = LabSliderControl | LabToggleControl | LabChoiceControl;
export type LabControlValues = Record<string, number | boolean | string>;

export interface LabRuleClause {
  controlId: string;
  op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
  value: number | boolean | string;
}

export interface LabDiagnosisRule {
  when: LabRuleClause[];
  severity: LabSeverity;
  headline: string;
  detail: string;
}

export interface LabChallengeSpec {
  label: string;
  hint: string;
  when: LabRuleClause[];
}

export interface LabBaseSpec {
  questionId: string;
  engine: LearnLabEngine;
  variant: string;
  title: string;
  subtitle: string;
  source: "builtin" | "ai-cached";
  controls: LabControl[];
  diagnosisRules: LabDiagnosisRule[];
  defaultDiagnosis: {
    severity: LabSeverity;
    headline: string;
    detail: string;
  };
  challenge: LabChallengeSpec;
  takeaways: string[];
}

export interface SignalLabSpec extends LabBaseSpec {
  engine: "signal-lab";
  variant: "vsync" | "thermal" | "asw" | "edge-pop" | "generic-bars";
}

export interface ProfilerLabSpec extends LabBaseSpec {
  engine: "profiler-lab";
  variant:
    | "anr"
    | "tombstone"
    | "meminfo"
    | "observer"
    | "unity-profiler"
    | "generic-profiler";
}

export interface LayerLabSpec extends LabBaseSpec {
  engine: "layer-lab";
  variant:
    | "ai-glasses"
    | "creed-sdk"
    | "apk-hardening"
    | "cockpit-hil"
    | "hw-efficiency"
    | "generic-layers";
  layers: Array<{
    id: string;
    label: string;
    sublabel: string;
    controlId?: string;
    faultNote?: string;
    activeWhen?: LabRuleClause[];
  }>;
}

export interface SyncLabSpec extends LabBaseSpec {
  engine: "sync-lab";
  variant: "state-vs-lockstep";
}

export type LearnLabSpec =
  | SignalLabSpec
  | ProfilerLabSpec
  | LayerLabSpec
  | SyncLabSpec;

export interface LabEvaluation {
  metrics: LabMetric[];
  severity: LabSeverity;
  headline: string;
  detail: string;
  challengeSolved: boolean;
}

export function getDefaultControlValues(spec: LearnLabSpec): LabControlValues {
  const out: LabControlValues = {};
  for (const c of spec.controls) {
    out[c.id] = c.defaultValue;
  }
  return out;
}

export function matchesClause(
  clause: LabRuleClause,
  values: LabControlValues
): boolean {
  const actual = values[clause.controlId];
  switch (clause.op) {
    case "eq":
      return actual === clause.value;
    case "neq":
      return actual !== clause.value;
    case "gt":
      return Number(actual) > Number(clause.value);
    case "gte":
      return Number(actual) >= Number(clause.value);
    case "lt":
      return Number(actual) < Number(clause.value);
    case "lte":
      return Number(actual) <= Number(clause.value);
    default:
      return false;
  }
}

export function matchesAllClauses(
  clauses: LabRuleClause[],
  values: LabControlValues
): boolean {
  return clauses.every((cl) => matchesClause(cl, values));
}

function num(v: LabControlValues, id: string, fallback = 0): number {
  const n = Number(v[id]);
  return Number.isFinite(n) ? n : fallback;
}

function bool(v: LabControlValues, id: string): boolean {
  return v[id] === true;
}

function str(v: LabControlValues, id: string, fallback = ""): string {
  return typeof v[id] === "string" ? (v[id] as string) : fallback;
}

function computeDerivedMetrics(
  spec: LearnLabSpec,
  v: LabControlValues
): { metrics: LabMetric[]; override?: { severity: LabSeverity; headline: string; detail: string }; challengeOverride?: boolean } {
  switch (spec.variant) {
    case "vsync": {
      const hz = str(v, "refreshHz", "90") === "60" ? 60 : 90;
      const budget = hz === 60 ? 16.6 : 11.1;
      const totalMs = num(v, "mainMs", 6) + num(v, "renderMs", 4);
      const dropped = totalMs > budget;
      const fps = dropped ? Math.round(hz / Math.max(2, Math.ceil(totalMs / budget))) : hz;
      return {
        metrics: [
          { label: "VSync 预算", value: `${budget.toFixed(1)} ms`, tone: "accent" },
          { label: "单帧总耗时", value: `${totalMs.toFixed(1)} ms`, tone: dropped ? "error" : "ok" },
          { label: "实际帧率", value: `${fps} fps`, tone: dropped ? "error" : "ok" }
        ],
        override: dropped
          ? {
              severity: "error",
              headline: `错过 ${hz}Hz VSync 窗口，直接掉帧到 ${fps} fps`,
              detail: `主线程+RenderThread 共 ${totalMs.toFixed(1)}ms > ${budget.toFixed(1)}ms，SurfaceFlinger 只能重复上帧。`
            }
          : {
              severity: "ok",
              headline: `稳在 ${hz}Hz VSync 节拍内`,
              detail: `余量 ${(budget - totalMs).toFixed(1)}ms，双缓冲正常交换，无 Jank。`
            },
        challengeOverride: hz === 90 && totalMs > 11.1
      };
    }
    case "thermal": {
      const mins = num(v, "minutes", 6);
      const cooling = bool(v, "cooling");
      const temp = Math.round(32 + mins * (cooling ? 0.45 : 0.95));
      const throttled = temp >= 45;
      const gpuPct = throttled ? Math.max(48, 100 - (temp - 44) * 5) : 100;
      const fps = throttled ? Math.max(38, Math.round(72 * (gpuPct / 100))) : 72;
      return {
        metrics: [
          { label: "芯片温度", value: `${temp} °C`, tone: throttled ? "error" : temp >= 41 ? "warn" : "ok" },
          { label: "cpufreq / kgsl", value: `${gpuPct}%`, tone: throttled ? "warn" : "ok" },
          { label: "帧率表现", value: `${fps} fps`, tone: throttled ? "error" : "ok" }
        ],
        override: throttled
          ? {
              severity: "error",
              headline: "触发温控降频（Thermal Throttling）",
              detail: `温度达 ${temp}°C，频率台阶下跌至 ${gpuPct}%，伴随 FPS 断崖掉帧。`
            }
          : {
              severity: "ok",
              headline: "散热平衡，未触及降频墙",
              detail: `当前 ${temp}°C，低于 45°C 限频阈值，维持满频运行。`
            },
        challengeOverride: throttled && !cooling
      };
    }
    case "asw": {
      const aswOn = bool(v, "asw");
      const realFps = num(v, "realFps", 45);
      const headSpeed = num(v, "headSpeed", 60);
      const displayFps = aswOn && realFps < 90 ? 90 : realFps;
      const artifact = aswOn && realFps < 60 && headSpeed >= 70;
      const mtp = aswOn ? 18 : Math.round(1000 / Math.max(30, realFps) + 9);
      return {
        metrics: [
          { label: "真实渲染帧率", value: `${realFps} fps`, tone: realFps < 60 ? "error" : "ok" },
          { label: "面板显示帧率", value: `${displayFps} fps`, tone: aswOn && realFps < 60 ? "warn" : "ok" },
          { label: "MTP 延迟", value: `${mtp} ms`, tone: mtp > 20 ? "error" : "ok" }
        ],
        override: artifact
          ? {
              severity: "warn",
              headline: "ASW 掩盖掉帧，但快速转头已出现边缘重影/果冻畸变",
              detail: "表层 FPS 假装稳 90，真实渲染仅 " + realFps + "fps；必须关闭 ASW 查真实帧耗时。"
            }
          : !aswOn && mtp > 20
            ? {
                severity: "error",
                headline: `MTP 达 ${mtp}ms（>20ms 眩晕线）`,
                detail: "无补帧保护下，真掉帧会直接引发拖影和眩晕。"
              }
            : {
                severity: "ok",
                headline: "显示与体感稳定",
                detail: aswOn ? "ASW 正在补偿轻微波动，尚未触发明显畸变。" : "真实帧率充足，MTP < 20ms。"
              },
        challengeOverride: artifact
      };
    }
    case "edge-pop": {
      const usePop = bool(v, "edgePop");
      const loss = usePop ? 0 : 10;
      const edgeRtt = usePop ? 30 : 258;
      const backhaul = usePop ? 220 : 0;
      const e2e = usePop ? 250 : 258;
      return {
        metrics: [
          { label: "ICMP Ping", value: `${edgeRtt} ms`, tone: usePop ? "ok" : "error" },
          { label: "入口丢包率", value: `${loss}%`, tone: usePop ? "ok" : "error" },
          { label: "大厅端到端 RTT", value: `${e2e} ms`, tone: "warn" }
        ],
        override: usePop
          ? {
              severity: "warn",
              headline: "边缘 PoP 清零丢包，但回源海外物理距离未变",
              detail: `端→广州 PoP 仅 ${edgeRtt}ms，PoP→海外源站仍需 ${backhaul}ms；切忌把 ICMP RTT 当端到端延迟。`
            }
          : {
              severity: "error",
              headline: "直连跨境链路高丢包（10%）",
              detail: "入口抖动拖垮登录握手与长连接，Ping 飙升至 258ms。"
            }
      };
    }
    case "anr": {
      const kind = str(v, "eventType", "input");
      const blockSec = num(v, "blockSec", 3);
      const threshold = kind === "input" ? 5 : kind === "broadcast" ? 10 : 20;
      const anr = blockSec >= threshold;
      const inspectTrace = bool(v, "inspectTrace");
      return {
        metrics: [
          { label: "触发阈值", value: `${threshold} s`, tone: "accent" },
          { label: "主线程阻塞", value: `${blockSec} s`, tone: anr ? "error" : "ok" },
          { label: "主线程状态", value: anr ? (inspectTrace ? "LOCK HELD" : "BLOCKED") : "RUNNABLE", tone: anr ? "error" : "ok" }
        ]
      };
    }
    case "tombstone": {
      const kind = str(v, "crashType", "native");
      const hasSymbols = bool(v, "symbols");
      const runStack = bool(v, "ndkStack");
      const decoded = kind === "native" && hasSymbols && runStack;
      return {
        metrics: [
          { label: "崩溃信号", value: kind === "native" ? "SIGSEGV" : "NullPtrEx", tone: "error" },
          { label: "符号表", value: hasSymbols ? "同构建 .so" : "Stripped", tone: hasSymbols ? "ok" : "warn" },
          { label: "栈还原", value: kind === "java" ? "直接可读" : decoded ? "源码行号" : "裸地址", tone: decoded || kind === "java" ? "ok" : "error" }
        ]
      };
    }
    case "meminfo": {
      const javaMb = num(v, "javaMb", 220);
      const nativeMb = num(v, "nativeMb", 180);
      const eglMb = num(v, "eglMb", 120);
      const bgPressure = num(v, "bgMb", 600);
      const procTotal = javaMb + nativeMb + eglMb;
      const sysTotal = procTotal + bgPressure;
      const oom = javaMb >= 512;
      const lmk = !oom && sysTotal >= 1800;
      return {
        metrics: [
          { label: "Java Heap", value: `${javaMb} MB`, tone: oom ? "error" : javaMb >= 380 ? "warn" : "ok" },
          { label: "进程总占", value: `${procTotal} MB`, tone: oom ? "error" : "accent" },
          { label: "整机内存", value: `${sysTotal} / 2048 MB`, tone: lmk ? "error" : sysTotal >= 1500 ? "warn" : "ok" }
        ],
        override: oom
          ? {
              severity: "error",
              headline: "触发 OOM（单进程 Java Heap 超上限 512MB）",
              detail: "直接抛出 OutOfMemoryError 崩溃，属单进程配额越界。"
            }
          : lmk
            ? {
                severity: "warn",
                headline: "触发 LMK（整机低内存，按 adj 优先级强杀后台）",
                detail: "单进程没崩，但整机余量告急，内核回收低优先级后台进程。"
              }
            : {
                severity: "ok",
                headline: "进程与整机水位健康",
                detail: "区分 Java/Native/EGL mtrack 分区，别只盯 PSS 总数。"
              },
        challengeOverride: lmk
      };
    }
    case "observer": {
      const logcat = bool(v, "logcat");
      const metricTool = bool(v, "metricTool");
      const coldStart = bool(v, "coldStart");
      const trueLeak = 560;
      const toolOverhead = (logcat ? 130 : 0) + (metricTool ? 150 : 0);
      const coldBias = coldStart ? 200 : 0;
      const reported = trueLeak + toolOverhead + coldBias;
      return {
        metrics: [
          { label: "表观涨幅", value: `${reported} MB`, tone: reported >= 900 ? "error" : "warn" },
          { label: "干扰虚增", value: `${toolOverhead + coldBias} MB`, tone: toolOverhead + coldBias > 0 ? "warn" : "ok" },
          { label: "真实基准", value: `${trueLeak} MB`, tone: "ok" }
        ],
        override:
          toolOverhead + coldBias === 0
            ? {
                severity: "ok",
                headline: "已完全剥离观察者效应与冷启虚高",
                detail: "关掉 logcat + MetricTool 并排除首次冷启，拿到 12 局真实涨幅 560MB，证伪单一归因。"
              }
            : {
                severity: "warn",
                headline: `当前测量混入 ${toolOverhead + coldBias}MB 虚增噪音`,
                detail: "控制变量依次关闭采集工具与冷启动样本，量化真实内存基线。"
              },
        challengeOverride: !logcat && !metricTool && !coldStart
      };
    }
    case "unity-profiler": {
      const mode = str(v, "bottleneck", "gc");
      const il2cpp = bool(v, "il2cpp");
      return {
        metrics: [
          { label: "脚本后端", value: il2cpp ? "IL2CPP AOT" : "Mono JIT", tone: "accent" },
          { label: "核心线索", value: mode === "gc" ? "GC.Alloc 尖峰" : "Overdraw / RT", tone: "warn" },
          { label: "常见风险", value: il2cpp ? "裁剪丢反射" : "易反编译", tone: il2cpp ? "warn" : "error" }
        ]
      };
    }
    case "state-vs-lockstep": {
      const jitter = num(v, "jitter", 40);
      const floatDrift = bool(v, "floatDrift");
      const desync = floatDrift;
      return {
        metrics: [
          { label: "网络抖动", value: `${jitter} ms`, tone: jitter > 100 ? "warn" : "ok" },
          { label: "状态同步误差", value: jitter > 120 ? "轻微拉回" : "插值平滑", tone: jitter > 120 ? "warn" : "ok" },
          { label: "帧同步一致性", value: desync ? "DESYNC 分叉" : "定点数一致", tone: desync ? "error" : "ok" }
        ],
        override: desync
          ? {
              severity: "error",
              headline: "帧同步发生 Desync 分叉！",
              detail: "浮点误差在逐帧放大，双端世界完全分裂；必须用定点数并校验断线追帧。"
            }
          : jitter > 100
            ? {
                severity: "warn",
                headline: "高抖动下：状态同步插值兜底，帧同步等包卡顿",
                detail: "状态同步靠服务端权威纠偏；帧同步严格依赖全端输入帧齐备。"
              }
            : {
                severity: "ok",
                headline: "双端同步一致",
                detail: "尝试拉高抖动或注入浮点误差，观察两种架构的本质差异。"
              },
        challengeOverride: desync
      };
    }
    default: {
      const activeCount = spec.controls.filter((c) => {
        const val = v[c.id];
        return c.kind === "toggle" ? val === true : Number(val) > 0;
      }).length;
      return {
        metrics: [
          { label: "启用项", value: `${activeCount} / ${spec.controls.length}`, tone: "accent" },
          { label: "引擎", value: spec.engine, tone: "ok" }
        ]
      };
    }
  }
}

export function evaluateLabState(
  spec: LearnLabSpec,
  rawValues: LabControlValues
): LabEvaluation {
  const values: LabControlValues = { ...getDefaultControlValues(spec), ...rawValues };
  const derived = computeDerivedMetrics(spec, values);

  let matchedRule: LabDiagnosisRule | undefined;
  for (const rule of spec.diagnosisRules) {
    if (matchesAllClauses(rule.when, values)) {
      matchedRule = rule;
      break;
    }
  }

  const diag = derived.override ?? matchedRule ?? spec.defaultDiagnosis;
  const challengeSolved =
    derived.challengeOverride !== undefined
      ? derived.challengeOverride
      : matchesAllClauses(spec.challenge.when, values);

  return {
    metrics: derived.metrics,
    severity: diag.severity,
    headline: diag.headline,
    detail: diag.detail,
    challengeSolved
  };
}
