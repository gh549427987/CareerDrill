import React from "react";
import type { LearnLabSpec, LearnTone, TrackBDiagramVariant } from "../learnLabTypes";

function toneFill(tone?: LearnTone): string {
  if (tone === "ok") return "cd-svg-fill-ok";
  if (tone === "warn") return "cd-svg-fill-warn";
  if (tone === "error") return "cd-svg-fill-error";
  return "cd-svg-fill-primary";
}

function toneStroke(tone?: LearnTone): string {
  if (tone === "ok") return "cd-svg-stroke-ok";
  if (tone === "warn") return "cd-svg-stroke-warn";
  if (tone === "error") return "cd-svg-stroke-error";
  return "cd-svg-stroke-primary";
}

function toneText(tone?: LearnTone): string {
  if (tone === "ok") return "cd-svg-txt-ok";
  if (tone === "warn") return "cd-svg-txt-warn";
  if (tone === "error") return "cd-svg-txt-error";
  return "cd-svg-txt-primary";
}

const SvgDefs: React.FC = () => (
  <defs>
    <marker id="cd-arr-primary" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,1 L7,4 L0,7 Z" className="cd-svg-fill-primary" />
    </marker>
    <marker id="cd-arr-ok" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,1 L7,4 L0,7 Z" className="cd-svg-fill-ok" />
    </marker>
    <marker id="cd-arr-warn" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,1 L7,4 L0,7 Z" className="cd-svg-fill-warn" />
    </marker>
    <marker id="cd-arr-error" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,1 L7,4 L0,7 Z" className="cd-svg-fill-error" />
    </marker>
    <marker id="cd-arr-muted" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
      <path d="M0,1 L7,4 L0,7 Z" className="cd-svg-fill-muted-solid" />
    </marker>
  </defs>
);

const TrackBDiagramSvg: React.FC<{ variant: TrackBDiagramVariant; step: number }> = ({
  variant,
  step
}) => {
  const s = step;

  switch (variant) {
    case "vsync": {
      const isOver = s === 1 || s === 2;
      const mainW = isOver ? 205 : 130;
      const renderW = isOver ? 115 : 84;
      const budgetX = 320;
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="VSync 垂直同步与掉帧原理图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* VSync Vertical Lines */}
          <line x1="60" y1="36" x2="60" y2="210" strokeDasharray="4 4" className="cd-svg-stroke-border" />
          <line x1={budgetX} y1="30" x2={budgetX} y2="212" strokeDasharray="6 4" strokeWidth="2" className="cd-svg-stroke-primary" />
          <line x1="580" y1="36" x2="580" y2="210" strokeDasharray="4 4" className="cd-svg-stroke-border" />
          <text x="60" y="24" textAnchor="middle" className="cd-svg-muted">VSync #N</text>
          <text x={budgetX} y="22" textAnchor="middle" className="cd-svg-txt-primary">VSync #N+1 (11.1ms)</text>
          <text x="580" y="24" textAnchor="middle" className="cd-svg-muted">VSync #N+2 (22.2ms)</text>

          {/* Main Thread Lane */}
          <text x="68" y="64" className="cd-svg-label">App 主线程 (doFrame)</text>
          <rect
            x="60"
            y="74"
            width={mainW}
            height="30"
            rx="9"
            className={`cd-svg-anim ${s === 1 ? "cd-svg-fill-warn cd-svg-pulse" : s === 3 ? "cd-svg-fill-primary cd-svg-pulse" : "cd-svg-fill-primary"}`}
          />
          <text x={60 + mainW / 2} y="94" textAnchor="middle" className="cd-svg-on-solid">
            {isOver ? "9.0ms（计算/锁阻塞）" : "5.5ms"}
          </text>

          {/* RenderThread Lane */}
          <text x="68" y="131" className="cd-svg-label">RenderThread</text>
          <line
            x1={60 + mainW}
            y1="104"
            x2={60 + mainW}
            y2="138"
            strokeWidth="2"
            strokeDasharray="4 3"
            className="cd-svg-stroke-primary cd-svg-flow"
          />
          <rect
            x={60 + mainW}
            y="140"
            width={renderW}
            height="30"
            rx="9"
            className={`cd-svg-anim ${isOver ? "cd-svg-fill-error" : "cd-svg-fill-ok"} ${s === 1 ? "cd-svg-pulse" : ""}`}
          />
          <text x={60 + mainW + renderW / 2} y="160" textAnchor="middle" className="cd-svg-on-solid">
            {isOver ? "5.0ms 超窗!" : "3.5ms"}
          </text>

          {/* SurfaceFlinger Display Output */}
          <rect x="60" y="188" width="256" height="32" rx="10" className={`cd-svg-panel ${s === 0 ? "cd-svg-stroke-ok" : "cd-svg-stroke-border"}`} />
          <text x="188" y="209" textAnchor="middle" className="cd-svg-label">屏幕展示：上一帧 #A</text>

          <rect
            x="324"
            y="188"
            width="256"
            height="32"
            rx="10"
            className={s === 2 ? "cd-svg-panel-err cd-svg-pulse" : s === 0 ? "cd-svg-panel-ok" : "cd-svg-panel"}
          />
          <text x="452" y="209" textAnchor="middle" className={s === 2 ? "cd-svg-txt-error" : s === 0 ? "cd-svg-txt-ok" : "cd-svg-label"}>
            {isOver ? "Jank! 重复旧帧 #A（45fps）" : "准时上屏：新帧 #B（90fps）"}
          </text>

          {s === 3 && (
            <g>
              <rect x="444" y="48" width="208" height="66" rx="12" className="cd-svg-panel-accent cd-svg-pulse" />
              <text x="548" y="75" textAnchor="middle" className="cd-svg-txt-primary">Perfetto 排查重点</text>
              <text x="548" y="96" textAnchor="middle" className="cd-svg-muted">盯 Running / Sleeping 泳道</text>
            </g>
          )}
        </svg>
      );
    }

    case "anr": {
      const dim = (active: boolean) => (active ? 1 : 0.45);
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="ANR 触发与 traces.txt 锁定位图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Top Threshold Pills */}
          <g opacity={dim(s === 0 || s === 2)}>
            <rect x="34" y="22" width="190" height="44" rx="12" className={s === 2 ? "cd-svg-panel-err cd-svg-pulse" : "cd-svg-panel-accent"} />
            <text x="129" y="41" textAnchor="middle" className="cd-svg-label">输入事件（点击/按键）</text>
            <text x="129" y="57" textAnchor="middle" className="cd-svg-txt-error">死线 5s</text>

            <rect x="245" y="22" width="190" height="44" rx="12" className="cd-svg-panel" />
            <text x="340" y="41" textAnchor="middle" className="cd-svg-label">前台广播 Broadcast</text>
            <text x="340" y="57" textAnchor="middle" className="cd-svg-txt-warn">死线 10s</text>

            <rect x="456" y="22" width="190" height="44" rx="12" className="cd-svg-panel" />
            <text x="551" y="41" textAnchor="middle" className="cd-svg-label">前台服务 Service</text>
            <text x="551" y="57" textAnchor="middle" className="cd-svg-txt-primary">死线 20s</text>
          </g>

          {/* Main Thread Queue vs Worker Lock */}
          <g opacity={dim(s === 1 || s === 2 || s === 3)}>
            <rect x="34" y="92" width="215" height="68" rx="14" className={`cd-svg-panel ${s === 2 ? "cd-svg-stroke-error cd-svg-pulse" : "cd-svg-stroke-border"}`} />
            <text x="141" y="118" textAnchor="middle" className="cd-svg-label">main 主线程 (Looper)</text>
            <text x="141" y="140" textAnchor="middle" className={s >= 1 ? "cd-svg-txt-error" : "cd-svg-muted"}>
              {s >= 1 ? "状态：BLOCKED 等待锁" : "顺序处理 UI 消息队列"}
            </text>

            <rect x="284" y="102" width="112" height="48" rx="12" className={s >= 1 ? "cd-svg-fill-warn cd-svg-pulse" : "cd-svg-fill-muted-solid"} />
            <text x="340" y="131" textAnchor="middle" className="cd-svg-on-solid">AudioLock</text>

            <line x1="249" y1="126" x2="281" y2="126" strokeWidth="2.5" strokeDasharray="5 3" className="cd-svg-stroke-error cd-svg-flow" markerEnd="url(#cd-arr-error)" />
            <line x1="432" y1="126" x2="399" y2="126" strokeWidth="2.5" strokeDasharray="5 3" className="cd-svg-stroke-warn cd-svg-flow" markerEnd="url(#cd-arr-warn)" />

            <rect x="432" y="92" width="214" height="68" rx="14" className={`cd-svg-panel ${s === 1 ? "cd-svg-stroke-warn cd-svg-pulse" : "cd-svg-stroke-border"}`} />
            <text x="539" y="118" textAnchor="middle" className="cd-svg-label">后台线程 Worker-3</text>
            <text x="539" y="140" textAnchor="middle" className="cd-svg-txt-warn">持锁执行同步磁盘 IO…</text>
          </g>

          {/* Bottom traces.txt panel */}
          <g opacity={dim(s === 3)}>
            <rect x="34" y="180" width="612" height="48" rx="12" className={s === 3 ? "cd-svg-panel-ok cd-svg-pulse" : "cd-svg-panel"} />
            <text x="54" y="200" className="cd-svg-txt-ok">traces.txt 抓凶手：</text>
            <text x="176" y="200" className="cd-svg-mono">main BLOCKED waiting to lock 0x7f3a → held by thread 18 (Worker-3)</text>
            <text x="54" y="218" className="cd-svg-muted">提醒：除死锁外，主线程同步 IO、Binder 阻塞与整机 CPU 抢占也会拖出 ANR。</text>
          </g>
        </svg>
      );
    }

    case "tombstone": {
      const dim = (a: boolean) => (a ? 1 : 0.42);
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="Native 与 Java Crash 符号还原对比图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Java Track */}
          <g opacity={dim(s === 0)}>
            <rect x="34" y="28" width="612" height="58" rx="14" className={`cd-svg-panel-ok ${s === 0 ? "cd-svg-pulse" : ""}`} />
            <rect x="50" y="42" width="110" height="30" rx="8" className="cd-svg-fill-ok" />
            <text x="105" y="61" textAnchor="middle" className="cd-svg-on-solid">Java Crash</text>
            <text x="180" y="53" className="cd-svg-label">logcat 直接打印可读堆栈（混淆用 mapping.txt）</text>
            <text x="180" y="72" className="cd-svg-mono">NullPointerException at MainActivity.onResume(MainActivity.java:84)</text>
          </g>

          {/* Native Pipeline */}
          <g opacity={dim(s >= 1)}>
            <rect x="34" y="114" width="178" height="104" rx="14" className={`cd-svg-panel-err ${s === 1 ? "cd-svg-pulse" : ""}`} />
            <text x="123" y="139" textAnchor="middle" className="cd-svg-txt-error">1. Native 崩溃裸地址</text>
            <text x="123" y="162" textAnchor="middle" className="cd-svg-label">SIGSEGV / SIGABRT</text>
            <text x="123" y="185" textAnchor="middle" className="cd-svg-mono">#00 pc 000a3f1c</text>
            <text x="123" y="203" textAnchor="middle" className="cd-svg-muted">libUE4.so (stripped)</text>
          </g>

          <line x1="214" y1="166" x2="246" y2="166" strokeWidth="2.5" strokeDasharray="5 3" className="cd-svg-stroke-warn cd-svg-flow" markerEnd="url(#cd-arr-warn)" />

          <g opacity={dim(s >= 2)}>
            <rect x="250" y="114" width="180" height="104" rx="14" className={`cd-svg-panel-warn ${s === 2 ? "cd-svg-pulse" : ""}`} />
            <text x="340" y="139" textAnchor="middle" className="cd-svg-txt-warn">2. 匹配带符号 .so</text>
            <text x="340" y="162" textAnchor="middle" className="cd-svg-label">CI 同构建归档</text>
            <text x="340" y="185" textAnchor="middle" className="cd-svg-mono">BuildId: 8f1a9c…</text>
            <text x="340" y="203" textAnchor="middle" className="cd-svg-muted">严格一致防错指行号</text>
          </g>

          <line x1="432" y1="166" x2="464" y2="166" strokeWidth="2.5" strokeDasharray="5 3" className="cd-svg-stroke-ok cd-svg-flow" markerEnd="url(#cd-arr-ok)" />

          <g opacity={dim(s === 3)}>
            <rect x="468" y="114" width="178" height="104" rx="14" className={`cd-svg-panel-ok ${s === 3 ? "cd-svg-pulse" : ""}`} />
            <text x="557" y="139" textAnchor="middle" className="cd-svg-txt-ok">3. ndk-stack 还原</text>
            <text x="557" y="162" textAnchor="middle" className="cd-svg-label">源码精准行号</text>
            <text x="557" y="185" textAnchor="middle" className="cd-svg-mono">GameSession::Tick()</text>
            <text x="557" y="203" textAnchor="middle" className="cd-svg-txt-ok">GameSession.cpp:418</text>
          </g>
        </svg>
      );
    }

    case "meminfo": {
      const dim = (a: boolean) => (a ? 1 : 0.45);
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="dumpsys meminfo 内存分区与 OOM vs LMK 图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Left: Single App OOM */}
          <g opacity={dim(s === 0 || s === 1)}>
            <rect x="34" y="24" width="290" height="142" rx="14" className={`cd-svg-panel ${s === 1 ? "cd-svg-stroke-error cd-svg-pulse" : "cd-svg-stroke-border"}`} />
            <text x="52" y="49" className="cd-svg-label">单进程上限 → OOM 崩溃</text>
            <text x="52" y="75" className="cd-svg-muted">Java Heap（512MB 上限）</text>
            <rect x="52" y="83" width="254" height="22" rx="7" className="cd-svg-track" />
            <rect x="52" y="83" width={s === 1 ? "254" : "138"} height="22" rx="7" className={`cd-svg-anim ${s === 1 ? "cd-svg-fill-error" : "cd-svg-fill-primary"}`} />
            <text x="52" y="128" className="cd-svg-muted">Native Heap（C++ / 纹理）</text>
            <rect x="52" y="135" width="170" height="16" rx="6" className="cd-svg-fill-warn" />
            <text x="230" y="147" className="cd-svg-txt-warn">XR大头</text>
          </g>

          {/* Right: Whole System LMK */}
          <g opacity={dim(s === 0 || s === 2)}>
            <rect x="356" y="24" width="290" height="142" rx="14" className={`cd-svg-panel ${s === 2 ? "cd-svg-stroke-warn cd-svg-pulse" : "cd-svg-stroke-border"}`} />
            <text x="374" y="49" className="cd-svg-label">整机水位告急 → LMK 杀后台</text>
            <text x="374" y="75" className="cd-svg-muted">Java + Native + EGL + 后台总计</text>
            <rect x="374" y="83" width="254" height="22" rx="7" className="cd-svg-track" />
            <rect x="374" y="83" width={s === 2 ? "244" : "158"} height="22" rx="7" className={`cd-svg-anim ${s === 2 ? "cd-svg-fill-warn" : "cd-svg-fill-ok"}`} />
            <text x="374" y="128" className="cd-svg-muted">Graphics / EGL mtrack</text>
            <rect x="374" y="135" width="196" height="16" rx="6" className="cd-svg-fill-primary" />
            <text x="578" y="147" className="cd-svg-txt-primary">按adj杀</text>
          </g>

          {/* Bottom: Leak baseline curve */}
          <g opacity={dim(s === 3)}>
            <rect x="34" y="182" width="612" height="48" rx="12" className={s === 3 ? "cd-svg-panel-ok cd-svg-pulse" : "cd-svg-panel"} />
            <text x="54" y="210" className="cd-svg-txt-ok">泄漏判据：</text>
            <polyline
              points="146,216 176,192 206,211 236,189 266,204 296,185 326,196"
              fill="none"
              strokeWidth="2.8"
              strokeLinejoin="round"
              className="cd-svg-stroke-error"
            />
            <line x1="146" y1="216" x2="326" y2="196" strokeDasharray="4 3" strokeWidth="1.5" className="cd-svg-stroke-ok" />
            <text x="352" y="210" className="cd-svg-label">多轮操作 GC 后「回落基线」阶梯抬升 = 真泄漏</text>
          </g>
        </svg>
      );
    }

    case "thermal": {
      const markerX = s === 0 ? 150 : s === 1 ? 338 : s === 2 ? 495 : 338;
      const markerY = s === 0 ? 72 : s === 1 ? 76 : s === 2 ? 152 : 76;
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="长稳温控降频阶梯掉帧曲线图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Axes */}
          <line x1="70" y1="186" x2="626" y2="186" className="cd-svg-stroke-border" strokeWidth="1.5" />
          <line x1="70" y1="42" x2="70" y2="186" className="cd-svg-stroke-border" strokeWidth="1.5" />
          <text x="60" y="74" textAnchor="end" className="cd-svg-muted">72fps</text>
          <text x="60" y="118" textAnchor="end" className="cd-svg-muted">58fps</text>
          <text x="60" y="156" textAnchor="end" className="cd-svg-muted">45fps</text>
          <text x="70" y="206" className="cd-svg-muted">0 min</text>
          <text x="245" y="206" textAnchor="middle" className="cd-svg-muted">10 min（丝滑期）</text>
          <text x="372" y="206" textAnchor="middle" className="cd-svg-txt-warn">15–18 min（45°C 拐点）</text>
          <text x="626" y="206" textAnchor="end" className="cd-svg-muted">30 min</text>

          {/* Thermal Wall vertical band */}
          <rect x="315" y="42" width="52" height="144" className={`cd-svg-band-warn ${s === 1 ? "cd-svg-pulse" : ""}`} />

          {/* FPS Step-down curve */}
          <polyline
            points="70,72 280,72 338,76 365,114 445,114 470,152 616,152"
            fill="none"
            strokeWidth="3.5"
            strokeLinejoin="round"
            className={s >= 2 ? "cd-svg-stroke-error" : "cd-svg-stroke-ok"}
          />

          {/* Temp rising dashed curve */}
          <polyline
            points="70,174 220,136 338,94 495,70 616,60"
            fill="none"
            strokeWidth="2.2"
            strokeDasharray="6 4"
            className="cd-svg-stroke-warn cd-svg-flow"
          />

          {/* Highlight marker */}
          <circle cx={markerX} cy={markerY} r="8" className={`${s === 0 ? "cd-svg-fill-ok" : s === 1 ? "cd-svg-fill-warn" : "cd-svg-fill-error"} cd-svg-pulse`} />
          <text x="84" y="34" className="cd-svg-txt-ok">── FPS（台阶式降频）</text>
          <text x="270" y="34" className="cd-svg-txt-warn">- - - thermal_zone 温度上升</text>
          {s === 3 && (
            <text x="626" y="34" textAnchor="end" className="cd-svg-txt-primary">对齐 cpufreq / kgsl 铁证热墙</text>
          )}
          <text x="348" y="230" textAnchor="middle" className="cd-svg-muted">
            前 10 分钟稳态满频 → 触及热保护线后 CPU/GPU 锁频 → 帧率同步呈台阶式下跌
          </text>
        </svg>
      );
    }

    case "asw": {
      const ghost = s === 2 || s === 3;
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="MTP 延迟与 ATW/ASW 补帧重影原理图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Top MTP Chain */}
          <g opacity={s === 0 ? 1 : 0.65}>
            <rect x="34" y="24" width="136" height="44" rx="12" className={`cd-svg-panel-accent ${s === 0 ? "cd-svg-pulse" : ""}`} />
            <text x="102" y="51" textAnchor="middle" className="cd-svg-label">1. 转头传感器</text>
            <line x1="170" y1="46" x2="196" y2="46" strokeWidth="2.2" strokeDasharray="4 3" className="cd-svg-stroke-primary cd-svg-flow" markerEnd="url(#cd-arr-primary)" />

            <rect x="200" y="24" width="136" height="44" rx="12" className="cd-svg-panel" />
            <text x="268" y="51" textAnchor="middle" className="cd-svg-label">2. 姿态预测渲染</text>
            <line x1="336" y1="46" x2="362" y2="46" strokeWidth="2.2" strokeDasharray="4 3" className="cd-svg-stroke-primary cd-svg-flow" markerEnd="url(#cd-arr-primary)" />

            <rect x="366" y="24" width="136" height="44" rx="12" className="cd-svg-panel" />
            <text x="434" y="51" textAnchor="middle" className="cd-svg-label">3. ATW/ASW 扭曲</text>
            <line x1="502" y1="46" x2="528" y2="46" strokeWidth="2.2" strokeDasharray="4 3" className="cd-svg-stroke-ok cd-svg-flow" markerEnd="url(#cd-arr-ok)" />

            <rect x="532" y="24" width="114" height="44" rx="12" className="cd-svg-panel-ok" />
            <text x="589" y="45" textAnchor="middle" className="cd-svg-txt-ok">光子入眼</text>
            <text x="589" y="60" textAnchor="middle" className="cd-svg-muted">&lt; 20ms</text>
          </g>

          {/* Eye View Box */}
          <rect x="34" y="92" width="612" height="106" rx="16" className="cd-svg-panel" />
          <text x="54" y="114" className="cd-svg-muted">
            {ghost ? "ASW 开启且真实仅 45fps → 快速转头目镜重影模拟" : s === 1 ? "关闭 ASW：真实渲染掉到 45fps（直接顿挫）" : "正常渲染：真实 90fps，边缘锐利无重影"}
          </text>
          {ghost && (
            <>
              <rect x="306" y="124" width="88" height="58" rx="14" className="cd-svg-fill-error" opacity="0.28" />
              <rect x="272" y="124" width="88" height="58" rx="14" className="cd-svg-fill-warn" opacity="0.34" />
            </>
          )}
          <rect
            x="290"
            y="124"
            width="88"
            height="58"
            rx="14"
            className={`${ghost ? "cd-svg-fill-warn cd-svg-pulse" : s === 1 ? "cd-svg-fill-error" : "cd-svg-fill-primary"}`}
          />
          <text x="334" y="158" textAnchor="middle" className="cd-svg-on-solid">
            {ghost ? "ASW 90*" : s === 1 ? "45fps" : "90fps"}
          </text>

          {/* Bottom Rule */}
          <text x="340" y="224" textAnchor="middle" className={s === 3 ? "cd-svg-txt-ok" : "cd-svg-muted"}>
            {s === 3
              ? "双态验收铁律：先关 ASW 测真实裸帧率，再开 ASW 验收边缘重影与果冻畸变"
              : "ATW 只修正转头旋转；ASW 会插帧补位移，但会掩盖掉帧并引入边缘重影"}
          </text>
        </svg>
      );
    }

    case "ai-glasses": {
      const items = [
        { x: 34, label: "1. 光学波导", sub: "彩虹纹 / 强光", active: s === 0 },
        { x: 158, label: "2. 语音 VAD", sub: "FA / WER", active: s === 1 },
        { x: 282, label: "3. 端云协同", sub: "弱网 TTFT", active: s === 2 },
        { x: 406, label: "4. FPV 拍摄", sub: "防抖 / 传图", active: s === 3 },
        { x: 530, label: "5. 续航热控", sub: "镜腿温升", active: s === 3 }
      ];
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="AI 眼镜 5 大新增测试维度图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Stylized Glasses Frame */}
          <rect x="190" y="24" width="120" height="62" rx="22" className="cd-svg-panel-accent" strokeWidth="2.5" />
          <rect x="370" y="24" width="120" height="62" rx="22" className="cd-svg-panel-accent" strokeWidth="2.5" />
          <path d="M310 52 Q340 42 370 52" fill="none" strokeWidth="4" className="cd-svg-stroke-primary" />
          <line x1="190" y1="42" x2="110" y2="30" strokeWidth="4" className="cd-svg-stroke-primary" />
          <line x1="490" y1="42" x2="570" y2="30" strokeWidth="4" className="cd-svg-stroke-primary" />
          <text x="250" y="60" textAnchor="middle" className="cd-svg-txt-primary">Waveguide</text>
          <text x="430" y="60" textAnchor="middle" className="cd-svg-txt-primary">FPV + Mic</text>

          {/* 5 Pillars */}
          {items.map((it) => (
            <g key={it.label} opacity={it.active ? 1 : 0.5}>
              <rect
                x={it.x}
                y="114"
                width="116"
                height="96"
                rx="14"
                className={it.active ? "cd-svg-panel-accent cd-svg-pulse" : "cd-svg-panel"}
              />
              <text x={it.x + 58} y="152" textAnchor="middle" className="cd-svg-label">{it.label}</text>
              <text x={it.x + 58} y="178" textAnchor="middle" className={it.active ? "cd-svg-txt-primary" : "cd-svg-muted"}>{it.sub}</text>
            </g>
          ))}
          <text x="340" y="232" textAnchor="middle" className="cd-svg-muted">
            从封闭暗室 VR 头显 → 全天候户外穿戴 AI 眼镜，多出光 / 声 / 网 / 影 / 电热五大硬指标
          </text>
        </svg>
      );
    }

    case "creed-sdk": {
      const layers = [
        { y: 24, name: "Java / Activity 入口", sub: "生命周期与 logcat 异常捕获", active: s === 0, tone: "accent" as LearnTone },
        { y: 66, name: "DEX 字节码层", sub: "隔离过期平台 SDK 调用链", active: s === 0, tone: "accent" as LearnTone },
        { y: 108, name: "云端 HTTPS 鉴权抓包", sub: "确认服务器下线阻塞点", active: s === 1, tone: "warn" as LearnTone },
        { y: 150, name: "Native libUE4.so（64B）", sub: "精准字节级补丁放行离线门控", active: s === 2, tone: "error" as LearnTone },
        { y: 192, name: "UMG UI + 双 Android 版本真机", sub: "全链路冒烟与跨系统兼容性验收", active: s === 3, tone: "ok" as LearnTone }
      ];
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="Creed v70 无源码闭源 SDK 5 层排障图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          <line x1="62" y1="36" x2="62" y2="212" strokeWidth="3" strokeDasharray="6 4" className="cd-svg-stroke-primary cd-svg-flow" markerEnd="url(#cd-arr-primary)" />
          {layers.map((l, idx) => (
            <g key={l.name} opacity={l.active ? 1 : 0.48}>
              <rect
                x="92"
                y={l.y}
                width="552"
                height="34"
                rx="10"
                className={
                  l.active
                    ? l.tone === "ok"
                      ? "cd-svg-panel-ok cd-svg-pulse"
                      : l.tone === "error"
                        ? "cd-svg-panel-err cd-svg-pulse"
                        : l.tone === "warn"
                          ? "cd-svg-panel-warn cd-svg-pulse"
                          : "cd-svg-panel-accent cd-svg-pulse"
                    : "cd-svg-panel"
                }
              />
              <circle cx="62" cy={l.y + 17} r="8" className={l.active ? toneFill(l.tone) : "cd-svg-fill-muted-solid"} />
              <text x="114" y={l.y + 22} className="cd-svg-label">{idx + 1}. {l.name}</text>
              <text x="626" y={l.y + 22} textAnchor="end" className={l.active ? toneText(l.tone) : "cd-svg-muted"}>{l.sub}</text>
            </g>
          ))}
        </svg>
      );
    }

    case "observer": {
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="勇拳冲锋观察者效应剥离堆叠图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          <text x="40" y="38" className="cd-svg-label">勇拳冲锋 12 局表观内存涨幅拆分（总计 1040 MB）</text>

          {/* Full stacked bar */}
          <rect x="40" y="58" width="320" height="44" rx="10" className={`cd-svg-fill-ok ${s === 3 ? "cd-svg-pulse" : ""}`} />
          <rect x="364" y="58" width="76" height="44" rx="6" className={`cd-svg-fill-warn ${s === 1 ? "cd-svg-pulse" : ""}`} opacity={s === 3 ? 0.25 : 1} />
          <rect x="444" y="58" width="84" height="44" rx="6" className={`cd-svg-fill-primary ${s === 1 ? "cd-svg-pulse" : ""}`} opacity={s === 3 ? 0.25 : 1} />
          <rect x="532" y="58" width="108" height="44" rx="8" className={`cd-svg-fill-error ${s === 2 ? "cd-svg-pulse" : ""}`} opacity={s === 3 ? 0.25 : 1} />

          <text x="200" y="85" textAnchor="middle" className="cd-svg-on-solid">真实基线 560 MB</text>
          <text x="402" y="85" textAnchor="middle" className="cd-svg-on-solid">130</text>
          <text x="486" y="85" textAnchor="middle" className="cd-svg-on-solid">150</text>
          <text x="586" y="85" textAnchor="middle" className="cd-svg-on-solid">冷启 200</text>

          {/* Legend Cards */}
          <rect x="40" y="130" width="142" height="68" rx="12" className={`cd-svg-panel-ok ${s === 3 ? "cd-svg-pulse" : ""}`} />
          <text x="111" y="158" textAnchor="middle" className="cd-svg-txt-ok">真实净增</text>
          <text x="111" y="182" textAnchor="middle" className="cd-svg-label">560 MB</text>

          <rect x="196" y="130" width="142" height="68" rx="12" className={`cd-svg-panel-warn ${s === 1 ? "cd-svg-pulse" : ""}`} />
          <text x="267" y="158" textAnchor="middle" className="cd-svg-txt-warn">logcat 抓取</text>
          <text x="267" y="182" textAnchor="middle" className="cd-svg-label">+130 MB</text>

          <rect x="352" y="130" width="142" height="68" rx="12" className={`cd-svg-panel-accent ${s === 1 ? "cd-svg-pulse" : ""}`} />
          <text x="423" y="158" textAnchor="middle" className="cd-svg-txt-primary">MetricTool</text>
          <text x="423" y="182" textAnchor="middle" className="cd-svg-label">+150 MB</text>

          <rect x="508" y="130" width="132" height="68" rx="12" className={`cd-svg-panel-err ${s === 2 ? "cd-svg-pulse" : ""}`} />
          <text x="574" y="158" textAnchor="middle" className="cd-svg-txt-error">首次冷启</text>
          <text x="574" y="182" textAnchor="middle" className="cd-svg-label">+200 MB</text>

          <text x="340" y="226" textAnchor="middle" className={s === 3 ? "cd-svg-txt-ok" : "cd-svg-muted"}>
            {s === 3 ? "剥掉工具虚增（200–300MB）与首局冷启（~200MB），用控制变量证伪假泄漏！" : "观察者效应：测量工具本身吃掉的内存会让表观涨幅严重失真"}
          </text>
        </svg>
      );
    }

    case "edge-pop": {
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="边缘 PoP 加速两段链路延迟真相图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Top row: Direct */}
          <g opacity={s === 0 ? 1 : 0.45}>
            <text x="40" y="34" className="cd-svg-txt-error">优化前（直连跨境）</text>
            <circle cx="88" cy="74" r="24" className="cd-svg-fill-primary" />
            <text x="88" y="79" textAnchor="middle" className="cd-svg-on-solid">玩家</text>
            <line x1="114" y1="74" x2="564" y2="74" strokeWidth="4" strokeDasharray="8 6" className="cd-svg-stroke-error cd-svg-flow" markerEnd="url(#cd-arr-error)" />
            <rect x="242" y="48" width="196" height="24" rx="8" className={`cd-svg-panel-err ${s === 0 ? "cd-svg-pulse" : ""}`} />
            <text x="340" y="65" textAnchor="middle" className="cd-svg-txt-error">258ms · 10% 丢包（登不上）</text>
            <circle cx="592" cy="74" r="24" className="cd-svg-fill-muted-solid" />
            <text x="592" y="79" textAnchor="middle" className="cd-svg-on-solid">源站</text>
          </g>

          {/* Bottom row: Edge PoP */}
          <g opacity={s >= 1 ? 1 : 0.45}>
            <text x="40" y="138" className="cd-svg-txt-ok">接入广州边缘 PoP 后（两段真实链路）</text>
            <circle cx="88" cy="178" r="24" className="cd-svg-fill-primary" />
            <text x="88" y="183" textAnchor="middle" className="cd-svg-on-solid">玩家</text>

            <line x1="114" y1="178" x2="306" y2="178" strokeWidth="4" className="cd-svg-stroke-ok" markerEnd="url(#cd-arr-ok)" />
            <rect x="148" y="148" width="126" height="24" rx="8" className={`cd-svg-panel-ok ${s === 1 ? "cd-svg-pulse" : ""}`} />
            <text x="211" y="165" textAnchor="middle" className="cd-svg-txt-ok">ICMP 30ms · 0%</text>

            <circle cx="340" cy="178" r="28" className={`cd-svg-fill-ok ${s === 1 ? "cd-svg-pulse" : ""}`} />
            <text x="340" y="183" textAnchor="middle" className="cd-svg-on-solid">PoP</text>

            <line x1="370" y1="178" x2="564" y2="178" strokeWidth="4" strokeDasharray="6 4" className="cd-svg-stroke-warn cd-svg-flow" markerEnd="url(#cd-arr-warn)" />
            <rect x="402" y="148" width="132" height="24" rx="8" className={`cd-svg-panel-warn ${s === 2 ? "cd-svg-pulse" : ""}`} />
            <text x="468" y="165" textAnchor="middle" className="cd-svg-txt-warn">回源 ~220ms</text>

            <circle cx="592" cy="178" r="24" className="cd-svg-fill-muted-solid" />
            <text x="592" y="183" textAnchor="middle" className="cd-svg-on-solid">源站</text>
          </g>

          <text x="340" y="230" textAnchor="middle" className={s === 3 ? "cd-svg-txt-primary" : "cd-svg-muted"}>
            端到端业务延迟 ≈ 30ms（接入段）+ 220ms（回源段）= 250ms（光速距离并未缩短）
          </text>
        </svg>
      );
    }

    case "apk-hardening": {
      const cols = [
        { x: 34, title: "1. 未加固裸包", l1: "DEX 2.38MB 明文", l2: "符号可直接导出", active: s === 0, cls: "cd-svg-panel-err", txt: "cd-svg-txt-error" },
        { x: 192, title: "2. 静态壳化", l1: "DEX → 257KB", l2: "metadata 加密", active: s === 1, cls: "cd-svg-panel-warn", txt: "cd-svg-txt-warn" },
        { x: 350, title: "3. 动态防注入", l1: "挂 Frida / GG", l2: "实测拦截能力", active: s === 2, cls: "cd-svg-panel-accent", txt: "cd-svg-txt-primary" },
        { x: 508, title: "4. 风控实锤", l1: "antihook_frida", l2: "服务端落库闭环", active: s === 3, cls: "cd-svg-panel-ok", txt: "cd-svg-txt-ok" }
      ];
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="UniSec Android APK 加固静动态验收闭环图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {cols.map((c, i) => (
            <g key={c.title} opacity={c.active ? 1 : 0.5}>
              <rect x={c.x} y="56" width="138" height="122" rx="14" className={`${c.cls} ${c.active ? "cd-svg-pulse" : ""}`} />
              <text x={c.x + 69} y="92" textAnchor="middle" className={c.txt}>{c.title}</text>
              <text x={c.x + 69} y="122" textAnchor="middle" className="cd-svg-label">{c.l1}</text>
              <text x={c.x + 69} y="148" textAnchor="middle" className="cd-svg-muted">{c.l2}</text>
              {i < 3 && (
                <line x1={c.x + 139} y1="117" x2={c.x + 157} y2="117" strokeWidth="2.5" strokeDasharray="4 3" className="cd-svg-stroke-primary cd-svg-flow" markerEnd="url(#cd-arr-primary)" />
              )}
            </g>
          ))}
          <text x="340" y="216" textAnchor="middle" className="cd-svg-muted">
            静态（GDA / IDA64）+ 动态（Frida / GG）+ 服务端上报核验 → 杜绝「只打壳不报警」的假加固
          </text>
        </svg>
      );
    }

    case "unity-profiler": {
      const cpuFull = s === 1;
      const gpuFull = s === 2;
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="Unity Profiler CPU 与 GPU 瓶颈判定图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          <text x="40" y="42" className="cd-svg-label">CPU 主线程时间轴</text>
          <rect x="40" y="54" width={cpuFull ? 540 : gpuFull ? 210 : 280} height="38" rx="10" className={`cd-svg-anim ${cpuFull ? "cd-svg-fill-warn cd-svg-pulse" : "cd-svg-fill-primary"}`} />
          <text x={cpuFull ? 310 : 145} y="78" textAnchor="middle" className="cd-svg-on-solid">
            {cpuFull ? "脚本 / GC / DrawCall 爆满!" : "Update + DrawCall"}
          </text>
          {gpuFull && (
            <>
              <rect x="256" y="54" width="324" height="38" rx="10" className="cd-svg-fill-error cd-svg-pulse" />
              <text x="418" y="78" textAnchor="middle" className="cd-svg-on-solid">Gfx.WaitForPresent（傻等 GPU）</text>
            </>
          )}

          <text x="40" y="130" className="cd-svg-label">GPU 渲染时间轴</text>
          <rect x="40" y="142" width={gpuFull ? 540 : cpuFull ? 210 : 280} height="38" rx="10" className={`cd-svg-anim ${gpuFull ? "cd-svg-fill-error cd-svg-pulse" : "cd-svg-fill-ok"}`} />
          <text x={gpuFull ? 310 : 145} y="166" textAnchor="middle" className="cd-svg-on-solid">
            {gpuFull ? "Shader / Overdraw / 分辨率压满!" : "顶点 & 像素着色"}
          </text>
          {cpuFull && (
            <rect x="256" y="142" width="324" height="38" rx="10" className="cd-svg-track" />
          )}
          {cpuFull && <text x="418" y="166" textAnchor="middle" className="cd-svg-muted">GPU 空闲等指令</text>}

          <rect x="40" y="198" width="600" height="32" rx="10" className={s === 3 ? "cd-svg-panel-ok cd-svg-pulse" : "cd-svg-panel"} />
          <text x="340" y="219" textAnchor="middle" className={s === 3 ? "cd-svg-txt-ok" : "cd-svg-muted"}>
            {s === 3 ? "Memory Profiler：拍 Snapshot A/B 做 Diff，揪出未卸载 Texture / AssetBundle" : "快判法：分辨率砍半帧率暴涨 = GPU 瓶颈；纹丝不动 = CPU 瓶颈"}
          </text>
        </svg>
      );
    }

    case "state-vs-lockstep": {
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="帧同步 Lockstep 与状态同步对比图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* Left: Lockstep */}
          <g opacity={s === 0 || s === 1 || s === 3 ? 1 : 0.64}>
            <rect x="34" y="26" width="296" height="168" rx="14" className={`cd-svg-panel ${s === 1 ? "cd-svg-stroke-error cd-svg-pulse" : s === 0 ? "cd-svg-stroke-primary cd-svg-pulse" : "cd-svg-stroke-border"}`} />
            <text x="182" y="54" textAnchor="middle" className="cd-svg-label">帧同步（Lockstep）</text>
            <text x="182" y="76" textAnchor="middle" className="cd-svg-muted">只传「按键指令」· 各端本地演算</text>
            <rect x="58" y="96" width="90" height="38" rx="10" className="cd-svg-fill-primary" />
            <text x="103" y="120" textAnchor="middle" className="cd-svg-on-solid">端 A</text>
            <rect x="216" y="96" width="90" height="38" rx="10" className={s === 1 ? "cd-svg-fill-error" : "cd-svg-fill-primary"} />
            <text x="261" y="120" textAnchor="middle" className="cd-svg-on-solid">{s === 1 ? "端 B ≠ A" : "端 B"}</text>
            <line x1="152" y1="115" x2="212" y2="115" strokeWidth="2.5" strokeDasharray="4 3" className="cd-svg-stroke-primary cd-svg-flow" />
            <text x="182" y="166" textAnchor="middle" className={s === 1 ? "cd-svg-txt-error" : "cd-svg-txt-ok"}>
              {s === 1 ? "浮点误差 → 双端位置分裂 (Desync)!" : "极低带宽 · MOBA / 格斗 / RTS"}
            </text>
          </g>

          {/* Right: State Sync */}
          <g opacity={s === 2 || s === 3 ? 1 : 0.64}>
            <rect x="350" y="26" width="296" height="168" rx="14" className={`cd-svg-panel ${s === 2 ? "cd-svg-stroke-ok cd-svg-pulse" : "cd-svg-stroke-border"}`} />
            <text x="498" y="54" textAnchor="middle" className="cd-svg-label">状态同步（State Sync）</text>
            <text x="498" y="76" textAnchor="middle" className="cd-svg-muted">权威服务器算完 → 广播最终状态</text>
            <rect x="438" y="92" width="120" height="34" rx="10" className="cd-svg-fill-ok" />
            <text x="498" y="114" textAnchor="middle" className="cd-svg-on-solid">权威服务器</text>
            <line x1="472" y1="126" x2="424" y2="148" strokeWidth="2.2" strokeDasharray="4 3" className="cd-svg-stroke-ok cd-svg-flow" />
            <line x1="524" y1="126" x2="572" y2="148" strokeWidth="2.2" strokeDasharray="4 3" className="cd-svg-stroke-ok cd-svg-flow" />
            <text x="498" y="166" textAnchor="middle" className="cd-svg-txt-ok">强抗作弊 · 吃带宽 · MMO / 吃鸡</text>
          </g>

          <text x="340" y="224" textAnchor="middle" className="cd-svg-muted">
            帧同步用「定点数 + 同种子」防 Desync；状态同步靠「客户端预测 + 插值」保手感
          </text>
        </svg>
      );
    }

    case "cockpit-hil": {
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="智能座舱 AAOS+QNX 双域隔离与 HIL 台架图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {/* SoC Container */}
          <rect x="34" y="24" width="416" height="196" rx="16" className="cd-svg-panel" />
          <text x="242" y="48" textAnchor="middle" className="cd-svg-muted">单颗高通座舱芯片 (SoC)</text>

          {/* QNX Safe Domain */}
          <rect x="52" y="62" width="176" height="90" rx="14" className={`cd-svg-panel-ok ${s === 1 || s === 3 ? "cd-svg-pulse" : ""}`} />
          <text x="140" y="94" textAnchor="middle" className="cd-svg-txt-ok">QNX 实时安全域</text>
          <text x="140" y="118" textAnchor="middle" className="cd-svg-label">仪表盘 / 倒车 / 告警</text>
          <text x="140" y="138" textAnchor="middle" className="cd-svg-txt-ok">红线：0 黑屏</text>

          {/* Firewall */}
          <rect x="236" y="62" width="12" height="90" rx="6" className="cd-svg-fill-primary" />

          {/* AAOS Infotainment Domain */}
          <rect x="256" y="62" width="176" height="90" rx="14" className={`cd-svg-panel-accent ${s === 3 ? "cd-svg-panel-err cd-svg-pulse" : s === 1 ? "cd-svg-pulse" : ""}`} />
          <text x="344" y="94" textAnchor="middle" className={s === 3 ? "cd-svg-txt-error" : "cd-svg-txt-primary"}>
            {s === 3 ? "AAOS 崩溃重启!" : "AAOS 娱乐域"}
          </text>
          <text x="344" y="118" textAnchor="middle" className="cd-svg-label">导航 / 影音 / 应用</text>
          <text x="344" y="138" textAnchor="middle" className="cd-svg-muted">不影响左侧安全域</text>

          {/* Hypervisor Base */}
          <rect x="52" y="166" width="380" height="36" rx="10" className={`cd-svg-fill-primary ${s === 0 ? "cd-svg-pulse" : ""}`} />
          <text x="242" y="189" textAnchor="middle" className="cd-svg-on-solid">Hypervisor 硬件虚拟化强隔离层</text>

          {/* HIL Bench */}
          <line x1="484" y1="122" x2="452" y2="122" strokeWidth="3" strokeDasharray="5 3" className="cd-svg-stroke-warn cd-svg-flow" markerEnd="url(#cd-arr-warn)" />
          <rect x="486" y="54" width="160" height="136" rx="14" className={`cd-svg-panel-warn ${s === 2 ? "cd-svg-pulse" : ""}`} />
          <text x="566" y="88" textAnchor="middle" className="cd-svg-txt-warn">HIL 故障注入台架</text>
          <text x="566" y="116" textAnchor="middle" className="cd-svg-label">• CAN 报文异常</text>
          <text x="566" y="140" textAnchor="middle" className="cd-svg-label">• 12V 瞬时掉电</text>
          <text x="566" y="164" textAnchor="middle" className="cd-svg-label">• 传感器断线</text>
        </svg>
      );
    }

    case "hw-efficiency": {
      const stages = [
        { x: 34, label: "1. 人工痛点", sub: "拔插 / 盯屏 / 漏日志", active: s === 0, cls: "cd-svg-panel-err", txt: "cd-svg-txt-error" },
        { x: 192, label: "2. 程控继电器", sub: "脚本断电 + ADB 巡检", active: s === 1, cls: "cd-svg-panel-accent", txt: "cd-svg-txt-primary" },
        { x: 350, label: "3. 自动抓现场", sub: "logcat / tombstone", active: s === 2, cls: "cd-svg-panel-warn", txt: "cd-svg-txt-warn" },
        { x: 508, label: "4. 夜间无人值守", sub: "数百轮压测出报告", active: s === 3, cls: "cd-svg-panel-ok", txt: "cd-svg-txt-ok" }
      ];
      return (
        <svg viewBox="0 0 680 248" className="cd-learn-svg" role="img" aria-label="硬件测试程控自动化闭环图">
          <SvgDefs />
          <rect x="0" y="0" width="680" height="248" rx="16" className="cd-svg-bg" />
          {stages.map((st, i) => (
            <g key={st.label} opacity={st.active ? 1 : 0.5}>
              <rect x={st.x} y="56" width="138" height="122" rx="14" className={`${st.cls} ${st.active ? "cd-svg-pulse" : ""}`} />
              <text x={st.x + 69} y="96" textAnchor="middle" className={st.txt}>{st.label}</text>
              <text x={st.x + 69} y="132" textAnchor="middle" className="cd-svg-label">{st.sub}</text>
              {i < 3 && (
                <line x1={st.x + 139} y1="117" x2={st.x + 157} y2="117" strokeWidth="2.5" strokeDasharray="4 3" className="cd-svg-stroke-primary cd-svg-flow" markerEnd="url(#cd-arr-primary)" />
              )}
            </g>
          ))}
          <text x="340" y="216" textAnchor="middle" className="cd-svg-muted">
            核心工程防呆：ADB 断连自愈重试 + 仅异常轮次全量归档防爆盘
          </text>
        </svg>
      );
    }
  }
};

const GenericDiagramSvg: React.FC<{ spec: LearnLabSpec; stepIndex: number }> = ({
  spec,
  stepIndex
}) => {
  const activeStep = spec.steps[stepIndex];
  const hi = new Set(activeStep?.highlightIds ?? []);

  if (spec.diagramKind === "pipeline" && spec.pipelineNodes && spec.pipelineNodes.length > 0) {
    const nodes = spec.pipelineNodes.slice(0, 8);
    if (nodes.length >= 5) {
      const cols = Math.ceil(nodes.length / 2);
      const gapX = 18;
      const gapY = 24;
      const padX = 32;
      const padY = 26;
      const totalW = 680 - padX * 2;
      const nodeW = Math.floor((totalW - gapX * (cols - 1)) / cols);
      const nodeH = 112;
      const h = padY * 2 + nodeH * 2 + gapY;
      return (
        <svg viewBox={`0 0 680 ${h}`} className="cd-learn-svg" role="img" aria-label={spec.title}>
          <SvgDefs />
          <rect x="0" y="0" width="680" height={h} rx="16" className="cd-svg-bg" />
          {nodes.map((node, i) => {
            const row = Math.floor(i / cols);
            const col = i % cols;
            const x = padX + col * (nodeW + gapX);
            const y = padY + row * (nodeH + gapY);
            const isHi = hi.size > 0 ? hi.has(node.id) : i === Math.min(stepIndex, nodes.length - 1);
            const hasRightArrow = col < cols - 1 && i + 1 < nodes.length;
            return (
              <g key={node.id} opacity={isHi ? 1 : 0.62}>
                <rect
                  x={x}
                  y={y}
                  width={nodeW}
                  height={nodeH}
                  rx="14"
                  className={isHi ? "cd-svg-panel-accent cd-svg-pulse" : "cd-svg-panel"}
                />
                <circle cx={x + nodeW / 2} cy={y + 28} r="12" className={isHi ? toneFill(node.tone) : "cd-svg-fill-muted-solid"} />
                <text x={x + nodeW / 2} y={y + 32} textAnchor="middle" className="cd-svg-on-solid">{i + 1}</text>
                <text x={x + nodeW / 2} y={y + 62} textAnchor="middle" className="cd-svg-label">{node.title}</text>
                {node.sub && (
                  <text x={x + nodeW / 2} y={y + 86} textAnchor="middle" className="cd-svg-muted">{node.sub}</text>
                )}
                {hasRightArrow && (
                  <line
                    x1={x + nodeW + 2}
                    y1={y + nodeH / 2}
                    x2={x + nodeW + gapX - 3}
                    y2={y + nodeH / 2}
                    strokeWidth="2.2"
                    strokeDasharray="4 3"
                    className="cd-svg-stroke-primary cd-svg-flow"
                    markerEnd="url(#cd-arr-primary)"
                  />
                )}
              </g>
            );
          })}
        </svg>
      );
    }
    const gap = 22;
    const totalW = 612;
    const nodeW = Math.floor((totalW - gap * (nodes.length - 1)) / nodes.length);
    return (
      <svg viewBox="0 0 680 236" className="cd-learn-svg" role="img" aria-label={spec.title}>
        <SvgDefs />
        <rect x="0" y="0" width="680" height="236" rx="16" className="cd-svg-bg" />
        {nodes.map((node, i) => {
          const x = 34 + i * (nodeW + gap);
          const isHi = hi.size > 0 ? hi.has(node.id) : i === Math.min(stepIndex, nodes.length - 1);
          return (
            <g key={node.id} opacity={isHi ? 1 : 0.6}>
              <rect
                x={x}
                y="58"
                width={nodeW}
                height="120"
                rx="14"
                className={isHi ? "cd-svg-panel-accent cd-svg-pulse" : "cd-svg-panel"}
              />
              <circle cx={x + nodeW / 2} cy="88" r="12" className={isHi ? toneFill(node.tone) : "cd-svg-fill-muted-solid"} />
              <text x={x + nodeW / 2} y="92" textAnchor="middle" className="cd-svg-on-solid">{i + 1}</text>
              <text x={x + nodeW / 2} y="124" textAnchor="middle" className="cd-svg-label">{node.title}</text>
              {node.sub && (
                <text x={x + nodeW / 2} y="148" textAnchor="middle" className="cd-svg-muted">{node.sub}</text>
              )}
              {i < nodes.length - 1 && (
                <line
                  x1={x + nodeW + 2}
                  y1="118"
                  x2={x + nodeW + gap - 4}
                  y2="118"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                  className="cd-svg-stroke-primary cd-svg-flow"
                  markerEnd="url(#cd-arr-primary)"
                />
              )}
            </g>
          );
        })}
      </svg>
    );
  }

  if (spec.diagramKind === "compare" && spec.compareData) {
    const rows = spec.compareData.rows.slice(0, 8);
    const h = Math.max(248, 76 + rows.length * 42 + 16);
    return (
      <svg viewBox={`0 0 680 ${h}`} className="cd-learn-svg" role="img" aria-label={spec.title}>
        <SvgDefs />
        <rect x="0" y="0" width="680" height={h} rx="16" className="cd-svg-bg" />
        <rect x="190" y="20" width="218" height="32" rx="10" className="cd-svg-fill-primary" />
        <text x="299" y="41" textAnchor="middle" className="cd-svg-on-solid">{spec.compareData.leftTitle}</text>
        <rect x="424" y="20" width="222" height="32" rx="10" className="cd-svg-fill-ok" />
        <text x="535" y="41" textAnchor="middle" className="cd-svg-on-solid">{spec.compareData.rightTitle}</text>
        {rows.map((row, i) => {
          const y = 66 + i * 42;
          const isHi = hi.size > 0 ? hi.has(row.id) : i === stepIndex % rows.length;
          return (
            <g key={row.id} opacity={isHi ? 1 : 0.62}>
              <rect x="34" y={y} width="612" height="34" rx="10" className={isHi ? "cd-svg-panel-accent cd-svg-pulse" : "cd-svg-panel"} />
              <text x="52" y={y + 21} className="cd-svg-label">{row.aspect}</text>
              <text x="299" y={y + 21} textAnchor="middle" className="cd-svg-muted">{row.left}</text>
              <text x="535" y={y + 21} textAnchor="middle" className="cd-svg-muted">{row.right}</text>
            </g>
          );
        })}
      </svg>
    );
  }

  if (spec.diagramKind === "timeline" && spec.timelineLanes && spec.timelineLanes.length > 0) {
    const lanes = spec.timelineLanes.slice(0, 6);
    const marker = spec.timelineMarker;
    const h = Math.max(248, 56 + lanes.length * 46 + 18);
    return (
      <svg viewBox={`0 0 680 ${h}`} className="cd-learn-svg" role="img" aria-label={spec.title}>
        <SvgDefs />
        <rect x="0" y="0" width="680" height={h} rx="16" className="cd-svg-bg" />
        {marker && (
          <g>
            <line
              x1={150 + (marker.pct / 100) * 480}
              y1="26"
              x2={150 + (marker.pct / 100) * 480}
              y2={h - 24}
              strokeDasharray="6 4"
              strokeWidth="2"
              className="cd-svg-stroke-error"
            />
            <text x={150 + (marker.pct / 100) * 480} y="20" textAnchor="middle" className="cd-svg-txt-error">
              {marker.label}
            </text>
          </g>
        )}
        {lanes.map((lane, i) => {
          const y = 44 + i * 46;
          const x = 150 + (Math.max(0, Math.min(95, lane.startPct)) / 100) * 480;
          const w = Math.max(24, (Math.max(5, Math.min(100, lane.widthPct)) / 100) * 480);
          const isHi = hi.size > 0 ? hi.has(lane.id) : i === stepIndex % lanes.length;
          return (
            <g key={lane.id} opacity={isHi ? 1 : 0.62}>
              <text x="138" y={y + 20} textAnchor="end" className="cd-svg-label">{lane.label}</text>
              <rect x="150" y={y} width="480" height="30" rx="9" className="cd-svg-track" />
              <rect x={x} y={y} width={Math.min(630 - x, w)} height="30" rx="9" className={`${toneFill(lane.tone)} ${isHi ? "cd-svg-pulse" : ""}`} />
              <text x={Math.min(622, x + Math.min(630 - x, w) / 2)} y={y + 20} textAnchor="middle" className="cd-svg-on-solid">
                {lane.valueText}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  const layers = (spec.layerItems ?? []).slice(0, 8);
  const lh = Math.max(248, 36 + layers.length * 42 + 20);
  return (
    <svg viewBox={`0 0 680 ${lh}`} className="cd-learn-svg" role="img" aria-label={spec.title}>
      <SvgDefs />
      <rect x="0" y="0" width="680" height={lh} rx="16" className="cd-svg-bg" />
      <line x1="60" y1="36" x2="60" y2={lh - 30} strokeWidth="3" strokeDasharray="6 4" className="cd-svg-stroke-primary cd-svg-flow" markerEnd="url(#cd-arr-primary)" />
      {layers.map((layer, i) => {
        const y = 26 + i * 42;
        const isHi = hi.size > 0 ? hi.has(layer.id) : i === stepIndex % Math.max(1, layers.length);
        return (
          <g key={layer.id} opacity={isHi ? 1 : 0.62}>
            <rect x="92" y={y} width="552" height="34" rx="10" className={isHi ? "cd-svg-panel-accent cd-svg-pulse" : "cd-svg-panel"} />
            <circle cx="60" cy={y + 17} r="8" className={isHi ? toneFill(layer.tone) : "cd-svg-fill-muted-solid"} />
            <text x="114" y={y + 22} className="cd-svg-label">{layer.title}</text>
            <text x="624" y={y + 22} textAnchor="end" className={isHi ? toneText(layer.tone) : "cd-svg-muted"}>{layer.tag || layer.sub}</text>
          </g>
        );
      })}
    </svg>
  );
};

export const LearnDiagramView: React.FC<{
  spec: LearnLabSpec;
  activeStepIndex: number;
}> = ({ spec, activeStepIndex }) => {
  if (spec.diagramKind === "custom-track-b" && spec.variant) {
    return <TrackBDiagramSvg variant={spec.variant} step={activeStepIndex} />;
  }
  return <GenericDiagramSvg spec={spec} stepIndex={activeStepIndex} />;
};
