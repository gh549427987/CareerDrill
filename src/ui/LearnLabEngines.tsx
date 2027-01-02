import React from "react";
import {
  Activity,
  CheckCircle2,
  Cpu,
  Layers,
  ShieldAlert,
  Wifi
} from "lucide-react";
import type {
  LabControl,
  LabControlValues,
  LayerLabSpec,
  LearnLabSpec,
  ProfilerLabSpec,
  SignalLabSpec,
  SyncLabSpec
} from "../learnLabTypes";

function nVal(v: LabControlValues, id: string, fb = 0): number {
  const n = Number(v[id]);
  return Number.isFinite(n) ? n : fb;
}
function bVal(v: LabControlValues, id: string): boolean {
  return v[id] === true;
}
function sVal(v: LabControlValues, id: string, fb = ""): string {
  return typeof v[id] === "string" ? (v[id] as string) : fb;
}

const SignalSvg: React.FC<{
  spec: SignalLabSpec;
  values: LabControlValues;
}> = ({ spec, values }) => {
  if (spec.variant === "vsync") {
    const hz = sVal(values, "refreshHz", "90") === "60" ? 60 : 90;
    const budget = hz === 60 ? 16.6 : 11.1;
    const mainMs = nVal(values, "mainMs", 5.5);
    const renderMs = nVal(values, "renderMs", 3.5);
    const total = mainMs + renderMs;
    const maxScale = 24;
    const px = (ms: number) => Math.min(440, Math.round((ms / maxScale) * 440));
    const budgetX = 40 + px(budget);
    const dropped = total > budget;
    return (
      <svg viewBox="0 0 520 148" className="cd-lab-svg" role="img" aria-label="VSync 时序仿真图">
        <rect x="0" y="0" width="520" height="148" rx="14" className="cd-lab-svg-bg" />
        <line x1={budgetX} y1="18" x2={budgetX} y2="128" strokeDasharray="5 4" strokeWidth="2" className="cd-lab-stroke-accent" />
        <text x={budgetX} y="14" textAnchor="middle" className="cd-lab-svg-label">
          VSync {budget.toFixed(1)}ms ({hz}Hz)
        </text>
        <text x="40" y="45" className="cd-lab-svg-muted">App 主线程 ({mainMs.toFixed(1)}ms)</text>
        <rect x="40" y="52" width={px(mainMs)} height="22" rx="7" className="cd-lab-fill-primary cd-lab-anim-bar" />
        <text x="40" y="92" className="cd-lab-svg-muted">RenderThread ({renderMs.toFixed(1)}ms)</text>
        <rect
          x={40 + px(mainMs)}
          y="99"
          width={Math.min(440 - px(mainMs), px(renderMs))}
          height="22"
          rx="7"
          className={dropped ? "cd-lab-fill-error cd-lab-anim-bar" : "cd-lab-fill-ok cd-lab-anim-bar"}
        />
        <text x="480" y="138" textAnchor="end" className={dropped ? "cd-lab-svg-err" : "cd-lab-svg-ok"}>
          {dropped ? `超窗 ${(total - budget).toFixed(1)}ms → Jank 丢帧` : `正常交换 · 余量 ${(budget - total).toFixed(1)}ms`}
        </text>
      </svg>
    );
  }

  if (spec.variant === "thermal") {
    const mins = nVal(values, "minutes", 6);
    const cooling = bVal(values, "cooling");
    const points: string[] = [];
    for (let m = 0; m <= 30; m += 3) {
      const temp = 32 + m * (cooling ? 0.45 : 0.95);
      const fps = temp >= 45 ? Math.max(38, 72 - (temp - 44) * 3.6) : 72;
      const x = 44 + (m / 30) * 432;
      const y = 122 - ((fps - 30) / 50) * 88;
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const curX = 44 + (mins / 30) * 432;
    const curTemp = Math.round(32 + mins * (cooling ? 0.45 : 0.95));
    const curFps = curTemp >= 45 ? Math.max(38, Math.round(72 * (Math.max(48, 100 - (curTemp - 44) * 5) / 100))) : 72;
    const curY = 122 - ((curFps - 30) / 50) * 88;
    return (
      <svg viewBox="0 0 520 152" className="cd-lab-svg" role="img" aria-label="温控降频台阶曲线">
        <rect x="0" y="0" width="520" height="152" rx="14" className="cd-lab-svg-bg" />
        <line x1="44" y1="122" x2="476" y2="122" className="cd-lab-stroke-border" />
        <line x1="44" y1="34" x2="476" y2="34" strokeDasharray="4 4" className="cd-lab-stroke-border" />
        <text x="48" y="26" className="cd-lab-svg-muted">72 fps 满频基准</text>
        <polyline points={points.join(" ")} fill="none" strokeWidth="3" strokeLinejoin="round" className={curTemp >= 45 ? "cd-lab-stroke-error" : "cd-lab-stroke-ok"} />
        <circle cx={curX} cy={curY} r="7" className={curTemp >= 45 ? "cd-lab-fill-error" : "cd-lab-fill-ok"} />
        <text x={Math.min(430, Math.max(60, curX))} y={Math.max(20, curY - 12)} textAnchor="middle" className="cd-lab-svg-label">
          {mins}m · {curTemp}°C · {curFps}fps
        </text>
        <text x="44" y="140" className="cd-lab-svg-muted">0 min</text>
        <text x="476" y="140" textAnchor="end" className="cd-lab-svg-muted">30 min</text>
      </svg>
    );
  }

  if (spec.variant === "asw") {
    const asw = bVal(values, "asw");
    const realFps = nVal(values, "realFps", 50);
    const speed = nVal(values, "headSpeed", 40);
    const ghost = asw && realFps < 60 && speed >= 70;
    return (
      <svg viewBox="0 0 520 148" className="cd-lab-svg" role="img" aria-label="ASW 补帧与边缘重影演示">
        <rect x="0" y="0" width="520" height="148" rx="14" className="cd-lab-svg-bg" />
        <text x="28" y="28" className="cd-lab-svg-muted">目镜画面实时模拟</text>
        <rect x="28" y="40" width="464" height="84" rx="12" className="cd-lab-svg-panel" />
        {ghost && (
          <g opacity="0.34" transform={`translate(${Math.round(speed * 0.2)}, 0)`}>
            <rect x="210" y="54" width="68" height="56" rx="12" className="cd-lab-fill-error" />
          </g>
        )}
        {ghost && (
          <g opacity="0.22" transform={`translate(-${Math.round(speed * 0.14)}, 0)`}>
            <rect x="210" y="54" width="68" height="56" rx="12" className="cd-lab-fill-warn" />
          </g>
        )}
        <rect x="210" y="54" width="68" height="56" rx="12" className={ghost ? "cd-lab-fill-warn" : "cd-lab-fill-primary"} />
        <text x="244" y="87" textAnchor="middle" className="cd-lab-svg-on-solid">
          {asw ? "ASW" : "RAW"}
        </text>
        <text x="480" y="138" textAnchor="end" className={ghost ? "cd-lab-svg-err" : "cd-lab-svg-ok"}>
          {ghost ? "补帧伪装 90fps，但快速转头边缘出现重影/果冻！" : asw ? "ASW 补偿中" : "无补帧真实画面"}
        </text>
      </svg>
    );
  }

  if (spec.variant === "edge-pop") {
    const pop = bVal(values, "edgePop");
    return (
      <svg viewBox="0 0 520 148" className="cd-lab-svg" role="img" aria-label="边缘 PoP 两段链路延迟示意图">
        <rect x="0" y="0" width="520" height="148" rx="14" className="cd-lab-svg-bg" />
        <circle cx="72" cy="72" r="26" className="cd-lab-fill-primary" />
        <text x="72" y="76" textAnchor="middle" className="cd-lab-svg-on-solid">玩家</text>
        <line x1="98" y1="72" x2={pop ? 232 : 422} y2="72" strokeWidth="4" className={pop ? "cd-lab-stroke-ok" : "cd-lab-stroke-error"} strokeDasharray={pop ? undefined : "8 6"} />
        {pop ? (
          <>
            <text x="165" y="54" textAnchor="middle" className="cd-lab-svg-ok">ICMP 30ms · 0% 丢包</text>
            <circle cx="260" cy="72" r="28" className="cd-lab-fill-ok" />
            <text x="260" y="76" textAnchor="middle" className="cd-lab-svg-on-solid">广州 PoP</text>
            <line x1="288" y1="72" x2="422" y2="72" strokeWidth="4" strokeDasharray="6 5" className="cd-lab-stroke-warn" />
            <text x="355" y="54" textAnchor="middle" className="cd-lab-svg-warn">回源 ~220ms</text>
          </>
        ) : (
          <text x="260" y="52" textAnchor="middle" className="cd-lab-svg-err">直连跨境 258ms · 10% 丢包</text>
        )}
        <circle cx="448" cy="72" r="26" className="cd-lab-fill-muted" />
        <text x="448" y="76" textAnchor="middle" className="cd-lab-svg-label">海外源站</text>
        <text x="260" y="132" textAnchor="middle" className="cd-lab-svg-muted">
          {pop ? "端到端大厅延迟 ≈ 30 + 220 = 250ms（物理距离没缩短）" : "入口丢包导致登录失败与高延迟"}
        </text>
      </svg>
    );
  }

  return (
    <div className="cd-lab-generic-bars">
      {spec.controls.map((c) => {
        const pct =
          c.kind === "slider"
            ? Math.round(((nVal(values, c.id, c.defaultValue) - c.min) / (c.max - c.min || 1)) * 100)
            : c.kind === "toggle"
              ? bVal(values, c.id)
                ? 100
                : 15
              : 60;
        return (
          <div key={c.id} className="cd-lab-bar-row">
            <span className="cd-lab-bar-lbl">{c.label}</span>
            <div className="cd-lab-bar-track">
              <div className="cd-lab-bar-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="cd-mono cd-tabular cd-lab-bar-val">
              {c.kind === "toggle" ? (bVal(values, c.id) ? "ON" : "OFF") : `${values[c.id]}${c.kind === "slider" ? c.unit ?? "" : ""}`}
            </span>
          </div>
        );
      })}
    </div>
  );
};

const ProfilerSvg: React.FC<{
  spec: ProfilerLabSpec;
  values: LabControlValues;
}> = ({ spec, values }) => {
  if (spec.variant === "observer") {
    const trueLeak = 560;
    const logcat = bVal(values, "logcat") ? 130 : 0;
    const metric = bVal(values, "metricTool") ? 150 : 0;
    const cold = bVal(values, "coldStart") ? 200 : 0;
    const total = trueLeak + logcat + metric + cold;
    const w = (mb: number) => Math.round((mb / 1100) * 440);
    return (
      <svg viewBox="0 0 520 148" className="cd-lab-svg" role="img" aria-label="观察者效应内存堆叠图">
        <rect x="0" y="0" width="520" height="148" rx="14" className="cd-lab-svg-bg" />
        <text x="40" y="34" className="cd-lab-svg-label">12 局表观内存涨幅：{total} MB</text>
        <rect x="40" y="50" width={w(trueLeak)} height="32" rx="8" className="cd-lab-fill-ok cd-lab-anim-bar" />
        {logcat > 0 && <rect x={40 + w(trueLeak)} y="50" width={w(logcat)} height="32" rx="4" className="cd-lab-fill-warn cd-lab-anim-bar" />}
        {metric > 0 && <rect x={40 + w(trueLeak + logcat)} y="50" width={w(metric)} height="32" rx="4" className="cd-lab-fill-accent cd-lab-anim-bar" />}
        {cold > 0 && <rect x={40 + w(trueLeak + logcat + metric)} y="50" width={w(cold)} height="32" rx="4" className="cd-lab-fill-error cd-lab-anim-bar" />}
        <text x="40" y="108" className="cd-lab-svg-ok">■ 真实基线 {trueLeak}MB</text>
        <text x="172" y="108" className="cd-lab-svg-warn">■ logcat {logcat}MB</text>
        <text x="292" y="108" className="cd-lab-svg-muted">■ MetricTool {metric}MB</text>
        <text x="40" y="128" className="cd-lab-svg-err">■ 首次冷启 {cold}MB</text>
      </svg>
    );
  }

  if (spec.variant === "meminfo") {
    const javaMb = nVal(values, "javaMb", 220);
    const nativeMb = nVal(values, "nativeMb", 180);
    const eglMb = nVal(values, "eglMb", 120);
    const bgMb = nVal(values, "bgMb", 600);
    const sys = javaMb + nativeMb + eglMb + bgMb;
    const barW = (mb: number, cap: number) => Math.min(340, Math.round((mb / cap) * 340));
    return (
      <svg viewBox="0 0 520 148" className="cd-lab-svg" role="img" aria-label="dumpsys meminfo 分区水位图">
        <rect x="0" y="0" width="520" height="148" rx="14" className="cd-lab-svg-bg" />
        <text x="28" y="34" className="cd-lab-svg-muted">Java Heap ({javaMb}/512MB · OOM 线)</text>
        <rect x="28" y="42" width="340" height="18" rx="6" className="cd-lab-svg-panel" />
        <rect x="28" y="42" width={barW(javaMb, 512)} height="18" rx="6" className={javaMb >= 512 ? "cd-lab-fill-error cd-lab-anim-bar" : "cd-lab-fill-primary cd-lab-anim-bar"} />
        <text x="28" y="84" className="cd-lab-svg-muted">Native {nativeMb}MB + EGL {eglMb}MB + 后台 {bgMb}MB</text>
        <rect x="28" y="92" width="340" height="18" rx="6" className="cd-lab-svg-panel" />
        <rect x="28" y="92" width={barW(sys, 2048)} height="18" rx="6" className={sys >= 1800 ? "cd-lab-fill-warn cd-lab-anim-bar" : "cd-lab-fill-ok cd-lab-anim-bar"} />
        <text x="380" y="106" className="cd-lab-svg-label">{sys}/2048MB</text>
        <text x="28" y="132" className={javaMb >= 512 ? "cd-lab-svg-err" : sys >= 1800 ? "cd-lab-svg-warn" : "cd-lab-svg-ok"}>
          {javaMb >= 512 ? "OOM：单进程 Java 堆越界崩溃" : sys >= 1800 ? "LMK：整机低内存，强杀后台进程" : "单进程与整机水位均安全"}
        </text>
      </svg>
    );
  }

  if (spec.variant === "tombstone") {
    const isNative = sVal(values, "crashType", "native") === "native";
    const sym = bVal(values, "symbols");
    const run = bVal(values, "ndkStack");
    const lines = !isNative
      ? ["java.lang.NullPointerException: user is null", "  at com.app.MainActivity.onResume(MainActivity.java:84)"]
      : sym && run
        ? ["SIGSEGV fault addr 0x0", "  #00 pc 000a3f1c libUE4.so → GameSession::Tick() (GameSession.cpp:418)"]
        : ["SIGSEGV fault addr 0x0", "  #00 pc 000a3f1c /data/app/.../lib/arm64/libUE4.so (BuildId: 8f1a...)"];
    return (
      <div className="cd-lab-code-box">
        <div className="cd-lab-code-head">{isNative ? "tombstone_01" : "logcat (AndroidRuntime)"}</div>
        {lines.map((l, i) => (
          <div key={i} className={`cd-mono cd-lab-code-line ${sym && run && i === 1 ? "is-resolved" : ""}`}>
            {l}
          </div>
        ))}
      </div>
    );
  }

  if (spec.variant === "anr") {
    const kind = sVal(values, "eventType", "input");
    const th = kind === "input" ? 5 : kind === "broadcast" ? 10 : 20;
    const sec = nVal(values, "blockSec", 3);
    const anr = sec >= th;
    const trace = bVal(values, "inspectTrace");
    return (
      <div className="cd-lab-code-box">
        <div className="cd-lab-code-head">traces.txt · 主线程状态快照</div>
        <div className="cd-mono cd-lab-code-line">
          {`"main" prio=5 tid=1 ${anr ? "BLOCKED" : "RUNNABLE"} (阻塞 ${sec}s / 阈值 ${th}s)`}
        </div>
        <div className={`cd-mono cd-lab-code-line ${anr && trace ? "is-resolved" : ""}`}>
          {!anr
            ? "  - 主线程空闲流畅，无 ANR 触发"
            : trace
              ? "  - waiting to lock <0x0a4b2c1d> (AudioLock) held by thread-14 (IO Worker)"
              : "  - （打开 traces.txt 开关查看持锁对象）"}
        </div>
      </div>
    );
  }

  if (spec.variant === "unity-profiler") {
    const isGc = sVal(values, "bottleneck", "gc") === "gc";
    const bars = isGc
      ? [28, 30, 96, 26, 29, 92, 27, 29, 98, 25]
      : [42, 68, 76, 82, 85, 80, 72, 46, 38, 40];
    return (
      <svg viewBox="0 0 520 140" className="cd-lab-svg" role="img" aria-label="Unity Profiler 帧耗波形">
        <rect x="0" y="0" width="520" height="140" rx="14" className="cd-lab-svg-bg" />
        {bars.map((h, i) => (
          <rect
            key={i}
            x={36 + i * 45}
            y={114 - h * 0.85}
            width="28"
            height={h * 0.85}
            rx="6"
            className={h >= 75 ? (isGc ? "cd-lab-fill-warn cd-lab-anim-bar" : "cd-lab-fill-error cd-lab-anim-bar") : "cd-lab-fill-primary cd-lab-anim-bar"}
          />
        ))}
        <text x="36" y="132" className="cd-lab-svg-muted">
          {isGc ? "周期性单帧尖峰 → 排查 GC.Alloc" : "特定视角持续高位 → 排查 Render Thread / Overdraw"}
        </text>
      </svg>
    );
  }

  return (
    <div className="cd-lab-generic-bars">
      {spec.controls.map((c) => (
        <div key={c.id} className="cd-lab-bar-row">
          <span className="cd-lab-bar-lbl">{c.label}</span>
          <span className="cd-mono cd-tabular cd-lab-bar-val">{String(values[c.id])}</span>
        </div>
      ))}
    </div>
  );
};

export interface LearnLabEngineViewProps {
  spec: LearnLabSpec;
  values: LabControlValues;
  onChange: (id: string, next: number | boolean | string) => void;
}

export const LearnLabEngineView: React.FC<LearnLabEngineViewProps> = ({
  spec,
  values,
  onChange
}) => {
  const renderControls = (controls: LabControl[]) => (
    <div className="cd-lab-controls">
      {controls.map((c) => {
        if (c.kind === "slider") {
          const cur = nVal(values, c.id, c.defaultValue);
          return (
            <label key={c.id} className="cd-lab-control-card">
              <div className="cd-row-between">
                <span className="cd-lab-ctrl-lbl">{c.label}</span>
                <span className="cd-mono cd-tabular cd-lab-ctrl-val">
                  {cur} {c.unit ?? ""}
                </span>
              </div>
              <input
                type="range"
                className="cd-lab-slider"
                min={c.min}
                max={c.max}
                step={c.step}
                value={cur}
                onChange={(e) => onChange(c.id, Number(e.target.value))}
              />
            </label>
          );
        }
        if (c.kind === "toggle") {
          const on = bVal(values, c.id);
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              className={`cd-lab-toggle-btn ${on ? "is-on" : ""}`}
              onClick={() => onChange(c.id, !on)}
            >
              <span>{c.label}</span>
              <span className="cd-lab-toggle-pill">{on ? (c.onLabel ?? "已开启") : (c.offLabel ?? "未开启")}</span>
            </button>
          );
        }
        const curStr = sVal(values, c.id, c.defaultValue);
        return (
          <div key={c.id} className="cd-lab-control-card">
            <span className="cd-lab-ctrl-lbl">{c.label}</span>
            <div className="cd-row-gap-xs cd-wrap">
              {c.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={curStr === opt.value}
                  className={`cd-filter-pill ${curStr === opt.value ? "is-active" : ""}`}
                  onClick={() => onChange(c.id, opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="cd-stack-md">
      <div className="cd-lab-stage">
        <div className="cd-lab-stage-head">
          {spec.engine === "signal-lab" && <Activity size={15} />}
          {spec.engine === "profiler-lab" && <Cpu size={15} />}
          {spec.engine === "layer-lab" && <Layers size={15} />}
          {spec.engine === "sync-lab" && <Wifi size={15} />}
          <span>{spec.subtitle}</span>
        </div>

        {spec.engine === "signal-lab" && <SignalSvg spec={spec} values={values} />}
        {spec.engine === "profiler-lab" && <ProfilerSvg spec={spec} values={values} />}

        {spec.engine === "layer-lab" && (
          <div className="cd-lab-layers">
            {(spec as LayerLabSpec).layers.map((layer) => {
              const active = layer.controlId ? bVal(values, layer.controlId) : false;
              return (
                <button
                  key={layer.id}
                  type="button"
                  className={`cd-lab-layer-node ${active ? "is-active" : ""}`}
                  aria-pressed={active}
                  onClick={() => {
                    if (layer.controlId) onChange(layer.controlId, !active);
                  }}
                >
                  <div className="cd-row-between">
                    <span className="cd-lab-layer-title">{layer.label}</span>
                    {active ? (
                      <CheckCircle2 size={15} className="cd-lab-icon-ok" />
                    ) : (
                      <ShieldAlert size={15} className="cd-lab-icon-muted" />
                    )}
                  </div>
                  <span className="cd-lab-layer-sub">{layer.sublabel}</span>
                  {!active && layer.faultNote && (
                    <span className="cd-lab-layer-note">{layer.faultNote}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {spec.engine === "sync-lab" && (
          <div className="cd-lab-sync-grid">
            {(() => {
              const s = spec as SyncLabSpec;
              const jitter = nVal(values, "jitter", 40);
              const drift = bVal(values, "floatDrift");
              const offsetState = Math.min(28, Math.round(jitter * 0.14));
              return (
                <>
                  <div className="cd-lab-sync-card" data-engine={s.engine}>
                    <div className="cd-lab-sync-title">状态同步（服务端权威）</div>
                    <svg viewBox="0 0 240 88" className="cd-lab-svg">
                      <rect x="0" y="0" width="240" height="88" rx="10" className="cd-lab-svg-bg" />
                      <circle cx="96" cy="44" r="14" className="cd-lab-fill-primary" />
                      <circle cx={96 + offsetState * 0.4} cy="44" r="14" fill="none" strokeWidth="2.5" strokeDasharray="4 3" className="cd-lab-stroke-ok" />
                      <text x="120" y="76" textAnchor="middle" className="cd-lab-svg-ok">
                        {jitter > 120 ? "插值纠偏 · 仍一致" : "双端平滑对齐"}
                      </text>
                    </svg>
                  </div>
                  <div className="cd-lab-sync-card">
                    <div className="cd-lab-sync-title">帧同步（定点数锁步）</div>
                    <svg viewBox="0 0 240 88" className="cd-lab-svg">
                      <rect x="0" y="0" width="240" height="88" rx="10" className="cd-lab-svg-bg" />
                      <circle cx={drift ? 72 : 112} cy="44" r="14" className={drift ? "cd-lab-fill-error" : "cd-lab-fill-ok"} />
                      <circle cx={drift ? 166 : 112} cy="44" r="14" fill={drift ? "none" : undefined} strokeWidth="2.5" className={drift ? "cd-lab-stroke-error" : "cd-lab-fill-ok"} opacity={drift ? 1 : 0.45} />
                      <text x="120" y="76" textAnchor="middle" className={drift ? "cd-lab-svg-err" : "cd-lab-svg-ok"}>
                        {drift ? "DESYNC 分叉！世界分裂" : "定点数哈希一致"}
                      </text>
                    </svg>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>

      {renderControls(spec.controls)}
    </div>
  );
};
