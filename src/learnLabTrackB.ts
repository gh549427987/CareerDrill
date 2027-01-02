import type { LearnLabSpec } from "./learnLabTypes";

export const TRACK_B_LABS: Record<string, LearnLabSpec> = {
  "Q-046": {
    schemaVersion: 2,
    questionId: "Q-046",
    source: "builtin",
    title: "VSync 垂直同步与掉帧（Jank）原理",
    analogy:
      "把屏幕刷新想象成电影院每 11.1ms 响一次的「检票铃」（90Hz）。App 主线程先写剧本，RenderThread 再上色画片——只要铃响时新画还没交到放映室（SurfaceFlinger），屏幕就只能把上一张旧画再放一遍，眼睛看到的卡顿就是掉帧（Jank）。",
    diagramKind: "custom-track-b",
    variant: "vsync",
    diagramCaption: "一帧必须赶在下一个 VSync 节拍之前完成主线程计算与 RenderThread 提交。",
    steps: [
      {
        id: "normal",
        label: "① 正常节拍",
        caption: "90Hz 下每 11.1ms 来一次 VSync。主线程（5.5ms）+ RenderThread（3.5ms）共 9ms，准时把新帧放进缓冲区，画面丝滑。",
        tone: "ok"
      },
      {
        id: "overrun",
        label: "② 耗时超窗",
        caption: "主线程做了重计算或主线程等锁（如 9ms），加上 RenderThread（5ms）总耗时 14ms，直接跨过了 11.1ms 红线。",
        tone: "warn"
      },
      {
        id: "jank",
        label: "③ 重复旧帧",
        caption: "VSync 铃响时 SurfaceFlinger 发现新帧还没准备好，只好把上一帧再展示一轮——体感瞬间从 90fps 掉到 45fps，这就是 Jank。",
        tone: "error"
      },
      {
        id: "perfetto",
        label: "④ 工具定位",
        caption: "抓一份 Perfetto trace，重点盯 Choreographer#doFrame 和 DrawFrame 两条泳道，一眼就能分清慢在逻辑、锁阻塞还是 GPU 提交。",
        tone: "accent"
      }
    ],
    keyFacts: [
      { label: "60Hz 帧预算", value: "16.6 ms", note: "手机普通屏基准", tone: "accent" },
      { label: "90Hz 帧预算", value: "11.1 ms", note: "高刷 / VR 常见", tone: "warn" },
      { label: "掉帧本质", value: "错过 VSync", note: "重复显示上一帧", tone: "error" },
      { label: "首选工具", value: "Perfetto", note: "看 doFrame / DrawFrame", tone: "ok" }
    ],
    sections: [
      {
        heading: "底层原理拆解：一帧画面怎么跑出来？",
        badge: "核心链路",
        body: "Android 渲染不是一根线程干完的，而是「接力赛」：每次 VSync 信号到来后，Choreographer 唤醒 App 主线程跑输入、动画、measure/layout/draw（生成绘制指令），再交给 RenderThread 编译并提交给 GPU，最后由 SurfaceFlinger 在下一个 VSync 合成上屏。",
        bullets: [
          "两条线程耗时是前后接力的，任一段拖长都会挤爆总预算。",
          "三缓冲（Triple Buffering）能缓解偶发抖动，但会多增加一帧延迟，治标不治本。"
        ]
      },
      {
        heading: "常见误区：帧率平均高 ≠ 不卡顿",
        badge: "避坑重点",
        body: "用户感知卡顿往往不是因为平均 FPS 低，而是个别帧突然超窗（掉帧抖动）。比如 1 秒内有 58 帧只花 8ms，但突然有 2 帧花了 50ms，体感依然会明显「咯噔」一下。",
        bullets: [
          "看流畅度别只报 Avg FPS，要一起看 1% Low FPS、Jank/BigJank 次数和帧间隔方差。",
          "主线程里做 JSON 大解析、同步读磁盘、频繁 GC 都是典型「尖峰杀手」。"
        ]
      },
      {
        heading: "排查四步法：从现象到根因",
        badge: "实战流程",
        body: "遇到卡顿反馈先复现并抓 Perfetto，按「看红帧 → 分线程 → 查状态 → 对代码」收敛：",
        bullets: [
          "先看 Jank 帧落在哪个线程（UI Thread 还是 RenderThread / GPU）。",
          "再看线程颜色状态：绿色 Running（算力不够）、灰色 Sleeping（等锁/Binder）、橙色 Uninterruptible（IO 阻塞）。"
        ]
      }
    ],
    interviewTips: [
      "开口先给帧预算数字（60Hz=16.6ms / 90Hz=11.1ms），再说主线程 + RenderThread → SurfaceFlinger 接力链路。",
      "强调区分「平均帧率」和「帧间隔抖动（Jank）」，体现真实性能测试思维。",
      "顺手提一句排查工具链：Perfetto / systrace 看 doFrame、binder transaction、GC 和 CPU 频率。"
    ]
  },

  "Q-047": {
    schemaVersion: 2,
    questionId: "Q-047",
    source: "builtin",
    title: "ANR 触发机制与 traces.txt 锁定位",
    analogy:
      "主线程像咖啡店里唯一站在前台接单的店员（Looper 按顺序处理消息队列）。如果有人在店员手里塞了一张要熬 6 秒的「查仓库」死任务，或者后台员工反锁了储藏室让店员干等，门口排队的顾客等超过规定时间就会举牌投诉——这就是 ANR。",
    diagramKind: "custom-track-b",
    variant: "anr",
    diagramCaption: "三大 ANR 触发阈值与 traces.txt 顺藤摸瓜定位持锁线程的完整过程。",
    steps: [
      {
        id: "thresholds",
        label: "① 三大阈值",
        caption: "Android 系统给三类关键事件设了死线：点击/输入 5 秒、前台广播 10 秒、前台服务 20 秒。只要主线程超时未回执，立刻弹窗报错。",
        tone: "accent"
      },
      {
        id: "lock",
        label: "② 持锁阻塞",
        caption: "典型场景：后台线程先抢走了 AudioLock 去跑同步磁盘 IO，此时主线程也来申请 AudioLock，瞬间陷入 BLOCKED 干等。",
        tone: "warn"
      },
      {
        id: "trigger",
        label: "③ 触发 ANR",
        caption: "用户手指点了屏幕，输入事件卡在主线程消息队列里动不了。5 秒钟一到，Watchdog 判定主线程失联，强行拉起 ANR 并转储栈。",
        tone: "error"
      },
      {
        id: "trace",
        label: "④ 查 traces.txt",
        caption: "打开 /data/anr/traces.txt，直奔 main 线程看状态（BLOCKED/WAITING/RUNNABLE），顺着「held by thread N」就能精准抓出后台凶手。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "输入事件", value: "5 s", note: "按键 / 触摸无响应", tone: "error" },
      { label: "前台广播", value: "10 s", note: "后台广播 60s", tone: "warn" },
      { label: "前台服务", value: "20 s", note: "后台服务 200s", tone: "accent" },
      { label: "核心证据", value: "traces.txt", note: "盯 main + held by", tone: "ok" }
    ],
    sections: [
      {
        heading: "为什么不一定死锁也会 ANR？",
        badge: "高频追问",
        body: "很多新手以为 ANR 就是死锁，其实只要主线程「不能及时处理完下一个消息」就会触发，常见原因有四大类：",
        bullets: [
          "主线程自身干重活：同步读写文件、SQLite 大查询、大图解码、同步网络请求。",
          "锁竞争 / 死锁：主线程 BLOCKED 等待后台线程持有的锁，或互相等待。",
          "跨进程 Binder 阻塞：主线程同步等另一个卡死的服务进程返回结果。",
          "整机 CPU 抢占 / IO 拥塞：main 线程其实是 RUNNABLE，但系统太忙一直没轮到它执行。"
        ]
      },
      {
        heading: "traces.txt 怎么读最省时间？",
        badge: "三步读栈",
        body: "面对上千行的 traces.txt 不要从头读，按下面顺序 30 秒就能定位方向：",
        bullets: [
          "先搜「Cmd line」确认是目标进程，再找顶部标题含「main」prio=5 的主线程。",
          "看状态词：BLOCKED → 搜 waiting to lock 的锁地址，找 held by 谁；RUNNABLE → 看 CPU 占用率是否飙满。"
        ]
      }
    ],
    interviewTips: [
      "把 5s / 10s / 20s 三个黄金数字准确背出（补充后台 60s / 200s 更显扎实）。",
      "强调「不只查死锁」：同步 IO、Binder 阻塞、整机 CPU 抢占导致抢不到时间片同样会 ANR。",
      "说明如何区分是 App 自己卡还是系统拖慢：对比 traces 里的 CPU load 与 main 线程 RUNNABLE/BLOCKED 状态。"
    ]
  },

  "Q-048": {
    schemaVersion: 2,
    questionId: "Q-048",
    source: "builtin",
    title: "Native vs Java Crash 与 tombstone 符号还原",
    analogy:
      "Java Crash 像是快递盒上贴着清晰中文地址（「主活动.java 第84行空指针」）；而 Native Crash（C/C++）像是只留了一串门牌密码（「libUE4.so 偏移 0x000a3f1c」），必须拿出当年打包时存档的那本「密码本」（带符号 .so）才能翻译回真正的源代码行号。",
    diagramKind: "custom-track-b",
    variant: "tombstone",
    diagramCaption: "Java 异常栈开箱可读；Native 裸地址必须配齐同构建 BuildId 符号表才能还原源码。",
    steps: [
      {
        id: "java",
        label: "① Java Crash",
        caption: "JVM 托管环境发生空指针或越界，logcat 直接打印清晰类名、方法名与行号（若做了代码混淆，用 mapping.txt 反解）。",
        tone: "ok"
      },
      {
        id: "native",
        label: "② Native 裸地址",
        caption: "C/C++ 野指针/越界触发 Linux 信号（SIGSEGV / SIGABRT），系统把寄存器和十六进制偏移写入 /data/tombstones/tombstone_XX。",
        tone: "error"
      },
      {
        id: "symbols",
        label: "③ 匹配符号表",
        caption: "线上 Release 包为了瘦身剥离了符号（stripped），必须从 CI 归档取出同一次构建、BuildId 完全一致的 unstripped .so。",
        tone: "warn"
      },
      {
        id: "restore",
        label: "④ 工具还原行号",
        caption: "运行 ndk-stack 或 addr2line，瞬间把 #00 pc 000a3f1c 翻译为 GameSession::Tick() (GameSession.cpp:418)。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "Java 日志", value: "logcat", note: "混淆需 mapping.txt", tone: "ok" },
      { label: "Native 信号", value: "SIGSEGV", note: "常见 SIGABRT / SIGBUS", tone: "error" },
      { label: "关键校验", value: "BuildId", note: "符号版本必须严丝合缝", tone: "warn" },
      { label: "还原命令", value: "ndk-stack", note: "单地址用 addr2line", tone: "accent" }
    ],
    sections: [
      {
        heading: "为什么 Native 崩溃最难第一时间看懂？",
        badge: "本质差异",
        body: "Java/Kotlin 跑在 ART 虚拟机上，崩溃会被框架优雅捕获并打印调用栈；而 C/C++（如 UE4/Unity 引擎插件、音视频编解码库）直接操作内存地址，非法访问会被内核发信号直接杀掉进程，不留虚拟机上下文。",
        bullets: [
          "SIGSEGV：空指针、野指针或访问已释放内存（最常见）。",
          "SIGABRT：程序主动 assert 失败、abort() 或内存分配器检测到堆破坏。"
        ]
      },
      {
        heading: "为什么「拿错版本符号表」比没符号表更坑？",
        badge: "致命陷阱",
        body: "哪怕只差一次小改动，编译后的函数地址偏移就全变了。用错 .so 还原出来的函数名和行号看起来非常逼真，却会把研发彻底带偏。所以每次还原前必核 BuildId。",
        bullets: [
          "批量还原整份 tombstone 用 ndk-stack -sym ./symbols -dump tombstone_01。",
          "精准查单个偏移行号用 addr2line -f -C -e libUE4.so 0x000a3f1c。"
        ]
      }
    ],
    interviewTips: [
      "清晰对比 Java（ART 异常栈 + mapping.txt）与 Native（Linux 信号 + tombstone + BuildId 匹配的 unstripped .so）。",
      "能顺口说出 SIGSEGV / SIGABRT 区别以及 ndk-stack / addr2line 工具链。",
      "可联动你在 Creed v70 / XR 游戏测试中保留带符号归档与定位 libUE4.so 的实践经验。"
    ]
  },

  "Q-049": {
    schemaVersion: 2,
    questionId: "Q-049",
    source: "builtin",
    title: "dumpsys meminfo 内存分区：OOM vs LMK",
    analogy:
      "把整台手机想象成一栋公寓：每个 App 是一个租户，Java Heap 是租户房间里的书架——书架塞爆了会塌掉（单进程 OOM 崩溃）；而整栋楼的总电闸负荷满了（系统低内存），物业就会按照住户重要程度从低到高逐个拉闸赶人（LMK 强杀后台）。",
    diagramKind: "custom-track-b",
    variant: "meminfo",
    diagramCaption: "分清「单进程 Java 堆上限 → OOM」与「整机内存水位 → LMK」是内存定位的第一步。",
    steps: [
      {
        id: "parts",
        label: "① 三大分区",
        caption: "打开 adb shell dumpsys meminfo <包名>，重点看三块：Java Heap（对象/集合）、Native Heap（C++/纹理缓冲）、Graphics/EGL（GPU 显存映射，XR 游戏大头）。",
        tone: "accent"
      },
      {
        id: "oom",
        label: "② 单进程 OOM",
        caption: "即使手机还有空闲内存，只要你 App 的 Java Heap 撞上单进程上限（例如 512MB），ART 虚拟机直接抛 OutOfMemoryError 崩溃。",
        tone: "error"
      },
      {
        id: "lmk",
        label: "③ 整机 LMK",
        caption: "Native 与 EGL 通常不受 Java 堆上限约束，但它们会疯狂吃掉整机物理 RAM。总内存告急时，内核按 oom_score_adj 优先级优先强杀后台进程。",
        tone: "warn"
      },
      {
        id: "leak",
        label: "④ 判泄漏看基线",
        caption: "不要盯着单次峰值喊泄漏！正确做法是重复进出同一场景 5~10 轮、手动触发 GC 后，观察「回落基线」是否一阶阶持续抬高。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "XR/游戏大头", value: "EGL / Native", note: "常远超 Java Heap", tone: "accent" },
      { label: "OOM 原因", value: "单进程堆满", note: "抛 Java 异常", tone: "error" },
      { label: "LMK 原因", value: "整机告急", note: "按 adj 杀后台", tone: "warn" },
      { label: "泄漏铁证", value: "基线抬升", note: "多轮回落不归位", tone: "ok" }
    ],
    sections: [
      {
        heading: "为什么 XR/游戏 Java Heap 不高却闪退了？",
        badge: "核心洞察",
        body: "这是新手最容易误判的地方：游戏贴图、模型网格、音频解码和 C++ 插件大多住在 Native Heap 和 Graphics/EGL mtrack 里。用 Android Studio 只盯 Java 内存根本看不出异常，进程却已经悄悄触发整机 LMK 被系统秒杀了。",
        bullets: [
          "命令：adb shell dumpsys meminfo <pkg> 看 PSS（按比例分摊后的真实物理内存占用）。",
          "若怀疑 LMK，去 logcat 搜「LowMemoryKiller」或「Killing <pid> (adj ...)」。"
        ]
      },
      {
        heading: "PSS、RSS、VSS 三者用哪个？",
        badge: "概念速记",
        body: "共享系统库（比如 libc.so）会被几十个进程同时引用。日常测试汇报统一盯 PSS，因为它把共享内存按进程数平摊，加总最接近整机真实物理消耗。",
        bullets: [
          "VSS：虚拟内存地址空间（极大，无太大参考价值）。",
          "RSS：含全部共享库的物理内存（会重复统计）。",
          "PSS：比例分摊后的物理内存（性能测试黄金指标）。"
        ]
      }
    ],
    interviewTips: [
      "一口气答清 OOM（单进程堆越界）与 LMK（整机低内存按 adj 强杀）的区别，面试官会立刻觉得你做过真机排查。",
      "强调 XR / Unity / UE 游戏必须同盯 Native Heap 和 Graphics/EGL mtrack，并默认使用 PSS 口径。",
      "补充泄漏判据：多轮同路径回落后基线不降，配合 LeakCanary / hprof 或 Unity Memory Profiler 抓引用链。"
    ]
  },

  "Q-050": {
    schemaVersion: 2,
    questionId: "Q-050",
    source: "builtin",
    title: "长稳压测温控降频（Thermal）阶梯掉帧",
    analogy:
      "运动员跑百米一开始能冲到最快（满频 72fps），但连续高强度跑 15 分钟不散热，身体体温升到保护线（45°C）就会自动放慢脚步防止中暑（CPU/GPU 强制降频）。反映在帧率曲线上，就是非常标志性的「台阶式下跌」。",
    diagramKind: "custom-track-b",
    variant: "thermal",
    diagramCaption: "前 10 分钟满频丝滑，触及热墙后频率与帧率呈现同步「台阶式回落」。",
    steps: [
      {
        id: "warmup",
        label: "① 满频期 (0–10m)",
        caption: "刚开机机身凉爽（32–38°C），CPU/GPU 跑在最高频档位，帧率稳稳贴着 72fps 基准线。",
        tone: "ok"
      },
      {
        id: "wall",
        label: "② 触及温控墙",
        caption: "12–18 分钟后持续高负载让壳温/芯片结温越过阈值（如 45°C），系统 Thermal HAL 开始发出降档指令。",
        tone: "warn"
      },
      {
        id: "stepdown",
        label: "③ 台阶式降频",
        caption: "CPU 大核与 GPU 频率被强行锁到更低档位，渲染耗时瞬间突破帧预算，FPS 出现一阶一阶的下跌（72 → 58 → 45fps）。",
        tone: "error"
      },
      {
        id: "correlate",
        label: "④ 关联曲线定界",
        caption: "同时采集 thermal_zone* 温度、cpufreq/kgsl 频率与 FPS 三条时间轴——若降频点与掉帧点严丝合缝，就能铁证判定是热墙而非代码突变 Bug。",
        tone: "accent"
      }
    ],
    keyFacts: [
      { label: "典型拐点", value: "15–20 min", note: "前期丝滑后期才卡", tone: "warn" },
      { label: "曲线特征", value: "台阶下跌", note: "与频率档位同步", tone: "error" },
      { label: "温度节点", value: "thermal_zone*", note: "sysfs 实时采集", tone: "accent" },
      { label: "频率节点", value: "cpufreq / kgsl", note: "CPU & GPU 锁频证据", tone: "ok" }
    ],
    sections: [
      {
        heading: "怎么一眼区分「代码 Bug 掉帧」还是「温控降频」？",
        badge: "核心定界",
        body: "看时间和形态！如果是某个新特效或内存泄漏导致掉帧，重启后很快或固定在某个场景就卡；而温控降频几乎只发生在连续高负载 15 分钟以上，并且把机器放在散热风扇前或凉下来几分钟，帧率立刻又满血复活。",
        bullets: [
          "必查指标 1：/sys/class/thermal/thermal_zone*/temp（SoC、电池、外壳温度）。",
          "必查指标 2：cpufreq/scaling_cur_freq 与 kgsl-3d0/gpuclk（看频点是否被削顶）。"
        ]
      },
      {
        heading: "为什么 VR/AI 眼镜对温控更敏感？",
        badge: "硬件场景",
        body: "头显和眼镜直接贴在脸颊和镜腿上，人体皮肤对超过 42–45°C 的热感极其明显，而且机身空间极小塞不下大风扇，所以厂商的温控策略会比手机更激进。",
        bullets: [
          "长稳压测不能只测 5 分钟「跑分态」，必须跑满 30 分钟「热平衡稳态」。",
          "汇报数据时标明环境温度、屏幕亮度和是否外接充电（充电发热会大幅提前降频拐点）。"
        ]
      }
    ],
    interviewTips: [
      "记住标志性描述：「前 10 分钟丝滑，15–20 分钟后帧率呈台阶式下跌」，一听就知道踩过真机长稳坑。",
      "给出三轴对齐证据：温度曲线（thermal_zone）+ 频率曲线（cpufreq/kgsl）+ FPS 曲线。",
      "提醒控制实验变量：测热稳态必须固定环境温度、亮度，避免边充边测引入假性降频。"
    ]
  },

  "Q-051": {
    schemaVersion: 2,
    questionId: "Q-051",
    source: "builtin",
    title: "MTP 延迟与 ATW / ASW 补帧遮瑕原理",
    analogy:
      "转动头显时，眼睛期待世界立刻跟着转。如果真实画面来不及画好，ASW 就像一位「手速飞快的临摹师」，根据上一张画和你的转头速度强行猜出一张中间帧塞进去——看起来好像还是 90fps，但快速甩头时物体边缘会出现果冻扭曲和重影。",
    diagramKind: "custom-track-b",
    variant: "asw",
    diagramCaption: "ASW 能靠插帧稳住「表观帧率」，但在真实帧率不足 + 快速转头时会产生边缘重影。",
    steps: [
      {
        id: "mtp",
        label: "① MTP < 20ms",
        caption: "MTP（Motion-to-Photon）是指「脑袋开始动 → 新像素光子进入眼睛」的总延迟，涵盖传感器采样、姿态预测、渲染和屏幕发光，必须压在 20ms 内否则极易眩晕。",
        tone: "accent"
      },
      {
        id: "drop",
        label: "② 裸帧不足",
        caption: "复杂场景导致真实渲染帧率掉到 45fps，每一帧都要等 22ms，原本的流畅度与低延迟双双崩盘。",
        tone: "warn"
      },
      {
        id: "asw",
        label: "③ ASW 补帧重影",
        caption: "开启 ASW（异步空间扭曲）后，系统把 45fps 强行插帧成 90fps 兜底。静态看还行，但快速转头时 UI 边框与高速物体会出现明显重影与果冻畸变。",
        tone: "error"
      },
      {
        id: "dual",
        label: "④ 双态验收",
        caption: "专业 VR 性能验收必须分两遍：先关闭 ASW 摸底裸跑帧率（防遮瑕），再开启 ASW 专门验收快速转头下的边缘重影与畸变边界。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "MTP 红线", value: "< 20 ms", note: "超线易引发 3D 眩晕", tone: "error" },
      { label: "ATW 能力", value: "仅修正旋转", note: "防掉头感，不补平移", tone: "accent" },
      { label: "ASW 能力", value: "运动插帧", note: "补平移但会出重影", tone: "warn" },
      { label: "验收铁律", value: "先关后开", note: "关测裸帧，开验畸变", tone: "ok" }
    ],
    sections: [
      {
        heading: "ATW 和 ASW 到底有什么区别？",
        badge: "高频对比",
        body: "两者都是 XR 里的「救场补帧技术」，但处理的运动维度不一样：",
        bullets: [
          "ATW（异步时间扭曲）：在送显前一瞬间用最新陀螺仪姿态旋转旧画面——只救「转头」，救不了「蹲下/走动/物体移动」。",
          "ASW（异步空间扭曲）：对比前后两帧做光流运动估计，合成全新过渡帧——连位移都能补，代价是可能产生边缘果冻撕裂和重影。"
        ]
      },
      {
        heading: "为什么性能测试最怕「开着 ASW 看帧率」？",
        badge: "遮瑕风险",
        body: "很多团队上线前一看监控工具报 90fps 就欢呼达标，其实引擎早已暗中触发 ASW 在半帧率（45fps）苦苦插帧。玩家一进激烈战斗甩头挥拳，马上会觉得眼晕、边缘发糊。",
        bullets: [
          "摸底报告必须注明 ASW 开关状态，同步记录真实应用渲染帧率（App FPS）与补帧触发占比。"
        ]
      }
    ],
    interviewTips: [
      "开篇甩出 MTP < 20ms 红线和 ATW（旋转）vs ASW（光流插帧含位移）的精准对比。",
      "重点强调「ASW 遮瑕陷阱」：性能摸底必关 ASW 看裸跑能力，体验回归必开 ASW 查边缘重影。"
    ]
  },

  "Q-052": {
    schemaVersion: 2,
    questionId: "Q-052",
    source: "builtin",
    title: "VR 头显 → AI 眼镜必测 5 大新增维度",
    analogy:
      "VR 头显像是在客厅拉上窗帘戴的大耳罩游戏机（封闭、暗光、插着电玩一小时）；而 AI 眼镜是要戴出门挤地铁、顶太阳、随时跟 AI 搭话的全天候随身配饰。多出了「户外光学、吵闹语音、弱网端云、边走边拍、全天续航发热」五座全新大山。",
    diagramKind: "custom-track-b",
    variant: "ai-glasses",
    diagramCaption: "相比封闭暗室 VR，全天候 AI 眼镜必须补齐光学、语音、端云、拍摄、续航 5 层专项验收。",
    steps: [
      {
        id: "optical",
        label: "① 光学波导",
        caption: "不再是封闭暗室屏幕，而是透明光波导叠加真实世界。重点测强光户外可读性、亮边漏光、彩虹纹色散与双目合像对齐。",
        tone: "accent"
      },
      {
        id: "vad",
        label: "② 语音 VAD",
        caption: "眼镜没有大触控屏，语音是主入口。在地铁/风噪下重点测 FA（误唤醒率，一天瞎醒几次）和 WER（词错率，听没听准指令）。",
        tone: "warn"
      },
      {
        id: "cloud",
        label: "③ 端云协同",
        caption: "大模型推理靠云端，地铁进电梯就断网。重点测端云切换首字延迟（TTFT）、弱网超时兜底提示与离线基础指令可用性。",
        tone: "ok"
      },
      {
        id: "fpv_power",
        label: "④ 拍摄与续航",
        caption: "边走边拍要验 FPV 第一视角 EIS 防抖和 BLE/Wi-Fi 传图完整性；全天佩戴更要死磕待机漏电和镜腿贴肤温升。",
        tone: "error"
      }
    ],
    keyFacts: [
      { label: "光学核心", value: "波导 / 彩虹纹", note: "户外强光可读性", tone: "accent" },
      { label: "语音指标", value: "FA & WER", note: "误唤醒率 / 词错率", tone: "warn" },
      { label: "网络核心", value: "端云弱网", note: "首字延迟与降级", tone: "ok" },
      { label: "佩戴红线", value: "镜腿温升", note: "全天候低功耗续航", tone: "error" }
    ],
    sections: [
      {
        heading: "5 大新增维度怎么写成可落地的测试清单？",
        badge: "测试架构",
        body: "面试官问「给你一副 AI 眼镜怎么测」，按「五层由外到内」回答既系统又专业：",
        bullets: [
          "光：强光/逆光/夜间多照度下的波导对比度、彩虹纹、畸变与文字锐度。",
          "声：远近场信噪比、街头风噪、多语种口音下的 FA（误唤醒）与 WER（识别词错）。",
          "网：端侧小模型 vs 云端大模型路由、弱网/断网优雅降级、Wi-Fi 快传断续续传。",
          "影：FPV 走路/跑步 EIS 防抖、拍照瞬时畸变与 HDR、相册同步丢图率。",
          "电/热：典型全天场景功耗模型（待机/听歌/对话/录像）与镜腿触肤温度曲线。"
        ]
      },
      {
        heading: "容易踩的认知坑：个人预研与商业交付边界",
        badge: "严谨表达",
        body: "聊 RayNeo 等 AI 眼镜经历时，坦诚说明哪些是个人预研探索（聚焦功能/交互边界），哪些指标需要实验室标准暗室/声学舱与量产仪器才能标定——这种严谨度在面试里非常加分。",
        bullets: [
          "把「我知道怎么测的工程方法」和「实验室标定级精度」清晰区分。"
        ]
      }
    ],
    interviewTips: [
      "用「VR 是封闭暗室，AI 眼镜是户外全天候穿戴」做开场定性，画面感拉满。",
      "一口气按「光学波导 → 语音 FA/WER → 端云弱网 → FPV 防抖传图 → 低功耗与镜腿温升」5 点展开。"
    ]
  },

  "Q-053": {
    schemaVersion: 2,
    questionId: "Q-053",
    source: "builtin",
    title: "无源码闭源 SDK 分层排障（Creed v70）",
    analogy:
      "修一台没有电路图的进口机器，千万别盲拆乱焊。正确的做法是从外到里用「测电笔」一关关排查：插头通电没（Java 入口）→ 开关卡住没（DEX 校验）→ 外网通没（云端抓包）→ 最后才精准打开主控芯片改那 64 个字节（libUE4.so）。",
    diagramKind: "custom-track-b",
    variant: "creed-sdk",
    diagramCaption: "黑盒无源码排障铁律：从 Java → DEX → 云端 → Native libUE4.so → UI 逐层二分缩范围。",
    steps: [
      {
        id: "java_dex",
        label: "① Java 与 DEX",
        caption: "先从最外层 Activity 生命周期和 logcat 报错入手，定位到失效的第三方平台 SDK 校验分支，在 DEX 字节码层隔离掉过期调用。",
        tone: "accent"
      },
      {
        id: "network",
        label: "② 抓包云端鉴权",
        caption: "通过代理抓包看 HTTPS 鉴权接口返回什么状态码，确认是服务器已下线导致的死锁阻塞，还是本地超时逻辑没做离线兜底。",
        tone: "warn"
      },
      {
        id: "native",
        label: "③ libUE4.so (64B)",
        caption: "逐层缩小范围后，最终锁定底层 Native 库 libUE4.so 里的鉴权门控分支，通过精准 64 字节补丁完成离线逻辑放行。",
        tone: "error"
      },
      {
        id: "verify",
        label: "④ UMG + 双机闭环",
        caption: "修复配套 UMG 界面状态提示，最后必须在两个不同 Android 版本真机上全流程回归验收，杜绝「只有手头这一台机子碰巧能跑」。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "项目场景", value: "Creed v70", note: "无源码单机化修复", tone: "accent" },
      { label: "核心补丁", value: "64B 字节级", note: "libUE4.so 精准定位", tone: "error" },
      { label: "外围闭环", value: "DEX + UMG", note: "去掉过期阻塞与 UI", tone: "warn" },
      { label: "回归要求", value: "双版本真机", note: "跨 Android 系统验收", tone: "ok" }
    ],
    sections: [
      {
        heading: "无源码排障的核心心法：切层二分",
        badge: "方法论",
        body: "没有源码不代表只能靠猜。通过日志、抓包和反汇编把黑盒切成 5 层（Java → DEX → 网络 → Native → UI），每一层都用可证伪的小实验确认「问题是不是在这一层」，很快就能把范围压到一个函数。",
        bullets: [
          "越往外层修改成本越低、风险越小，能外层定界绝不先动底层二进制。",
          "每动一处改动都保留最小 diff 与可回滚备份，方便二分对比验证。"
        ]
      },
      {
        heading: "为什么修完底层库一定要做「双 Android 版本真机」回归？",
        badge: "工程严谨",
        body: "不同 Android 大版本对 .so 加载校验、SELinux 权限、scoped storage 和签名校验的严格程度完全不同，单机跑通可能只是旧固件宽容，双机验收才能证明交付可靠。",
        bullets: [
          "核心验收链路：冷启动 → 跳过离线鉴权 → 主菜单 UMG → 核心对战流程 → 无崩溃退出。"
        ]
      }
    ],
    interviewTips: [
      "把 Creed v70 作为你的「S 级王牌项目故事」，结构化讲清「背景死局 → 5 层二分排障 → 64B libUE4.so + DEX + UMG → 双机真机验收」。",
      "重点突出「靠日志与抓包实测取证，零猜测」的工程定界习惯。"
    ]
  },

  "Q-054": {
    schemaVersion: 2,
    questionId: "Q-054",
    source: "builtin",
    title: "观察者效应剥离（勇拳冲锋 12 局内存）",
    analogy:
      "想称一下一颗草莓有多重，却把它放进一个没归零的铁碗里一起称——报出来「草莓重 200 克」其实全是铁碗的重量！性能测试也一样：用来抓数据的 logcat、采样工具本身都在疯狂吃内存。",
    diagramKind: "custom-track-b",
    variant: "observer",
    diagramCaption: "表观 1040MB 涨幅里，近一半来自测量工具自身开销与首次冷启加载。",
    steps: [
      {
        id: "apparent",
        label: "① 表观 1040MB",
        caption: "最初按常规流程跑完 12 局，监控大盘显示内存飙升了 1GB+，所有人第一反应都是「游戏有严重内存泄漏！」。",
        tone: "error"
      },
      {
        id: "tools",
        label: "② 剥离工具开销",
        caption: "做控制变量对照实验：分别关掉持续抓取的 logcat（约 +130MB）和第三方 MetricTool 采集器（约 +150MB），量化出 200–300MB 的工具虚增。",
        tone: "warn"
      },
      {
        id: "cold",
        label: "③ 剔除首次冷启",
        caption: "再看增量分布：第一局含大量公共资源与 Shader 首次冷启缓存（约 +200MB），后续稳态对局并没有同比例暴涨。",
        tone: "accent"
      },
      {
        id: "baseline",
        label: "④ 真实基线 560MB",
        caption: "剥掉所有水分后，真实内存增长基线落回合理区间。用数据证伪「单一泄漏归因」，避免研发团队白排查好几天假 Bug。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "项目锚点", value: "勇拳冲锋", note: "12 局高强度压测", tone: "accent" },
      { label: "工具虚增", value: "200–300 MB", note: "logcat + MetricTool", tone: "warn" },
      { label: "冷启缓冲", value: "~200 MB", note: "首局一次性加载", tone: "error" },
      { label: "关键方法", value: "控制变量", note: "单因子逐项证伪", tone: "ok" }
    ],
    sections: [
      {
        heading: "什么是性能测试里的「观察者效应」？",
        badge: "核心概念",
        body: "测量行为本身会改变被测系统的状态。开启高频率 logcat、插桩 Profiler、持续截图/录屏、后台挂着采集 Agent，都会额外占用 CPU、IO 和内存——当它们吃掉 200–300MB 时，测试结论就被严重污染了。",
        bullets: [
          "黄金做法：用「极轻量基线对照组」（只留最少系统命令）与「工具组」做 A/B 差值。",
          "如果加了监控工具反而卡顿/爆内存，先把工具自身开销扣除再报给研发。"
        ]
      },
      {
        heading: "为什么「第 1 局」绝对不能算进泄漏斜率？",
        badge: "统计技巧",
        body: "冷启动第 1 局会把字体、通用 UI 图集、音频银行、JIT/Shader 缓存一次性拉进内存，这叫「正当缓存」。判泄漏应该从第 2~3 局进入热稳态后再看曲线斜率是否持续上翘。",
        bullets: [
          "完整报告模板：区分「冷启一次性增量」+「工具观测误差」+「稳态每局净增量」。"
        ]
      }
    ],
    interviewTips: [
      "这是极其出彩的高级测试思维题！能讲出「观察者效应 + 控制变量证伪单一归因」立刻拉开与其他候选人的差距。",
      "报出真实证据量级：勇拳冲锋 12 局压测中量化出 logcat/MetricTool 带来 200–300MB 干扰。"
    ]
  },

  "Q-055": {
    schemaVersion: 2,
    questionId: "Q-055",
    source: "builtin",
    title: "边缘 PoP 加速 258→30ms 假象拆解",
    analogy:
      "你在广州寄快递到海外，原来门口邮局太远经常丢件（258ms + 10% 丢包）；后来家门口新开了一个极速驿站（广州 PoP，30ms 送到，0% 丢件）——你测到驿站的距离高兴坏了，但快递真正飞到海外收件人手里（回源 ~220ms），总时间其实还是 250ms 左右。",
    diagramKind: "custom-track-b",
    variant: "edge-pop",
    diagramCaption: "边缘 PoP 消除的是「第一公里丢包」，并未缩短「PoP → 海外源站」的物理光速距离。",
    steps: [
      {
        id: "direct",
        label: "① 直连丢包",
        caption: "修复前玩家直连海外源站：跨境 RTT 258ms 且伴随 10% 丢包，TCP/登录握手频频超时，玩家根本进不去大厅。",
        tone: "error"
      },
      {
        id: "pop",
        label: "② 接入广州 PoP",
        caption: "接入广州边缘 PoP 后，玩家到 PoP 的 ICMP Ping 瞬间从 258ms 降到 30ms、丢包归零，登录入口终于稳了。",
        tone: "ok"
      },
      {
        id: "backhaul",
        label: "③ 回源段仍在",
        caption: "如果游戏大厅和核心源站依然部署在海外，PoP 节点还要通过专线/骨干网回源 ~220ms——光速受物理距离限制，这段时间凭空消不掉。",
        tone: "warn"
      },
      {
        id: "e2e",
        label: "④ 端到端真相",
        caption: "实际业务体验延迟 = 30ms（接入段）+ 220ms（回源段）≈ 250ms！严禁只拿边缘节点的 ICMP Ping RTT 骗自己和老板。",
        tone: "accent"
      }
    ],
    keyFacts: [
      { label: "修复前直连", value: "258ms / 10%", note: "入口丢包登不上", tone: "error" },
      { label: "PoP 接入段", value: "30ms / 0%", note: "仅优化第一公里", tone: "ok" },
      { label: "回源段延迟", value: "~220 ms", note: "物理距离未缩短", tone: "warn" },
      { label: "验收口径", value: "业务 E2E", note: "禁拿 ICMP 当体验", tone: "accent" }
    ],
    sections: [
      {
        heading: "为什么 ICMP Ping 变低了，但玩家还是觉得慢？",
        badge: "核心拆解",
        body: "Ping 只测到了离你最近的边缘接入点（PoP），如果动态 API、匹配服、实时战斗服还在海外机房，每一个请求依然要飞越半个地球做「回源往返」。",
        bullets: [
          "静态资源 / 登录接入：靠边缘 PoP + 专线优化第一公里丢包就能大幅改善成功率。",
          "动态业务 / 强实时互动：必须靠源站就近部署（海外区服 / 边缘计算）才能真正压低端到端 RTT。"
        ]
      },
      {
        heading: "网络加速验收的正确姿势",
        badge: "避坑清单",
        body: "永远要把「接入层指标」和「业务端到端指标」拆开测、分开报：",
        bullets: [
          "分段抓点：客户端 → PoP RTT、PoP → 源站 RTT、丢包率、重传率。",
          "业务指标：登录成功率、大厅接口 P95 耗时、首帧加载耗时。"
        ]
      }
    ],
    interviewTips: [
      "主动拆穿「258ms 降到 30ms」的假象，证明你不仅看数据，还真懂两段链路与光速物理边界。",
      "总结一句金句：「边缘 PoP 解决的是第一公里丢包与建连成功率，端到端体验必须看业务接口 P95。」"
    ]
  },

  "Q-056": {
    schemaVersion: 2,
    questionId: "Q-056",
    source: "builtin",
    title: "Android APK 加固（UniSec）静动态验收闭环",
    analogy:
      "给房子装防盗门，不能只听工人说「门装好了」就付钱。你要同时做两件事：白天带撬棍看能不能撬开锁芯（静态反编译 GDA / IDA64）；晚上假装小偷翻墙触发红外线，看报警器会不会真往手机发短信（动态 Frida 注入核验风控上报）。",
    diagramKind: "custom-track-b",
    variant: "apk-hardening",
    diagramCaption: "静态防反编译 + 动态防注入并验风控告警上报，才能杜绝「只打壳不报警」的假加固。",
    steps: [
      {
        id: "raw",
        label: "① 明文裸包风险",
        caption: "未加固包直接拖进反编译工具：classes.dex 源码结构一览无余，Unity global-metadata.dat 可直接被导出所有类名与函数名。",
        tone: "error"
      },
      {
        id: "static",
        label: "② 静态壳化+加密",
        caption: "UniSec 加固后，主 DEX 被抽空壳化（体积从 2.38MB 骤降至 257KB）；metadata 加密后 il2cppdumper 彻底无法直接脱符号。",
        tone: "warn"
      },
      {
        id: "dynamic",
        label: "③ 动态注入演练",
        caption: "仅做静态不够！真机挂上 Frida / GG 修改器发起动态 Hook 注入，模拟真实外挂攻击路径，验证客户端是否及时检测并触发拦截。",
        tone: "accent"
      },
      {
        id: "report",
        label: "④ 核验风控上报",
        caption: "去服务端日志实锤核验 antihook_frida、memory_scanned 等事件是否真实落库。既有盾牌又响警报，才算完成闭环验收。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "DEX 壳化变化", value: "2.38MB→257KB", note: "GDA 静态核验", tone: "ok" },
      { label: "静态工具链", value: "GDA / IDA64", note: "防 il2cppdumper", tone: "accent" },
      { label: "动态工具链", value: "Frida / GG", note: "模拟外挂注入", tone: "warn" },
      { label: "服务端实锤", value: "antihook_frida", note: "防假加固漏报", tone: "error" }
    ],
    sections: [
      {
        heading: "什么是「假加固」？为什么只看打包成功很危险？",
        badge: "安全底线",
        body: "常见踩坑是加固平台配置漏勾、加密规则没覆盖到核心 .so、或者客户端检测到了 Frida 却因为网络策略/初始化顺序导致告警事件根本没发到服务端。",
        bullets: [
          "静态必看：主 DEX 体积是否异常缩水、关键逻辑字符串与符号是否不可读。",
          "动态必看：真机拉起 Frida/GG 是否按策略闪退/弹警告，并且服务端收到真实埋点。"
        ]
      },
      {
        heading: "安全加固后的「副作用回归」别忘了",
        badge: "工程完整性",
        body: "壳化和反调试很容易误伤正常玩家（比如部分机型 ROM 自带工具、Root/云手机环境、或者正常性能监控 SDK），验收时必须同步跑全兼容性冒烟。",
        bullets: [
          "关注点：冷启动耗时增加幅度、低版本 Android 闪退率、崩溃栈还能否正常符号还原。"
        ]
      }
    ],
    interviewTips: [
      "报出真实定量锚点：classes.dex 2.38MB → 257KB、metadata 加密防 il2cppdumper、antihook_frida / memory_scanned 事件实锤。",
      "用「静态反编译（GDA/IDA64）+ 动态注入（Frida/GG）+ 服务端风控核验 + 启动性能回归」四步闭环收尾。"
    ]
  },

  "Q-057": {
    schemaVersion: 2,
    questionId: "Q-057",
    source: "builtin",
    title: "Unity Profiler：一眼定界 CPU vs GPU 瓶颈",
    analogy:
      "餐厅出菜卡慢了，只有两种可能：要么是切菜配菜太慢（CPU 瓶颈，厨师炒锅空着等），要么是炒锅火力太小炒不过来（GPU 瓶颈，配菜员端着盘子干等 Gfx.WaitForPresent）。先分清谁在等谁，才能对症下药。",
    diagramKind: "custom-track-b",
    variant: "unity-profiler",
    diagramCaption: "一帧由 CPU 准备指令 + GPU 渲染上屏串联/重叠完成，看清等待条就能秒定瓶颈。",
    steps: [
      {
        id: "pipeline",
        label: "① 一帧流水线",
        caption: "CPU 负责脚本逻辑（Update/Physics/GC）并提交 DrawCall；GPU 负责顶点变换、像素着色（Shader）与光影渲染。",
        tone: "accent"
      },
      {
        id: "cpu",
        label: "② CPU 瓶颈特征",
        caption: "CPU 主线程条被塞得满满当当（脚本尖峰、GC.Alloc、高 DrawCall/SetPass），GPU 却空闲着等指令——优化逻辑、合批、减 GC。",
        tone: "warn"
      },
      {
        id: "gpu",
        label: "③ GPU 瓶颈特征",
        caption: "CPU 时间轴出现大片「Gfx.WaitForPresent」，说明 CPU 早就干完了，只能傻等 GPU 画完上一帧——降分辨率、简化 Shader、减 Overdraw。",
        tone: "error"
      },
      {
        id: "memory",
        label: "④ 内存剖析闭环",
        caption: "配合 Memory Profiler 拍快照做 Diff，重点揪出没及时卸载的 Texture、重复打进来的 AssetBundle 与残余材质引用。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "CPU 瓶颈信号", value: "脚本 / GC 飙高", note: "合批与对象池优化", tone: "warn" },
      { label: "GPU 瓶颈信号", value: "WaitForPresent", note: "CPU 在傻等 GPU", tone: "error" },
      { label: "常用定界手段", value: "降分辨率实验", note: "帧率暴涨=GPU瓶颈", tone: "accent" },
      { label: "内存利器", value: "Memory Profiler", note: "抓未卸载 AB/贴图", tone: "ok" }
    ],
    sections: [
      {
        heading: "一个超快的土办法：10 秒区分 CPU 还是 GPU 瓶颈",
        badge: "实战绝招",
        body: "不用急着钻进上百个函数里，先做两个简单实验就能秒定方向：",
        bullets: [
          "把游戏渲染分辨率强行降到 50%：如果帧率立刻飙升，说明大概率是 GPU 像素填充/Shader 瓶颈。",
          "如果降分辨率后帧率纹丝不动，说明卡在 CPU 逻辑、物理计算、GC 或 DrawCall 提交上。"
        ]
      },
      {
        heading: "Memory Profiler 快照 Diff 怎么抓泄漏？",
        badge: "内存排障",
        body: "单拍一张快照只能看到「谁占得多」，拍两张做 Diff 才能看到「谁一直在涨」：",
        bullets: [
          "在初始大厅拍 Snapshot A → 进副本玩一轮再退回大厅 → 拍 Snapshot B。",
          "对比 B - A 仍多出来的 Texture2D、Mesh 或 AssetBundle，沿引用链找谁还死死拽着它。"
        ]
      }
    ],
    interviewTips: [
      "能脱口说出「看到 Gfx.WaitForPresent 就是 CPU 在等 GPU」，面试官马上知道你真打开过 Unity Profiler。",
      "给出「降分辨率 50% 快判法」和「Memory Profiler 前后快照 Diff」两个可落地抓手。"
    ]
  },

  "Q-058": {
    schemaVersion: 2,
    questionId: "Q-058",
    source: "builtin",
    title: "游戏网络同步：帧同步（Lockstep）vs 状态同步",
    analogy:
      "两人下棋：「帧同步」是各自摆一套棋盘，电话里只报「我炮二平五」，省流量但一旦有一方算错一步棋盘就彻底对不上了（Desync）；「状态同步」是裁判（服务器）在自己那张权威棋盘上走完，再拍张最新全局照片发给两人，绝对公平但费流量。",
    diagramKind: "custom-track-b",
    variant: "state-vs-lockstep",
    diagramCaption: "帧同步只传操作指令（怕浮点漂移分裂），状态同步由服务器拍板（抗作弊吃带宽）。",
    steps: [
      {
        id: "lockstep",
        label: "① 帧同步机制",
        caption: "客户端只上传「按了什么键」的操作指令，服务器收集齐同一帧的所有输入后原样广播；所有手机本地用完全相同的规则各自演算。",
        tone: "accent"
      },
      {
        id: "desync",
        label: "② Desync 漂移",
        caption: "帧同步最大的噩梦！只要不同机型 CPU 浮点运算有极小误差（0.0001）、或随机种子不一致，几分钟后两台手机里的人物位置就会彻底分裂（Desync）。",
        tone: "error"
      },
      {
        id: "state",
        label: "③ 状态同步机制",
        caption: "权威服务器自己跑全部物理与战斗计算，再周期性把「所有人最新位置、血量、状态」下发给客户端——谁改本地内存也没用。",
        tone: "ok"
      },
      {
        id: "tradeoff",
        label: "④ 选型与手感",
        caption: "MOBA/格斗/RTS 偏爱帧同步（极低带宽+回放体积小）；MMO/吃鸡偏爱状态同步（强抗外挂+断线重连快），靠客户端预测与插值弥补延迟手感。",
        tone: "warn"
      }
    ],
    keyFacts: [
      { label: "帧同步带宽", value: "极低", note: "只传按键输入指令", tone: "ok" },
      { label: "帧同步死穴", value: "Desync 分裂", note: "需定点数+同种子", tone: "error" },
      { label: "状态同步优势", value: "强抗作弊", note: "服务端权威结算", tone: "accent" },
      { label: "状态同步代价", value: "带宽+预测", note: "高人数吃服务器算力", tone: "warn" }
    ],
    sections: [
      {
        heading: "一表看懂怎么测试两类同步的致命风险",
        badge: "测试视角",
        body: "测试同学不仅要懂概念，更要清楚不同架构最容易炸在哪里：",
        bullets: [
          "测帧同步：跨芯片/跨 OS（iOS vs Android vs x86）联机对打长局，比对关键帧哈希值抓 Desync；关注弱网「卡顿拖死全场」与断线追帧耗时。",
          "测状态同步：验本地改包/篡改坐标是否被服务器驳回；验高丢包抖动下客户端预测回拉（拉扯/瞬移）手感是否可接受。"
        ]
      },
      {
        heading: "怎么从根源防止帧同步 Desync？",
        badge: "工程解法",
        body: "既然浮点小数和系统数学库在不同硬件上结果可能差最后一位，研发通常会用「全确定性计算」封死分叉口：",
        bullets: [
          "用定点数（Fixed-Point）替换 float/double。",
          "统一自定义随机数种子、固定逻辑帧步长（dt）、保证容器遍历顺序稳定。"
        ]
      }
    ],
    interviewTips: [
      "清晰说出「传指令 vs 传状态」本质差异，并举出 Desync 浮点误差分裂这个典型风险。",
      "从测试角度收尾：帧同步重点测跨平台确定性校验与断线追帧；状态同步重点测权威防作弊与弱网回拉体验。"
    ]
  },

  "Q-059": {
    schemaVersion: 2,
    questionId: "Q-059",
    source: "builtin",
    title: "智能座舱 AAOS + QNX 隔离与 HIL 台架测试",
    analogy:
      "一栋豪华大房子里，电表/消防系统（QNX 仪表盘与行车安全）和客厅电视 KTV（AAOS 车机娱乐）虽然共用一块地皮（同一颗高通座舱芯片），但中间砌了一堵加厚防火墙（Hypervisor）。哪怕客厅电视唱死机重启，仪表盘照样亮着不黑屏。",
    diagramKind: "custom-track-b",
    variant: "cockpit-hil",
    diagramCaption: "Hypervisor 强隔离安全域与娱乐域，HIL 台架注入故障验证「车机崩、仪表不崩」。",
    steps: [
      {
        id: "hypervisor",
        label: "① Hypervisor 隔离",
        caption: "单颗高算力 SoC 通过硬件级虚拟化层（Hypervisor）切出独立 CPU、内存与显存区域，杜绝娱乐系统把仪表资源抢光。",
        tone: "accent"
      },
      {
        id: "domains",
        label: "② 双域各司其职",
        caption: "QNX 实时安全域跑仪表盘、倒车影像和告警音（微秒级响应、高安全等级）；AAOS 娱乐域跑导航、音乐、语音和应用商店（生态丰富）。",
        tone: "ok"
      },
      {
        id: "hil",
        label: "③ HIL 故障注入",
        caption: "不可能每项危险故障都开真车去撞！用 HIL（硬件在环）台架接真机主板，自动化注入 CAN 报文异常、瞬时掉电、车速突变与传感器断线。",
        tone: "warn"
      },
      {
        id: "zero_black",
        label: "④ 零黑屏红线",
        caption: "核心验收目标：在台架上主动把 AAOS 车机打崩溃或强制重启，同时死盯 QNX 仪表画面——必须做到 0 黑屏、0 卡死、告警音毫秒不丢。",
        tone: "error"
      }
    ],
    keyFacts: [
      { label: "安全域 OS", value: "QNX", note: "仪表 / 倒车 / 告警", tone: "ok" },
      { label: "娱乐域 OS", value: "AAOS", note: "导航 / 影音 / 应用", tone: "accent" },
      { label: "故障注入台", value: "HIL 台架", note: "模拟 CAN / 电源异常", tone: "warn" },
      { label: "第一安全红线", value: "0 黑屏", note: "娱乐崩仪表不崩", tone: "error" }
    ],
    sections: [
      {
        heading: "为什么智能座舱一定要用双系统而不是一个 Android？",
        badge: "架构动机",
        body: "Android（AAOS）生态好、能装海量 App，但天生存在 GC 停顿、内存泄漏和偶发 ANR/崩溃风险，满足不了车规级安全要求（ISO 26262 ASIL）。所以把「关乎性命的显示」放进实时微内核 QNX，靠 Hypervisor 把两边彻底隔离。",
        bullets: [
          "除了隔离，跨域通信（如把导航箭头投屏到仪表）还要防 IPC 消息风暴拖垮安全域。"
        ]
      },
      {
        heading: "HIL（硬件在环）和纯软件仿真有什么区别？",
        badge: "测试概念",
        body: "HIL 接的是真实的座舱域控制器主板（真芯片、真电路、真屏），只是把外面的汽车环境（轮速、油门、电压、CAN 信号）换成了可控台架设备——既能复现极端危险故障，又能 24 小时自动化回归。",
        bullets: [
          "典型必测故障：AAOS 进程 kill/OOM/内核 panic、12V 电压跌落重启、CAN 丢帧与非法报文。"
        ]
      }
    ],
    interviewTips: [
      "核心逻辑一句话概括：「Hypervisor 切分 QNX 安全域与 AAOS 娱乐域，HIL 注入故障死守仪表 0 黑屏红线。」",
      "补充跨域干扰测试思维：如 AAOS CPU/IO 压满时，仪表帧率与倒车影像响应时间是否仍达标。"
    ]
  },

  "Q-060": {
    schemaVersion: 2,
    questionId: "Q-060",
    source: "builtin",
    title: "硬件测试提效闭环：程控断电 + 自动巡检",
    analogy:
      "以前测 50 台设备冷启动压测，靠人手动拔插电源线、死盯着屏幕数秒、崩了再手抄日志，既累又容易看漏。把电源换成「电脑能遥控的智能插座（程控继电器）」，配上自动脚本巡检与日志打包，晚上睡觉台架自己跑完几百轮，第二天直接看异常报告。",
    diagramKind: "custom-track-b",
    variant: "hw-efficiency",
    diagramCaption: "把重复体力活（拔插/盯屏/捞日志）交给自动化链路，把人力释放到深度根因定界。",
    steps: [
      {
        id: "manual",
        label: "① 人工瓶颈",
        caption: "传统硬件测试痛点：人工拔插电源/USB、肉眼盯屏判黑屏、偶发崩溃后现场没留存 logcat 或 tombstone，研发根本复现不了。",
        tone: "error"
      },
      {
        id: "relay",
        label: "② 程控自动化",
        caption: "接入串口/USB 程控继电器实现脚本级自动断电上电，结合 ADB / SSH 批量拉起压测用例，精准控制每一轮时长与环境动作。",
        tone: "accent"
      },
      {
        id: "capture",
        label: "③ 异常自动归档",
        caption: "监控守护脚本一旦检测到重启、黑屏、ANR 或 tombstone 文件新增，毫秒级快照打包当时的 logcat、温度、内存与时间戳现场。",
        tone: "warn"
      },
      {
        id: "night",
        label: "④ 无人值守闭环",
        caption: "夜间 8 小时连续自动跑数百次冷启/插拔/休眠唤醒压测，清晨自动输出通过率汇总与可复现缺陷现场包。",
        tone: "ok"
      }
    ],
    keyFacts: [
      { label: "物理执行层", value: "程控继电器", note: "脚本模拟拔插断电", tone: "accent" },
      { label: "指令巡检层", value: "ADB / SSH", note: "多机并发批量巡检", tone: "ok" },
      { label: "证据留存层", value: "自动捞现场", note: "logcat / tombstone", tone: "warn" },
      { label: "核心收益", value: "无人值守", note: "夜间压测大幅提效", tone: "error" }
    ],
    sections: [
      {
        heading: "硬件自动化最容易踩的 3 个工程坑",
        badge: "落地经验",
        body: "脚本写起来不难，但要稳稳跑通一夜不「假死」，必须做好防御性设计：",
        bullets: [
          "设备掉线自愈：ADB 断连时自动重连并重试，别因为一台机器接触不良把整批任务卡死。",
          "日志滚动防爆盘：只全量归档异常轮次的完整现场，正常轮次仅存关键摘要指标。",
          "失败立即现场冻结或拍照留证：硬件类偶发故障一旦覆盖重启就再也查不到证据。"
        ]
      },
      {
        heading: "提效怎么量化汇报才不说空话？",
        badge: "面试表达",
        body: "别只说「提高了效率」，用可对比的前后口径证明价值（严格据实汇报）：",
        bullets: [
          "覆盖度：从白天手工几十次冷启，提升到夜间无人值守连续数百轮。",
          "定位效率：偶发问题从「没有日志只能等复现」变成「自动留存完整 tombstone + 温频现场」。"
        ]
      }
    ],
    interviewTips: [
      "按「人工痛点 → 程控继电器/ADB 执行 → 异常现场自动归档 → 夜间无人值守闭环」四段回答，条理清晰。",
      "顺手提到 ADB 断连自愈与日志防爆盘等稳定性细节，最能证明你真把脚本跑进过产线/实验室。"
    ]
  }
};
