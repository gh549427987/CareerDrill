import type { LearnLabSpec } from "./learnLabTypes";

export const TRACK_B_LABS: Record<string, LearnLabSpec> = {
  "Q-046": {
    questionId: "Q-046",
    engine: "signal-lab",
    variant: "vsync",
    title: "VSync 窗口与掉帧（Jank）仿真器",
    subtitle: "拖高主线程或 RenderThread 耗时，亲眼看错过 11.1ms / 16.6ms 窗口怎么掉帧",
    source: "builtin",
    controls: [
      {
        kind: "choice",
        id: "refreshHz",
        label: "刷新率",
        options: [
          { value: "60", label: "60Hz (16.6ms)" },
          { value: "90", label: "90Hz (11.1ms)" }
        ],
        defaultValue: "90"
      },
      { kind: "slider", id: "mainMs", label: "主线程耗时", min: 1, max: 18, step: 0.5, defaultValue: 5.5, unit: "ms" },
      { kind: "slider", id: "renderMs", label: "RenderThread 耗时", min: 1, max: 14, step: 0.5, defaultValue: 3.5, unit: "ms" }
    ],
    diagnosisRules: [],
    defaultDiagnosis: { severity: "ok", headline: "稳在 VSync 节拍内", detail: "双缓冲正常交换，无丢帧。" },
    challenge: {
      label: "动手任务：在 90Hz 下制造一次 Jank 掉帧",
      hint: "把主线程 + RenderThread 总耗时拉到超过 11.1ms",
      when: [{ controlId: "refreshHz", op: "eq", value: "90" }]
    },
    takeaways: [
      "60Hz 帧预算 16.6ms，90Hz 仅 11.1ms；主线程 + RenderThread 任一超窗都会错过 VSync。",
      "掉帧本质是 SurfaceFlinger 在该窗口没拿到新帧，被迫重复展示上一帧。",
      "排查用 Perfetto 看 Choreographer/DrawFrame 长耗时与 Binder/锁阻塞。"
    ]
  },

  "Q-047": {
    questionId: "Q-047",
    engine: "profiler-lab",
    variant: "anr",
    title: "ANR 阈值触发 & traces.txt 锁定位",
    subtitle: "切换事件类型、拉长阻塞时长，再抓出主线程 BLOCKED 持锁点",
    source: "builtin",
    controls: [
      {
        kind: "choice",
        id: "eventType",
        label: "事件类型",
        options: [
          { value: "input", label: "输入事件 (5s)" },
          { value: "broadcast", label: "前台广播 (10s)" },
          { value: "service", label: "前台服务 (20s)" }
        ],
        defaultValue: "input"
      },
      { kind: "slider", id: "blockSec", label: "主线程阻塞", min: 1, max: 22, step: 1, defaultValue: 3, unit: "s" },
      { kind: "toggle", id: "inspectTrace", label: "打开 traces.txt 定位持锁", defaultValue: false }
    ],
    diagnosisRules: [
      {
        when: [
          { controlId: "blockSec", op: "gte", value: 5 },
          { controlId: "eventType", op: "eq", value: "input" },
          { controlId: "inspectTrace", op: "eq", value: true }
        ],
        severity: "error",
        headline: "已定位输入 ANR：main BLOCKED 等待 AudioLock",
        detail: "traces.txt 显示后台线程持锁执行同步 IO，主线程卡死超 5s。"
      },
      {
        when: [
          { controlId: "blockSec", op: "gte", value: 10 },
          { controlId: "eventType", op: "eq", value: "broadcast" },
          { controlId: "inspectTrace", op: "eq", value: true }
        ],
        severity: "error",
        headline: "已定位广播 ANR：主线程持锁超时 >10s",
        detail: "需把耗时逻辑移出 BroadcastReceiver.onReceive。"
      },
      {
        when: [
          { controlId: "blockSec", op: "gte", value: 20 },
          { controlId: "eventType", op: "eq", value: "service" },
          { controlId: "inspectTrace", op: "eq", value: true }
        ],
        severity: "error",
        headline: "已定位服务 ANR：前台服务未响应 >20s",
        detail: "检查主线程 Binder 阻塞或高 CPU 抢占。"
      },
      {
        when: [{ controlId: "inspectTrace", op: "eq", value: true }],
        severity: "ok",
        headline: "主线程未超时，traces.txt 无锁死",
        detail: "试着把阻塞时间拉过当前事件阈值（5s / 10s / 20s）。"
      }
    ],
    defaultDiagnosis: {
      severity: "ok",
      headline: "响应正常",
      detail: "牢记黄金阈值：输入 5s、前台广播 10s、前台服务 20s。"
    },
    challenge: {
      label: "动手任务：触发输入 ANR 并打开 traces.txt 定位锁",
      hint: "选输入事件 + 阻塞 ≥5s + 打开 traces.txt 开关",
      when: [
        { controlId: "eventType", op: "eq", value: "input" },
        { controlId: "blockSec", op: "gte", value: 5 },
        { controlId: "inspectTrace", op: "eq", value: true }
      ]
    },
    takeaways: [
      "三大经典阈值：Input 5s / 前台 Broadcast 10s / 前台 Service 20s。",
      "拿到 traces.txt 先盯 main 线程状态（BLOCKED / WAITING / RUNNABLE），再顺 held by 找持锁者。",
      "除了死锁，主线程同步 IO 和整机高 CPU 抢占也会拖出 ANR。"
    ]
  },

  "Q-048": {
    questionId: "Q-048",
    engine: "profiler-lab",
    variant: "tombstone",
    title: "Native vs Java Crash & tombstone 符号还原",
    subtitle: "用同构建带符号 .so 和 ndk-stack，把天书裸地址还原成代码行号",
    source: "builtin",
    controls: [
      {
        kind: "choice",
        id: "crashType",
        label: "崩溃类型",
        options: [
          { value: "native", label: "Native (SIGSEGV)" },
          { value: "java", label: "Java (Exception)" }
        ],
        defaultValue: "native"
      },
      { kind: "toggle", id: "symbols", label: "匹配同构建带符号 .so", defaultValue: false },
      { kind: "toggle", id: "ndkStack", label: "执行 ndk-stack / addr2line", defaultValue: false }
    ],
    diagnosisRules: [
      {
        when: [{ controlId: "crashType", op: "eq", value: "java" }],
        severity: "ok",
        headline: "Java Crash 自带可读调用栈",
        detail: "logcat 直接打印异常类名与方法行号（混淆需 mapping.txt）。"
      },
      {
        when: [
          { controlId: "crashType", op: "eq", value: "native" },
          { controlId: "symbols", op: "eq", value: true },
          { controlId: "ndkStack", op: "eq", value: true }
        ],
        severity: "ok",
        headline: "已还原：libUE4.so → GameSession::Tick() : Line 418",
        detail: "符号表 BuildId 严格匹配，裸偏移 0x000a3f1c 准确映射到源码行号。"
      },
      {
        when: [
          { controlId: "crashType", op: "eq", value: "native" },
          { controlId: "symbols", op: "eq", value: false },
          { controlId: "ndkStack", op: "eq", value: true }
        ],
        severity: "warn",
        headline: "缺少带符号 .so，ndk-stack 仍无法解析函数名",
        detail: "Release 包通常 stripped；必须从 CI 归档拿同一次构建的 unstripped .so。"
      }
    ],
    defaultDiagnosis: {
      severity: "error",
      headline: "tombstone 仅显示裸地址 #00 pc 000a3f1c libUE4.so",
      detail: "Native 走 SIGSEGV/SIGABRT，无 Java 栈；加载带符号 .so 后用 ndk-stack 还原。"
    },
    challenge: {
      label: "动手任务：成功把 Native 裸地址还原为源码行号",
      hint: "在 Native 模式下同时打开「带符号 .so」和「ndk-stack」",
      when: [
        { controlId: "crashType", op: "eq", value: "native" },
        { controlId: "symbols", op: "eq", value: true },
        { controlId: "ndkStack", op: "eq", value: true }
      ]
    },
    takeaways: [
      "Java Crash 有明确异常栈；Native Crash 走信号（SIGSEGV/SIGABRT），落盘 tombstone。",
      "符号表必须严格匹配同构建 BuildId，用错版本行号会指到错误函数。",
      "常用工具：ndk-stack（批量还原栈）和 addr2line（精准查单个 pc 偏移）。"
    ]
  },

  "Q-049": {
    questionId: "Q-049",
    engine: "profiler-lab",
    variant: "meminfo",
    title: "dumpsys meminfo 分区加压：OOM vs LMK",
    subtitle: "分别推高 Java Heap 和后台内存，亲眼看懂单进程崩 vs 系统强杀后台",
    source: "builtin",
    controls: [
      { kind: "slider", id: "javaMb", label: "Java Heap", min: 80, max: 560, step: 20, defaultValue: 220, unit: "MB" },
      { kind: "slider", id: "nativeMb", label: "Native Heap", min: 60, max: 400, step: 20, defaultValue: 180, unit: "MB" },
      { kind: "slider", id: "eglMb", label: "EGL / Graphics", min: 40, max: 400, step: 20, defaultValue: 120, unit: "MB" },
      { kind: "slider", id: "bgMb", label: "其他后台占用", min: 300, max: 1400, step: 100, defaultValue: 600, unit: "MB" }
    ],
    diagnosisRules: [],
    defaultDiagnosis: { severity: "ok", headline: "水位正常", detail: "区分 Java/Native/EGL 分区。" },
    challenge: {
      label: "动手任务：保持不 OOM，制造一次整机 LMK",
      hint: "Java Heap < 512MB，同时把总内存推到 ≥ 1800MB",
      when: [{ controlId: "javaMb", op: "lt", value: 512 }]
    },
    takeaways: [
      "dumpsys meminfo 必看三块：Java Heap、Native Heap、Graphics/EGL mtrack（XR 游戏大头）。",
      "OOM 是单进程越过堆上限直接抛异常；LMK 是整机低内存按 adj 优先级强杀后台。",
      "排查泄漏要看多轮操作后回落基线是否持续抬升，而不是单次峰值。"
    ]
  },

  "Q-050": {
    questionId: "Q-050",
    engine: "signal-lab",
    variant: "thermal",
    title: "20 分钟温控降频（Thermal）阶梯曲线",
    subtitle: "拖动运行时间并开关主动散热，复现温度→频率→帧率的台阶下跌",
    source: "builtin",
    controls: [
      { kind: "slider", id: "minutes", label: "连续运行时间", min: 0, max: 30, step: 2, defaultValue: 6, unit: "min" },
      { kind: "toggle", id: "cooling", label: "增强散热 / 降亮度", defaultValue: false }
    ],
    diagnosisRules: [],
    defaultDiagnosis: { severity: "ok", headline: "未触及降频线", detail: "满频运行中。" },
    challenge: {
      label: "动手任务：在默认散热下复现温控降频",
      hint: "关闭增强散热，把时间拖到温度 ≥ 45°C",
      when: [{ controlId: "cooling", op: "eq", value: false }]
    },
    takeaways: [
      "温控掉帧最典型特征是「前 10 分钟很丝滑，15-20 分钟后帧率呈台阶式下跌」。",
      "定界必须关联 /sys/class/thermal/thermal_zone* 温度与 cpufreq/kgsl 频率曲线。",
      "若降频后 FPS 同步回落，说明是热功耗墙，而非游戏场景代码突发 Bug。"
    ]
  },

  "Q-051": {
    questionId: "Q-051",
    engine: "signal-lab",
    variant: "asw",
    title: "MTP 延迟与 ATW / ASW 补帧遮瑕实验",
    subtitle: "开着 ASW 看帧率以为很稳，快速转头就能发现果冻重影",
    source: "builtin",
    controls: [
      { kind: "slider", id: "realFps", label: "真实渲染帧率", min: 30, max: 90, step: 5, defaultValue: 50, unit: "fps" },
      { kind: "slider", id: "headSpeed", label: "转头角速度", min: 10, max: 100, step: 10, defaultValue: 40, unit: "°/s" },
      { kind: "toggle", id: "asw", label: "开启 ASW 补帧", defaultValue: true }
    ],
    diagnosisRules: [],
    defaultDiagnosis: { severity: "ok", headline: "体感平稳", detail: "MTP 保持在 20ms 以内。" },
    challenge: {
      label: "动手任务：制造一次「ASW 掩盖掉帧 + 边缘重影」",
      hint: "开启 ASW + 真实帧率 < 60 + 转头速度 ≥ 70",
      when: [{ controlId: "asw", op: "eq", value: true }]
    },
    takeaways: [
      "MTP（Motion-to-Photon）从动头到光子入眼需 < 20ms，超线极易眩晕。",
      "ATW 只修正姿态旋转，ASW 会做运动矢量插帧，两者都会掩盖真实渲染掉帧。",
      "性能摸底验收必须关闭 ASW 看裸跑帧率，再开 ASW 验收畸变与重影边界。"
    ]
  },

  "Q-052": {
    questionId: "Q-052",
    engine: "layer-lab",
    variant: "ai-glasses",
    title: "VR 头显 → AI 眼镜必测 5 大新增维度",
    subtitle: "逐个点亮 AI 眼镜新增硬件探针，对比传统 VR 漏掉的盲区",
    source: "builtin",
    controls: [
      { kind: "toggle", id: "waveguide", label: "光学波导 / 彩虹纹", defaultValue: false },
      { kind: "toggle", id: "vad", label: "VAD 误唤醒 FA/WER", defaultValue: false },
      { kind: "toggle", id: "edgeCloud", label: "端云协同延迟", defaultValue: false },
      { kind: "toggle", id: "fpv", label: "FPV 防抖传输", defaultValue: false },
      { kind: "toggle", id: "battery", label: "全天低功耗模型", defaultValue: false }
    ],
    layers: [
      { id: "waveguide", label: "光学波导显示", sublabel: "亮边 / 彩虹纹 / 强光可读性", controlId: "waveguide", faultNote: "漏测强光下对比度与色散" },
      { id: "vad", label: "麦克风 VAD 链路", sublabel: "误唤醒率 FA & 词错率 WER", controlId: "vad", faultNote: "噪音环境易疯狂误触发" },
      { id: "edgeCloud", label: "端云协同推理", sublabel: "弱网首字延迟 & 超时兜底", controlId: "edgeCloud", faultNote: "弱网下问答体感割裂" },
      { id: "fpv", label: "第一视角 FPV 拍摄", sublabel: "EIS 防抖 & BLE/Wi-Fi 传图", controlId: "fpv", faultNote: "走路拍糊/传图丢包" },
      { id: "battery", label: "全天续航热模型", sublabel: "待机电流 & 镜腿温升", controlId: "battery", faultNote: "镜腿发烫影响佩戴" }
    ],
    diagnosisRules: [
      {
        when: [
          { controlId: "waveguide", op: "eq", value: true },
          { controlId: "vad", op: "eq", value: true },
          { controlId: "edgeCloud", op: "eq", value: true },
          { controlId: "fpv", op: "eq", value: true },
          { controlId: "battery", op: "eq", value: true }
        ],
        severity: "ok",
        headline: "AI 眼镜 5 大新增维度已全覆盖！",
        detail: "相比封闭暗室 VR，轻量化全天候 AI 眼镜多出了光学、语音、端云、拍摄、续航五大硬指标。"
      }
    ],
    defaultDiagnosis: {
      severity: "warn",
      headline: "仍有 AI 眼镜专项维度未点亮",
      detail: "点击左侧/卡片按钮补齐光学波导、VAD、端云延迟、FPV 与低功耗 5 个测试维度。"
    },
    challenge: {
      label: "动手任务：点亮全部 5 个 AI 眼镜新增测试维度",
      hint: "把 5 个开关全部打开",
      when: [
        { controlId: "waveguide", op: "eq", value: true },
        { controlId: "vad", op: "eq", value: true },
        { controlId: "edgeCloud", op: "eq", value: true },
        { controlId: "fpv", op: "eq", value: true },
        { controlId: "battery", op: "eq", value: true }
      ]
    },
    takeaways: [
      "AI 眼镜戴在脸上出门用，比 VR 头显更敏感：镜腿温升与全天续航权重陡增。",
      "语音入口关注 FA（误唤醒率）与 WER（词错率），光学重点看强光波导彩虹纹。",
      "端云协同必须测试断网降级、弱网超时重试以及 FPV 拍摄防抖传图完整性。"
    ]
  },

  "Q-053": {
    questionId: "Q-053",
    engine: "layer-lab",
    variant: "creed-sdk",
    title: "无源码闭源 SDK 分层排障（Creed v70）",
    subtitle: "逐层隔离 Java / DEX / 云端鉴权 / Native libUE4.so，精准锁定 64B 补丁点",
    source: "builtin",
    controls: [
      { kind: "toggle", id: "java", label: "排查 Java 入口", defaultValue: false },
      { kind: "toggle", id: "dex", label: "隔离 DEX 校验", defaultValue: false },
      { kind: "toggle", id: "cloud", label: "抓包云端鉴权", defaultValue: false },
      { kind: "toggle", id: "native", label: "定位 libUE4.so (64B)", defaultValue: false },
      { kind: "toggle", id: "umg", label: "双版本真机回归 UMG", defaultValue: false }
    ],
    layers: [
      { id: "java", label: "Java 层入口", sublabel: "Activity 生命周期与日志", controlId: "java", faultNote: "未确认入口参数" },
      { id: "dex", label: "DEX 字节码层", sublabel: "去除过期 SDK 调用链", controlId: "dex", faultNote: "未隔离 DEX 异常分支" },
      { id: "cloud", label: "云端鉴权抓包", sublabel: "HTTPS 状态码与离线回退", controlId: "cloud", faultNote: "未确认鉴权阻塞源" },
      { id: "native", label: "Native libUE4.so", sublabel: "定位 64B 补丁点", controlId: "native", faultNote: "根因未锁定" },
      { id: "umg", label: "UMG UI + 双机验收", sublabel: "双 Android 版本真机闭环", controlId: "umg", faultNote: "未完成双机回归" }
    ],
    diagnosisRules: [
      {
        when: [
          { controlId: "native", op: "eq", value: true },
          { controlId: "dex", op: "eq", value: true },
          { controlId: "umg", op: "eq", value: true }
        ],
        severity: "ok",
        headline: "Creed v70 单机化闭环完成：64B libUE4.so + DEX + UMG",
        detail: "无源码条件下通过日志与抓包逐层二分，最终在双 Android 版本真机完成验收。"
      }
    ],
    defaultDiagnosis: {
      severity: "warn",
      headline: "正在分层隔离闭源 SDK 故障",
      detail: "先日志/抓包缩小范围，再精准定位 Native libUE4.so 补丁与双机验收。"
    },
    challenge: {
      label: "动手任务：完成 DEX + Native 64B 定位 + 双机验收闭环",
      hint: "同时打开「隔离 DEX 校验」「定位 libUE4.so (64B)」「双版本真机回归 UMG」",
      when: [
        { controlId: "dex", op: "eq", value: true },
        { controlId: "native", op: "eq", value: true },
        { controlId: "umg", op: "eq", value: true }
      ]
    },
    takeaways: [
      "无源码排障铁律：用日志 + 抓包把黑盒切层（Java → DEX → 网络 → Native → UI）。",
      "Creed v70 核心证据：libUE4.so 64B 补丁 + DEX + UMG，零猜测直接靠实测。",
      "修改底层库后必须在双 Android 版本真机验证兼容性，防单一固件巧合通过。"
    ]
  },

  "Q-054": {
    questionId: "Q-054",
    engine: "profiler-lab",
    variant: "observer",
    title: "观察者效应剥离实验（勇拳冲锋 12 局）",
    subtitle: "逐个关掉测试工具与冷启干扰，看清 1GB+ 涨幅里的真实水分",
    source: "builtin",
    controls: [
      { kind: "toggle", id: "logcat", label: "logcat 持续抓取 (+130MB)", defaultValue: true },
      { kind: "toggle", id: "metricTool", label: "MetricTool 采集 (+150MB)", defaultValue: true },
      { kind: "toggle", id: "coldStart", label: "计入首次冷启 (+200MB)", defaultValue: true }
    ],
    diagnosisRules: [],
    defaultDiagnosis: { severity: "warn", headline: "测量含干扰项", detail: "请逐项剥离观察者效应。" },
    challenge: {
      label: "动手任务：剥离全部测量噪音，算出真实涨幅",
      hint: "关闭 logcat、MetricTool 和首次冷启三个开关",
      when: [
        { controlId: "logcat", op: "eq", value: false },
        { controlId: "metricTool", op: "eq", value: false },
        { controlId: "coldStart", op: "eq", value: false }
      ]
    },
    takeaways: [
      "性能测试最大的坑之一就是「测量工具自己吃内存」，即观察者效应。",
      "勇拳冲锋实测：关掉 logcat + MetricTool 量化出 200–300MB 虚增，再剔除首次冷启 ~200MB。",
      "用控制变量法证伪单一归因，才能避免开发白查半天不存在的内存泄漏。"
    ]
  },

  "Q-055": {
    questionId: "Q-055",
    engine: "signal-lab",
    variant: "edge-pop",
    title: "边缘 PoP 加速 Ping 258→30ms 假象拆解",
    subtitle: "切换广州边缘 PoP，一眼看穿「ICMP 降了，大厅仍 250ms」的物理真相",
    source: "builtin",
    controls: [
      { kind: "toggle", id: "edgePop", label: "开启广州边缘 PoP 加速", defaultValue: false }
    ],
    diagnosisRules: [],
    defaultDiagnosis: { severity: "error", headline: "直连高丢包", detail: "入口丢包 10%。" },
    challenge: {
      label: "动手任务：开启广州边缘 PoP，验证回源段延迟未消失",
      hint: "打开「开启广州边缘 PoP 加速」观察分段链路",
      when: [{ controlId: "edgePop", op: "eq", value: true }]
    },
    takeaways: [
      "边缘 PoP 只优化「玩家 → 就近节点」的第一公里，消除入口 10% 丢包并恢复登录。",
      "若游戏大厅/源站仍在海外，PoP → 源站的物理光速回源延迟（~220ms）依然存在。",
      "严禁拿边缘节点的 ICMP Ping RTT 当作端到端业务体验延迟汇报。"
    ]
  },

  "Q-056": {
    questionId: "Q-056",
    engine: "layer-lab",
    variant: "apk-hardening",
    title: "Android APK 加固（UniSec）验收闭环",
    subtitle: "对比加固前后的 DEX 体积、metadata 加密与 Frida Hook 上报",
    source: "builtin",
    controls: [
      { kind: "toggle", id: "dexShrink", label: "DEX 壳化 (2.38MB → 257KB)", defaultValue: false },
      { kind: "toggle", id: "metaCrypt", label: "metadata 加密反 il2cppdumper", defaultValue: false },
      { kind: "toggle", id: "fridaHook", label: "注入 Frida 验 antihook_frida 上报", defaultValue: false }
    ],
    layers: [
      { id: "dexShrink", label: "静态 DEX 壳化（GDA）", sublabel: "classes.dex 2.38MB → 257KB", controlId: "dexShrink", faultNote: "源码明文裸露" },
      { id: "metaCrypt", label: "IL2CPP Metadata（IDA64）", sublabel: "阻止 il2cppdumper 脱符号", controlId: "metaCrypt", faultNote: "符号表可直接导出" },
      { id: "fridaHook", label: "动态防注入（GG/Frida）", sublabel: "核验 antihook_frida / memory_scanned", controlId: "fridaHook", faultNote: "未触发风控上报" }
    ],
    diagnosisRules: [
      {
        when: [
          { controlId: "dexShrink", op: "eq", value: true },
          { controlId: "metaCrypt", op: "eq", value: true },
          { controlId: "fridaHook", op: "eq", value: true }
        ],
        severity: "ok",
        headline: "UniSec 静动态加固验收全部命中！",
        detail: "既挡住静态反编译，又确保动态注入能真实上报风控，防止「假加固」误判。"
      }
    ],
    defaultDiagnosis: {
      severity: "warn",
      headline: "加固验收尚有盲区",
      detail: "必须同时核验静态脱壳难度与动态风控告警上报，避免只看打包成功。"
    },
    challenge: {
      label: "动手任务：完成静动态 3 项核心验收",
      hint: "同时打开 DEX 壳化、metadata 加密与 Frida 注入核验",
      when: [
        { controlId: "dexShrink", op: "eq", value: true },
        { controlId: "metaCrypt", op: "eq", value: true },
        { controlId: "fridaHook", op: "eq", value: true }
      ]
    },
    takeaways: [
      "验收加固不能只看「壳打上了」，要走静态（GDA/IDA64）+ 动态（Frida/GG）双闭环。",
      "真实指标参考：classes.dex 2.38MB → 257KB，metadata 加密后 il2cppdumper 无法直出。",
      "动态侧必核 antihook_frida / memory_scanned 等事件是否真实上报服务端。"
    ]
  },

  "Q-057": {
    questionId: "Q-057",
    engine: "profiler-lab",
    variant: "unity-profiler",
    title: "Unity Mono vs IL2CPP & GC vs 渲染定位",
    subtitle: "切换波形类型与脚本后端，一眼区分周期 GC 尖峰和视角渲染瓶颈",
    source: "builtin",
    controls: [
      {
        kind: "choice",
        id: "bottleneck",
        label: "Profiler 波形",
        options: [
          { value: "gc", label: "周期尖峰 (GC.Alloc)" },
          { value: "render", label: "视角飙高 (Render Thread)" }
        ],
        defaultValue: "gc"
      },
      { kind: "toggle", id: "il2cpp", label: "使用 IL2CPP AOT 后端", defaultValue: true }
    ],
    diagnosisRules: [
      {
        when: [{ controlId: "bottleneck", op: "eq", value: "gc" }],
        severity: "warn",
        headline: "GC 瓶颈：周期性帧尖峰 + GC.Alloc 飙高",
        detail: "重点排查 Update/协程每帧装箱、字符串拼接或未走对象池。"
      },
      {
        when: [{ controlId: "bottleneck", op: "eq", value: "render" }],
        severity: "error",
        headline: "渲染瓶颈：特定视角 Render Thread / Overdraw 高企",
        detail: "转头面向透明粒子或高面数区域时持续掉帧，需查 Batch/Shader/Overdraw。"
      }
    ],
    defaultDiagnosis: { severity: "ok", headline: "波形切换", detail: "对比 GC 与渲染两种典型特征。" },
    challenge: {
      label: "动手任务：切换到 Render Thread 波形定位渲染瓶颈",
      hint: "选择「视角飙高 (Render Thread)」",
      when: [{ controlId: "bottleneck", op: "eq", value: "render" }]
    },
    takeaways: [
      "IL2CPP 走 AOT 编译更防反编译、性能更好，但易因代码裁剪（Stripping）丢失反射。",
      "GC 卡顿呈「周期性单帧尖峰」，看 GC.Alloc 调用栈；",
      "渲染卡顿呈「跟视角/特效强相关持续高位」，看 Render Thread 与 Overdraw。"
    ]
  },

  "Q-058": {
    questionId: "Q-058",
    engine: "sync-lab",
    variant: "state-vs-lockstep",
    title: "状态同步 vs 帧同步双屏仿真器",
    subtitle: "调高网络抖动或注入浮点误差，直观看懂为什么帧同步怕 Desync",
    source: "builtin",
    controls: [
      { kind: "slider", id: "jitter", label: "网络抖动", min: 10, max: 180, step: 10, defaultValue: 40, unit: "ms" },
      { kind: "toggle", id: "floatDrift", label: "注入跨平台浮点误差", defaultValue: false }
    ],
    diagnosisRules: [],
    defaultDiagnosis: { severity: "ok", headline: "双端同步一致", detail: "无分叉。" },
    challenge: {
      label: "动手任务：在帧同步中触发一次 Desync 分叉",
      hint: "打开「注入跨平台浮点误差」开关",
      when: [{ controlId: "floatDrift", op: "eq", value: true }]
    },
    takeaways: [
      "状态同步重服务端权威裁决 + 客户端插值平滑，不怕轻微浮点差异但带宽较高。",
      "帧同步只传操作输入，带宽极低但极其依赖定点数一致，否则蝴蝶效应全盘 Desync。",
      "测试重点：帧同步测断线追帧与跨机型一致性；状态同步测回滚拉扯与外挂拦截。"
    ]
  },

  "Q-059": {
    questionId: "Q-059",
    engine: "layer-lab",
    variant: "cockpit-hil",
    title: "智能座舱 AAOS+QNX 双系统 & HIL vs 实车",
    subtitle: "切换故障注入场景，看懂安全隔离与 HIL 台架 / 实车路测边界",
    source: "builtin",
    controls: [
      { kind: "toggle", id: "qnxSafe", label: "QNX 安全仪表域隔离", defaultValue: true },
      { kind: "toggle", id: "hilCan", label: "HIL 注入危险 CAN 故障", defaultValue: false },
      { kind: "toggle", id: "roadEnv", label: "实车弱网/多音区/强光", defaultValue: false }
    ],
    layers: [
      { id: "qnxSafe", label: "QNX 硬实时仪表域", sublabel: "车速/告警不受娱乐域崩溃影响", controlId: "qnxSafe", faultNote: "隔离失守会波及驾驶安全" },
      { id: "hilCan", label: "HIL 台架仿真", sublabel: "可重复注入极端危险 CAN 报文", controlId: "hilCan", faultNote: "尚未验证极端总线故障" },
      { id: "roadEnv", label: "实车路测闭环", sublabel: "真实弱网、多音区串音与光照", controlId: "roadEnv", faultNote: "台架无法完全复刻物理环境" }
    ],
    diagnosisRules: [
      {
        when: [
          { controlId: "qnxSafe", op: "eq", value: true },
          { controlId: "hilCan", op: "eq", value: true },
          { controlId: "roadEnv", op: "eq", value: true }
        ],
        severity: "ok",
        headline: "双系统安全隔离 + HIL + 实车矩阵闭环！",
        detail: "极限危险场景放 HIL 可重复跑，真实物理环境放实车兜底。"
      }
    ],
    defaultDiagnosis: {
      severity: "warn",
      headline: "请同时激活 HIL 与实车场景对比边界",
      detail: "确认 QNX 仪表硬实时隔离正常，再对比台架注入与实车路测分工。"
    },
    challenge: {
      label: "动手任务：补齐 QNX 隔离 + HIL 故障注入 + 实车路测",
      hint: "同时打开三个开关",
      when: [
        { controlId: "qnxSafe", op: "eq", value: true },
        { controlId: "hilCan", op: "eq", value: true },
        { controlId: "roadEnv", op: "eq", value: true }
      ]
    },
    takeaways: [
      "智能座舱典型双系统：QNX 管硬实时安全仪表，Android Automotive（AAOS）管娱乐域。",
      "HIL 台架强项是安全、可重复注入危险 CAN 故障和边界电压；",
      "实车路测不可替代之处在于真实弱网切换、多音区声学与强光炫光。"
    ]
  },

  "Q-060": {
    questionId: "Q-060",
    engine: "layer-lab",
    variant: "hw-efficiency",
    title: "多端 / 硬件强依赖测试提效架构",
    subtitle: "逐个开启提效支柱，把慢吞吞的人肉串行硬件回归压下来",
    source: "builtin",
    controls: [
      { kind: "toggle", id: "sim", label: "逻辑下沉仿真 / Mock", defaultValue: false },
      { kind: "toggle", id: "adbFarm", label: "ADB 集群并发装包冒烟", defaultValue: false },
      { kind: "toggle", id: "autoCapture", label: "异常现场日志录屏自动回传", defaultValue: false },
      { kind: "toggle", id: "rfIso", label: "无线频段 / 屏蔽箱隔离", defaultValue: false }
    ],
    layers: [
      { id: "sim", label: "仿真 / Mock 下沉", sublabel: "纯逻辑脱离真机毫秒级跑完", controlId: "sim", faultNote: "全靠真机串联拖慢反馈" },
      { id: "adbFarm", label: "ADB 设备集群并发", sublabel: "多机并发装包 + 冒烟巡检", controlId: "adbFarm", faultNote: "单台串行耗时翻倍" },
      { id: "autoCapture", label: "异常自动取证回传", sublabel: "失败即抓 logcat + 录屏 + dump", controlId: "autoCapture", faultNote: "偶现 Bug 复现成本高" },
      { id: "rfIso", label: "无线频段隔离", sublabel: "降噪保 Wi-Fi/BLE 测试可重复", controlId: "rfIso", faultNote: "环境串扰误报飙升" }
    ],
    diagnosisRules: [
      {
        when: [
          { controlId: "sim", op: "eq", value: true },
          { controlId: "adbFarm", op: "eq", value: true },
          { controlId: "autoCapture", op: "eq", value: true },
          { controlId: "rfIso", op: "eq", value: true }
        ],
        severity: "ok",
        headline: "4 大提效支柱全开，硬件回归耗时压缩至极低！",
        detail: "逻辑下沉省真机、集群并发提吞吐、自动取证省复现、频段隔离控噪音。"
      }
    ],
    defaultDiagnosis: {
      severity: "warn",
      headline: "仍存在串行真机瓶颈与噪音干扰",
      detail: "点亮 4 个架构支柱，查看完整硬件测试提效方案。"
    },
    challenge: {
      label: "动手任务：点亮全部 4 个硬件提效架构支柱",
      hint: "把 4 个开关全部打开",
      when: [
        { controlId: "sim", op: "eq", value: true },
        { controlId: "adbFarm", op: "eq", value: true },
        { controlId: "autoCapture", op: "eq", value: true },
        { controlId: "rfIso", op: "eq", value: true }
      ]
    },
    takeaways: [
      "能不碰真机的逻辑坚决下沉仿真/Mock，把宝贵硬件时间留给真实传感器和渲染。",
      "ADB 集群解决并发吞吐，自动日志录屏回传解决偶现 Bug 定位成本。",
      "无线与蓝牙专项一定要做频段/屏蔽隔离，否则假阳性会摧毁自动化信任度。"
    ]
  }
};
