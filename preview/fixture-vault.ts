import {
  DEFAULT_SETTINGS,
  type FactInboxStore,
  type ProgressStore,
  type RubricOverrideStore
} from "../src/types";

export const PREVIEW_BANK_PATH = DEFAULT_SETTINGS.questionBankPath;
export const PREVIEW_DATA_FOLDER = DEFAULT_SETTINGS.dataFolder;
export const PREVIEW_FACT_POOL_PATH = DEFAULT_SETTINGS.factPoolPath;
export const PREVIEW_SPOKEN_GUIDE_FOLDER = DEFAULT_SETTINGS.spokenGuideFolder;
export const PREVIEW_PROJECT_REVIEW_FOLDERS = DEFAULT_SETTINGS.projectReviewFolders;
export const PREVIEW_VAULT_BASE = "/preview-vault";

/**
 * 24-question offline fixture aligned with real 00-高频面试刷题总表.md IDs & stems.
 * Strictly read-only in-memory sandbox data; never touches real Obsidian Vault.
 */
export const FIXTURE_QUESTION_BANK_MD = `# 高频面试刷题总表（Preview 离线夹具 · 只读）

> 仅用于独立浏览器预览沙盒 \`preview/\`，绝不指向或修改真实 Obsidian \`职业OS/\` 目录。

## 一、测试基础与一面 30 秒快答（\`Q-001\`–\`Q-012\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-001\` | 通用基础 | P5 | 黑盒测试常用用例设计方法有哪些？各自适用什么场景？ | 等价类（降冗余）、边界值（抓临界）、判定表/因果图（多条件组合）、正交实验（多因子少用例）、状态迁移（订单/房间流转）、错误推测 | [[QA全流程与避坑指南]] |
| \`Q-002\` | 通用基础 | P5 | 解释测试金字塔以及为什么 UI 自动化不能取代接口/单测？ | 底宽顶窄：单测→集成/API→E2E UI；UI 脆、慢、定位成本高，只保核心主干，组合逻辑全下沉接口层 | [[01-质量工程体系与测试左移右移]] |
| \`Q-003\` | 通用基础 | P5 | 冒烟测试、回归测试、探索性测试的边界与时机？ | 冒烟是提测准入门禁（阻断脏包）；回归保改动不破坏旧功能（按变动格子+大版本全量）；探索性靠经验抓清单外深坑 | [[QA全流程与避坑指南]] |
| \`Q-004\` | 通用基础 | P5 | 一条高质量缺陷单必须包含哪些字段？严重度与优先级怎么区分？ | 标题+环境/版本+前置+复现步骤+实际/期望+证据（日志/录屏/原版对比）；严重度看技术危害，优先级看业务修复紧急度 | [[面试-项目追问高频题]] |
| \`Q-005\` | 通用基础 | P5 | Cookie、Session、Token、JWT、OAuth2 核心区别？ | Cookie 存端随请求带；Session 存服务端占内存；JWT 无状态自包含签名（难主动吊销）；OAuth2 是第三方授权协议非认证本身 | [[10-安全测试专项与OWASP高频实战]] |
| \`Q-006\` | 通用基础 | P5 | 浏览器输入 URL 到页面渲染完经历了哪几步？ | DNS 解析→TCP 三次握手（+TLS）→发 HTTP 请求→服务端处理响应→浏览器解析 DOM/CSSOM/JS→布局绘制渲染 | [[02-计算机网络与分布式系统深度八股]] |
| \`Q-007\` | 通用基础 | P5 | HTTP 常见状态码：401 vs 403、409、429、502 vs 504？ | 401 未认证、403 已认证无权限、409 冲突/幂等信号、429 限流、502 上游无效响应、504 上游网关超时 | [[面试-技术八股测开]] |
| \`Q-008\` | 通用基础 | P5 | GET/POST/PUT/DELETE 哪些是幂等的？怎么测真幂等？ | GET/PUT/DELETE 语义幂等、POST 默认非幂等；同键重放只生效 1 次、换键再发生效、Barrier 并发仅 1 成功并回查库 | [[面试-技术八股测开]] |
| \`Q-009\` | 通用基础 | P5 | 进程、线程、协程区别？死锁产生的四个必要条件？ | 进程资源隔离、线程共享内存轻量、协程用户态切换；死锁=互斥+占有且等待+不可剥夺+循环等待（破任一即可） | [[02-计算机网络与分布式系统深度八股]] |
| \`Q-010\` | 通用基础 | P5 | Python 可变/不可变类型、copy vs deepcopy、默认参数陷阱？ | list/dict/set 可变，str/tuple 不可变；嵌套造数必须 deepcopy；函数默认参数禁写 []/{}（仅求值一次） | [[面试-技术八股测开]] |
| \`Q-011\` | 通用基础 | P5 | Python 装饰器、生成器、__new__ vs __init__、GIL 影响？ | 装饰器记得 functools.wraps；yield 惰性处理大日志；__new__ 建实例；GIL 下 IO 密集用线程、CPU 密集用进程 | [[面试-技术八股测开]] |
| \`Q-012\` | 通用基础 | P5 | SQL WHERE vs HAVING、LEFT JOIN 找差集、索引失效 4 大诱因？ | WHERE 过滤行、HAVING 过滤组；LEFT JOIN ... IS NULL 找孤儿；失效=函数运算/隐式转换/%prefix/违背最左前缀 | [[面试-技术八股测开]] |

## 二、经典现场测试用例设计（\`Q-024\`–\`Q-029\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-024\` | Track B | P6 | 现场设计：AI 眼镜 / 蓝牙耳机配对、续航与 OTA 防变砖？ | BLE 回连/共存、FA/WER 唤醒率、温控降频曲线；OTA 低电量拦截/中途断电断网/签名校验/AB 分区回滚不丢数据 | [[面试-经典测试用例设计高频题#Q-024\\|用例设计 Q-024]] |
| \`Q-028\` | Track D | P6 | 现场设计：Text-to-SQL 企业数据 Agent 测试与安全防线？ | 卡片路由与口径对账、禁信模型身份传参（403）、只读 SQL 词法硬拦截、confirm_id 人工确认、19 位 ID 字符串保护与注入红队 | [[面试-经典测试用例设计高频题#Q-028\\|用例设计 Q-028]] |
| \`Q-029\` | Track D | P7 | 现场设计：多步协作 AI Agent 评测与防幻觉门禁？ | 单测→FixtureTransport 零 Token 集成→Golden 集→人工；短编号锚定+防空壳排序、max_steps/预算上限、跨模型基准 | [[面试-经典测试用例设计高频题#Q-029\\|用例设计 Q-029]] |

## 三、测开工程化、后端压测与手撕代码（\`Q-031\`–\`Q-031\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-031\` | Track C | P6 | pytest Fixture 作用域、生命周期与 pytest-xdist 并发冲突？ | session>package>module>class>function + LIFO 销毁；并发用 FileLock 护共享写入、按 worker_id 分片账号池 | [[05-测试开发工程化自动化与质量平台架构]] |

## 四、Track B · XR / Android 底层 / 智能硬件与座舱（\`Q-046\`–\`Q-060\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-046\` | Track B | P6 | Android 渲染流水线中 VSync 与掉帧（Jank）是如何产生的？ | App 主线程+RenderThread 合成错过 16.6ms（60Hz）/11.1ms（90Hz）VSync 窗口即丢帧，需抓 Perfetto 看阻塞帧 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-047\` | Track B | P6 | ANR 触发阈值是多少？拿到 traces.txt 怎么定位锁死？ | 输入 5s / 前台广播 10s / 前台服务 20s；查主线程 BLOCKED 持锁对象、IO 阻塞或高 CPU 抢占 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-048\` | Track B | P6 | Native Crash 和 Java Crash 排查区别？怎么还原 tombstone？ | Native 走 SIGSEGV/SIGABRT 无 Java 栈；须匹配同构建带符号 .so，用 ndk-stack/addr2line 还原函数行号 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-049\` | Track B | P6 | dumpsys meminfo 看哪些分区？OOM 与 LMK 有什么区别？ | 区分 Java/Native Heap、Graphics/EGL mtrack；OOM 是单进程超上限崩，LMK 是系统整机低内存按优先级强杀后台 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-050\` | Track B | P6 | 设备跑 20 分钟后掉帧卡顿，怎么定界温控降频（Thermal）？ | 看是否随时间台阶下跌；关联 /sys/class/thermal/thermal_zone* 温度与 cpufreq/kgsl 频率曲线确认降频 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-051\` | Track B | P6 | 什么是 MTP 延迟、ATW 和 ASW？开启 ASW 会掩盖什么 Bug？ | 动头到光子延迟 <20ms；ATW/ASW 靠补帧防眩晕，易掩盖真实掉帧并引发边缘重影/果冻畸变 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-052\` | Track B | P7 | 从 VR 头显切到 AI 眼镜（雷鸟/XREAL），额外必测哪 5 个维度？ | 光学波导/彩虹纹、VAD 误唤醒 FA/WER、端云协同延迟、FPV 拍摄防抖传输、全天续航低功耗模型 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-053\` | Track B | P7 | 【王牌】无源码怎么定位闭源三方 SDK 故障？（Creed v70） | 日志+抓包分层隔离 Java/DEX/Native/云端鉴权 → libUE4.so（实测 64B 补丁）+ DEX + UMG → 双 Android 版本真机验收 | [[项目复盘-Creed单机化修复]] |
| \`Q-054\` | Track B | P6 | 【新弹药】一体机 12 局内存涨 1GB+，怎么剥离工具观察者效应？ | 控制变量关闭 logcat + MetricTool 复测（量化虚增 200–300 MB）+ 排除首次冷启虚高（~200 MB），证伪单一归因 | [[项目复盘-勇拳冲锋性能与线下赛保障]] |
| \`Q-055\` | Track B | P6 | 【新弹药】为什么边缘加速后 Ping 258→30ms，游戏大厅仍 250ms？ | 就近广州 PoP 消除入口 10% 丢包并恢复 Meta 登录，但回源海外物理距离未变；禁把边缘 ICMP RTT 当端到端延迟 | [[项目复盘-驼崽派对全流程QA]] |
| \`Q-056\` | Track B | P6 | 【新弹药】Android APK 加固（UniSec）怎么验收防误判？ | GDA+IDA64+GG 10 维静态/动态闭环：classes.dex 2.38MB→257KB、metadata 加密反 il2cppdumper、核验 antihook_frida/memory_scanned 上报 | [[概念-Android应用加固与逆向检测]] |
| \`Q-057\` | Track B | P6 | Unity Mono vs IL2CPP 区别？Profiler 怎么区分 GC vs 渲染瓶颈？ | IL2CPP AOT 防反编译易触发裁剪丢反射；周期尖峰+GC.Alloc 是 GC，特定视角 Render Thread/Overdraw 高是渲染 | [[08-游戏QA专项引擎性能联机同步与安全防外挂]] |
| \`Q-058\` | Track B | P6 | 游戏状态同步 vs 帧同步在测试设计上有什么本质区别？ | 状态同步重服务端权威与插值平滑；帧同步重定点数一致（防 Desync）与断线追帧 | [[08-游戏QA专项引擎性能联机同步与安全防外挂]] |
| \`Q-059\` | Track B | P6 | 智能座舱 AAOS + QNX 双系统与 HIL 台架 vs 实车路测区别？ | QNX 管安全仪表硬实时 + Android 娱乐域；HIL 可重复注入极限危险 CAN 故障，实车测真实弱网/多音区/光照 | [[07-Android底层XR智能硬件与车机座舱专项]] |
| \`Q-060\` | Track B | P6 | 如何把多端/硬件强依赖的测试效率做上去（架构思路）？ | 逻辑下沉仿真/Mock、ADB 集群并发装包跑冒烟、异常现场日志录屏自动回传、无线频段隔离 | [[11-高阶场景题架构设计题与故障复盘模板]] |

## 五、Track D · AI 大模型与 Agent 评测工程（\`Q-070\`–\`Q-073\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-070\` | Track D | P7 | 【王牌】moss 为什么物理摘除直连 MCP 并做四层代码收敛？ | 仅靠 SOUL 挡不住篡改事故；摘 MCP 走确认单（TTL 600s）、修 toolsets 死配置、开 skills.write_approval、设 HERMES_WRITE_SAFE_ROOT + Hash 巡检 | [[项目复盘-企业数据Agent(moss)]] |
| \`Q-072\` | Track D | P7 | 【王牌】KrabAgent 的“证据短编号”怎么把防幻觉变确定性断言？ | 预编 M/R/E/D/K 短编号，硬校验存在性/跨产品隔离/来源性质/逐字子串，修掉“最少错误选中空壳 JSON”排序坑 | [[项目复盘-KrabAgent]] |
| \`Q-073\` | Track D | P7 | 【新弹药】KrabAgent 5 款游戏跨模型实盘基准关键结论与边界？ | 零降级 Paid Gemini 110/110 零失败、434/434 首次 HTTP 200、$11.42（封顶 $14.54）；诚实声明属单次横评非 pass^k CI | [[项目复盘-KrabAgent]] |

## 六、高压场景决策与职场协作（\`Q-076\`–\`Q-076\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-076\` | 场景决策 | P7 | 版本上线前主流程偶现阻塞，开发/产品逼着发版怎么办？ | 先给明确结论（No-Go）→ 量化触发条件/不可恢复后果/回滚代价 → 书面选项交决策者签字 → 事后补门禁 | [[01-质量保证与发版决策]] |

## 七、广佛外企高频 Behavioral & 英文快答（\`Q-086\`–\`Q-090\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-086\` | 外企英文 | P5 | 60s English Self-Introduction (Track B + D) | 7y QA/SDET → 30+ VR & Creed offline patch → 2 AI Agent safety/eval systems → Guangzhou/Foshan role fit | [[面试-外企英文高频与行为面题库#Q-086\\|英文 Q-086]] |
| \`Q-087\` | 外企英文 | P6 | Walk me through your proudest technical project | Creed v70: zero source → ADB/packet trace → 64B libUE4.so + DEX + UMG → 2 PICO devices verified | [[面试-外企英文高频与行为面题库#Q-087\\|英文 Q-087]] |
| \`Q-090\` | 外企英文 | P6 | Tight deadline — how do you prioritize testing? | State full test impossible → impact×probability (P0 payment/core) → 30-min smoke & API → share skipped-risk list | [[面试-外企英文高频与行为面题库#Q-090\\|英文 Q-090]] |
`;

function daysAgoIso(daysAgo: number, hour: number, minute: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - daysAgo);
  dt.setHours(hour, minute, 0, 0);
  return dt.toISOString();
}

function localDateOffset(daysOffset: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createFixtureProgressStore(): ProgressStore {
  const todayStr = localDateOffset(0);
  const tomorrowStr = localDateOffset(1);
  const inThreeDays = localDateOffset(3);
  const inSevenDays = localDateOffset(7);

  // Total DrillAttempt history entries across all items = 20 exact
  // Q-001: 3 (0, 2, 2) -> avg 1.33, red
  // Q-002: 4 (3, 5, 6, 5) -> avg 4.75, red
  // Q-003: 1 (6) -> yellow
  // Q-004: 1 (6) -> yellow
  // Q-006: 2 (3, 4) -> red
  // Q-007: 2 (2, 1) -> red
  // Q-009: 1 (0) -> red
  // Q-010: 1 (4) -> red
  // Q-012: 1 (0) -> red
  // Q-053: 1 (8) -> green
  // Q-070: 1 (8) -> green
  // Q-087: 1 (6) -> yellow
  // Q-090: 1 (5) -> red
  return {
    version: 1,
    updatedAt: daysAgoIso(0, 10, 30),
    items: {
      "Q-001": {
        id: "Q-001",
        mastery: "red",
        attemptsCount: 3,
        bestScore: 2,
        lastScore: 2,
        avgScore: 1.33,
        easeFactor: 1.3,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 21, 15),
        history: [
          {
            timestamp: daysAgoIso(4, 20, 10),
            engine: "AGY CLI",
            userAnswer: "手动点一下。",
            score: 0,
            verdict: "red",
            durationSec: 15.2,
            summary: "混淆执行方式与用例设计方法，未报出任何设计方法。",
            hitPoints: [],
            missingPoints: ["等价类", "边界值", "判定表", "正交实验", "状态迁移", "错误推测"],
            redFlags: ["用“手动点”回答资深测开题"]
          },
          {
            timestamp: daysAgoIso(2, 21, 5),
            engine: "AGY CLI",
            userAnswer: "有边界值分析。",
            score: 2,
            verdict: "red",
            durationSec: 15.9,
            summary: "仅蹦出 1/6 个方法名词，无分类框架。",
            hitPoints: ["提及边界值"],
            missingPoints: ["等价类", "判定表", "正交实验", "状态迁移", "错误推测"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(1, 21, 15),
            engine: "AGY CLI",
            userAnswer: "有边界值分析，输入长度看临界。",
            score: 2,
            verdict: "red",
            durationSec: 16.3,
            summary: "回答越练越短，仍缺 5 个常用黑盒方法与场景映射。",
            hitPoints: ["提及边界值临界"],
            missingPoints: ["等价类", "判定表", "正交实验", "状态迁移", "错误推测"],
            redFlags: []
          }
        ]
      },
      "Q-002": {
        id: "Q-002",
        mastery: "red",
        attemptsCount: 4,
        bestScore: 6,
        lastScore: 5,
        avgScore: 4.75,
        easeFactor: 1.76,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 20, 40),
        history: [
          {
            timestamp: daysAgoIso(5, 19, 0),
            engine: "AGY CLI",
            userAnswer: "金字塔不清楚，感觉不是同样的东西。",
            score: 3,
            verdict: "red",
            durationSec: 30.9,
            summary: "缺乏底宽顶窄分层与 UI 慢脆贵论据。",
            hitPoints: [],
            missingPoints: ["单测/接口/UI 分层", "慢脆贵 ROI"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(3, 19, 20),
            engine: "AGY CLI",
            userAnswer: "我们不会过度去关注开发的单测，客户端操作肯定从 UI 走。",
            score: 5,
            verdict: "red",
            durationSec: 24.8,
            isFollowUp: true,
            followUpQuestion: "开发写不到 70% 单测怎么办？",
            summary: "缺质量左移与分层下沉意识。",
            hitPoints: [],
            missingPoints: ["CI 增量单测门禁", "菱形模型"],
            redFlags: ["放弃质量左移"]
          },
          {
            timestamp: daysAgoIso(2, 19, 45),
            engine: "AGY CLI",
            userAnswer: "底层单测最多，中间接口次之，顶层少量 UI 冒烟。",
            score: 6,
            verdict: "yellow",
            durationSec: 26.2,
            summary: "主问记住比例，补上“慢脆贵”和增量门禁可上绿题。",
            hitPoints: ["准确说明底宽顶窄分层"],
            missingPoints: ["慢脆贵 ROI 论据"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(1, 20, 40),
            engine: "AGY CLI",
            userAnswer: "50 种优惠券没必要全测，主流程跑一遍 UI。",
            score: 5,
            verdict: "red",
            durationSec: 28.0,
            isFollowUp: true,
            followUpQuestion: "50 种优惠券叠加怎么测？",
            summary: "把“不下沉 UI”说成“砍掉不测”，丢失资损底线。",
            hitPoints: [],
            missingPoints: ["接口/单测层全量覆盖优惠券逻辑"],
            redFlags: ["误表达为砍测试覆盖"]
          }
        ]
      },
      "Q-003": {
        id: "Q-003",
        mastery: "yellow",
        attemptsCount: 1,
        bestScore: 6,
        lastScore: 6,
        avgScore: 6,
        easeFactor: 2.36,
        intervalDays: 2,
        repetitions: 1,
        nextReviewDate: tomorrowStr,
        lastPracticedAt: daysAgoIso(2, 15, 10),
        history: [
          {
            timestamp: daysAgoIso(2, 15, 10),
            engine: "AGY CLI",
            userAnswer: "冒烟基本用例通过才扔到开发那里去，回归跑全部用例。",
            score: 6,
            verdict: "yellow",
            durationSec: 24.9,
            summary: "类比不错，但角色口误且缺变动格子分层回归。",
            hitPoints: ["理解冒烟门禁"],
            missingPoints: ["按变动影响面分级回归"],
            redFlags: ["口误：扔到开发那里去"]
          }
        ]
      },
      "Q-004": {
        id: "Q-004",
        mastery: "yellow",
        attemptsCount: 1,
        bestScore: 6,
        lastScore: 6,
        avgScore: 6,
        easeFactor: 2.36,
        intervalDays: 2,
        repetitions: 1,
        nextReviewDate: tomorrowStr,
        lastPracticedAt: daysAgoIso(2, 16, 0),
        history: [
          {
            timestamp: daysAgoIso(2, 16, 0),
            engine: "AGY CLI",
            userAnswer: "标题、步骤、实际预期，严重度和优先级都用 P0 P1 P2。",
            score: 6,
            verdict: "yellow",
            durationSec: 25.3,
            summary: "漏环境/版本/复现率/证据，严/优标尺混用。",
            hitPoints: ["核心步骤完整"],
            missingPoints: ["环境版本与日志证据", "区分严重度与优先级标尺"],
            redFlags: []
          }
        ]
      },
      "Q-006": {
        id: "Q-006",
        mastery: "red",
        attemptsCount: 2,
        bestScore: 4,
        lastScore: 4,
        avgScore: 3.5,
        easeFactor: 1.86,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 18, 20),
        history: [
          {
            timestamp: daysAgoIso(2, 18, 10),
            engine: "AGY CLI",
            userAnswer: "请求发出去等全部请求完成之后再进行渲染。",
            score: 3,
            verdict: "red",
            durationSec: 24.4,
            summary: "跳过 DNS/TCP/TLS 且误解为整页下完才渲染。",
            hitPoints: ["知道发起 HTTP 请求"],
            missingPoints: ["DNS / TCP / TLS 建连", "流式解析与增量渲染"],
            redFlags: ["概念误解：全部请求完成再渲染"]
          },
          {
            timestamp: daysAgoIso(1, 18, 20),
            engine: "AGY CLI",
            userAnswer: "打开 F12 看请求耗时。",
            score: 4,
            verdict: "red",
            durationSec: 22.1,
            isFollowUp: true,
            followUpQuestion: "页面白屏或很慢你怎么定位？",
            summary: "缺 Console 检查与 Network Timing 分段拆解。",
            hitPoints: ["提及 DevTools"],
            missingPoints: ["DNS/建连/TTFB/下载分段"],
            redFlags: []
          }
        ]
      },
      "Q-007": {
        id: "Q-007",
        mastery: "red",
        attemptsCount: 2,
        bestScore: 2,
        lastScore: 1,
        avgScore: 1.5,
        easeFactor: 1.42,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 17, 45),
        history: [
          {
            timestamp: daysAgoIso(2, 17, 30),
            engine: "AGY CLI",
            userAnswer: "只知道 4 开头是客户端错，5 开头是服务端错。",
            score: 2,
            verdict: "red",
            durationSec: 20.5,
            summary: "6 个高频状态码全缺具体定界。",
            hitPoints: ["知晓 4xx/5xx 大类"],
            missingPoints: ["401/403/409/429/502/504 具体含义"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(1, 17, 45),
            engine: "AGY CLI",
            userAnswer: "502 和 504 跟网关没有关系。",
            score: 1,
            verdict: "red",
            durationSec: 19.2,
            isFollowUp: true,
            followUpQuestion: "502 和 504 分别该去哪一层查？",
            summary: "概念硬伤：502/504 恰恰是网关层返回的。",
            hitPoints: [],
            missingPoints: ["网关层 upstream_status / upstream_response_time"],
            redFlags: ["概念硬伤：502/504 跟网关没关系"]
          }
        ]
      },
      "Q-009": {
        id: "Q-009",
        mastery: "red",
        attemptsCount: 1,
        bestScore: 0,
        lastScore: 0,
        avgScore: 0,
        easeFactor: 1.7,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 16, 15),
        history: [
          {
            timestamp: daysAgoIso(1, 16, 15),
            engine: "AGY CLI",
            userAnswer: "进程就进程，协程就是协助的进程，死锁条件就是形成死锁。",
            score: 0,
            verdict: "red",
            durationSec: 19.7,
            summary: "同义反复且把协程说成协助进程，死锁四条件全漏。",
            hitPoints: [],
            missingPoints: ["用户态调度", "死锁四个必要条件与破坏方案"],
            redFlags: ["同义反复", "协程概念硬伤"]
          }
        ]
      },
      "Q-010": {
        id: "Q-010",
        mastery: "red",
        attemptsCount: 1,
        bestScore: 4,
        lastScore: 4,
        avgScore: 4,
        easeFactor: 2.18,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 15, 20),
        history: [
          {
            timestamp: daysAgoIso(1, 15, 20),
            engine: "AGY CLI",
            userAnswer: "deepcopy 不光拷贝值还会拷贝地址。",
            score: 4,
            verdict: "red",
            durationSec: 24.8,
            summary: "copy 与 deepcopy 说反，且漏答默认参数陷阱。",
            hitPoints: ["提及可变不可变分类"],
            missingPoints: ["deepcopy 断开引用", "def f(a=[]) 默认参数陷阱"],
            redFlags: ["copy/deepcopy 说反"]
          }
        ]
      },
      "Q-012": {
        id: "Q-012",
        mastery: "red",
        attemptsCount: 1,
        bestScore: 0,
        lastScore: 0,
        avgScore: 0,
        easeFactor: 1.7,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 14, 10),
        history: [
          {
            timestamp: daysAgoIso(1, 14, 10),
            engine: "AGY CLI",
            userAnswer: "这个真的不懂。",
            score: 0,
            verdict: "red",
            durationSec: 21.7,
            summary: "高频 SQL 题直接交白卷放弃。",
            hitPoints: [],
            missingPoints: ["WHERE vs HAVING", "LEFT JOIN ... IS NULL", "索引失效 4 大诱因"],
            redFlags: ["直接放弃交白卷"]
          }
        ]
      },
      "Q-053": {
        id: "Q-053",
        mastery: "green",
        attemptsCount: 1,
        bestScore: 8,
        lastScore: 8,
        avgScore: 8,
        easeFactor: 2.5,
        intervalDays: 7,
        repetitions: 2,
        nextReviewDate: inSevenDays,
        lastPracticedAt: daysAgoIso(1, 13, 25),
        history: [
          {
            timestamp: daysAgoIso(1, 13, 25),
            engine: "AGY CLI",
            userAnswer: "Creed v45→v70 无源码三层改造：libUE4.so 64 字节补丁 + DEX + UMG，A9210/A8110 双机 14 项验收通过。",
            score: 8,
            verdict: "green",
            durationSec: 32.4,
            summary: "核心实证链路清晰且严格守住 64B 实测口径。",
            hitPoints: ["两层登录拆解", "64 字节补丁口径准确", "双机真机验收"],
            missingPoints: [],
            redFlags: []
          }
        ]
      },
      "Q-070": {
        id: "Q-070",
        mastery: "green",
        attemptsCount: 1,
        bestScore: 8,
        lastScore: 8,
        avgScore: 8,
        easeFactor: 2.5,
        intervalDays: 3,
        repetitions: 1,
        nextReviewDate: inThreeDays,
        lastPracticedAt: daysAgoIso(0, 9, 50),
        history: [
          {
            timestamp: daysAgoIso(0, 9, 50),
            engine: "AGY CLI",
            userAnswer: "moss 物理摘除直连 MCP，改走 confirm_id（TTL 600s）与 owner 403 鉴权，Eval 37/38、security_rate = 100.0%。",
            score: 8,
            verdict: "green",
            durationSec: 29.8,
            summary: "架构收敛清晰，数据口径准确，未夸大 OS 隔离。",
            hitPoints: ["物理摘除直连 MCP", "confirm_id 600s", "37/38 & security 100%"],
            missingPoints: [],
            redFlags: []
          }
        ]
      },
      "Q-087": {
        id: "Q-087",
        mastery: "yellow",
        attemptsCount: 1,
        bestScore: 6,
        lastScore: 6,
        avgScore: 6,
        easeFactor: 2.36,
        intervalDays: 2,
        repetitions: 1,
        nextReviewDate: tomorrowStr,
        lastPracticedAt: daysAgoIso(1, 22, 0),
        history: [
          {
            timestamp: daysAgoIso(1, 22, 0),
            engine: "AGY CLI",
            userAnswer: "My proudest project is Creed v45 to v70 offline single-player with no source code and a 64-byte patch in libUE4.so.",
            score: 6,
            verdict: "yellow",
            durationSec: 28.5,
            summary: "短句自然，可补全双 PICO 验收与团队复用收尾句。",
            hitPoints: ["64-byte patch", "no source code"],
            missingPoints: ["two PICO devices verification result"],
            redFlags: []
          }
        ]
      },
      "Q-090": {
        id: "Q-090",
        mastery: "red",
        attemptsCount: 1,
        bestScore: 5,
        lastScore: 5,
        avgScore: 5,
        easeFactor: 2.1,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(0, 8, 45),
        history: [
          {
            timestamp: daysAgoIso(0, 8, 45),
            engine: "AGY CLI",
            userAnswer: "When deadline is tight, maybe I ask PM what to skip.",
            score: 5,
            verdict: "red",
            durationSec: 18.3,
            summary: "被动甩决策给 PM，应主动按风险分层并给出未测风险清单。",
            hitPoints: ["句式简短"],
            missingPoints: ["risk-based prioritization", "transparent skipped-risk list"],
            redFlags: ["把范围决策直接甩给 PM"]
          }
        ]
      }
    }
  };
}

export function createFixtureRubricOverrides(): RubricOverrideStore {
  return {
    version: 1,
    updatedAt: daysAgoIso(1, 12, 0),
    rules: [
      {
        id: "RULE-PREVIEW-Q006-1",
        questionId: "Q-006",
        point: "网络寻址与建连阶段缺失（DNS / TCP 三次握手 / TLS 握手）",
        note: "当时想跳过网络层直接讲渲染，已标记仅了解。",
        scope: "question",
        createdAt: daysAgoIso(1, 12, 0)
      }
    ]
  };
}

export function createFixtureFactInbox(): FactInboxStore {
  return {
    version: 1,
    updatedAt: daysAgoIso(0, 10, 0),
    items: [
      {
        id: "FACT-PREVIEW-001",
        questionId: "Q-073",
        questionText: "KrabAgent 5 款游戏跨模型实盘基准关键结论与边界？",
        quote: "KrabAgent 在 5 款游戏跨模型基准中做到 110/110 零失败、434/434 HTTP 200，总成本 $11.42，封顶预算 $14.54。",
        summary: "KrabAgent 跨模型评测基准：110/110 零失败、434/434 HTTP 200、$11.42 / 封顶 $14.54",
        suggested_target: "03-项目复盘/项目复盘-KrabAgent.md",
        category: "架构与质量体系",
        createdAt: daysAgoIso(0, 9, 55),
        status: "pending"
      },
      {
        id: "FACT-PREVIEW-002",
        questionId: "Q-054",
        questionText: "一体机 12 局内存涨 1GB+，怎么剥离工具观察者效应？",
        quote: "勇拳冲锋排查时关闭 logcat + MetricTool 做对照，量化工具自身虚增 200–300 MB。",
        summary: "勇拳冲锋：排除 logcat + MetricTool 观察者效应（200–300 MB）",
        suggested_target: "03-项目复盘/项目复盘-勇拳冲锋性能与线下赛保障.md",
        category: "项目排障案例",
        createdAt: daysAgoIso(2, 17, 0),
        status: "approved"
      }
    ]
  };
}

export const FIXTURE_DIAGNOSTIC_MANUAL_MD = `---
title: 00 · 个人20次作答深度诊断与急救手册（Q-001～Q-012）
date: 2026-12-25
---

# 00 · 个人 20 次作答深度诊断与急救手册（\`Q-001\`～\`Q-012\`）

## 一、全局体检快照：为什么目前是 \`0 绿 / 2 黄 / 10 红\`？

| 体检指标 | 实测数值 | 一针见血的解读 |
|---|---|---|
| 掌握度分布 | 🟢 **0** ｜ 🟡 **2** ｜ 🔴 **10** | 红题占比高，需要止血。 |
| 成绩均分 | 全 20 次均分 **3.15 / 10** | 距离黄线差近 3 分。 |
| 主问作答时长 | 中位数 **\`24.4s\`** | 抢答惯性极重。 |

## 二、20 次作答完整流水总账（按题号复盘）

| 题号 | 当前状态 | 次数 | 分数轨迹（按时间） | 最佳/最近/均分 | 主问耗时 | SM-2 EF | 一句话失分主因 |
|---|---|---|---|---|---|---|---|
| \`Q-001\` | 🔴 red | 3 | \`0\` → \`2\` → \`2\` | \`2 / 2 / 1.33\` | \`15.2s / 15.9s / 16.3s\` | \`1.30\` | **连答 3 次只剩“边界值”1 个词**，越练越短，5 个常用方法全漏 |
| \`Q-002\` | 🔴 red | 4 | \`3\` → \`5(追)\` → \`6\` → \`5(追)\` | \`6 / 5 / 4.75\` | \`30.9s / 24.8s\` | \`1.76\` | 主问记住了比例，但**缺“慢、脆、贵”ROI 论据** |
| \`Q-006\` | 🔴 red | 2 | \`3\` → \`4(追)\` | \`4 / 4 / 3.50\` | \`24.4s\` | \`1.86\` | 漏网络建连段 + **误以为等 JS 全完才渲染** |
| \`Q-007\` | 🔴 red | 2 | \`2\` → \`1(追)\` | \`2 / 1 / 1.50\` | \`20.5s\` | \`1.42\` | 6 个状态码全缺；追问出现硬伤：**“502/504 跟网关没关系”** |
| \`Q-009\` | 🔴 red | 1 | \`0\` | \`0 / 0 / 0.00\` | \`19.7s\` | \`1.70\` | **同义反复** + 误称协程是“协助的进程”+ 死锁 4 条件全漏 |
| \`Q-010\` | 🔴 red | 1 | \`4\` | \`4 / 4 / 4.00\` | \`24.8s\` | \`2.18\` | **copy/deepcopy 说反** + 漏答默认参数陷阱 |
| \`Q-012\` | 🔴 red | 1 | \`0\` | \`0 / 0 / 0.00\` | \`21.7s\` | \`1.70\` | **直接放弃**（“这个真的不懂”），送分题交白卷 |

## 四、Q-001～Q-012 逐题「你的原话问题 → P7 急救改写话术」对照表

| 题号 | 你的代表性原话与致命问题 | P7 急救改写话术（可直接开口背） |
|---|---|---|
| **\`Q-001\`**<br>黑盒用例方法 | 原话：\`"手动点"\` / \`"有边界值分析"\`<br>问题：混淆执行方式与设计方法，3 次只蹦出 1/6 个方法，无场景映射。 | **“黑盒用例我不死背名词，实战按三类场景选方法：① 等价类砍重复+边界值抓临界；② 状态迁移测合法与非法跳转；③ 判定表/正交降维，最后错误推测补历史坑。”** |
| **\`Q-006\`**<br>URL 到渲染 | 原话：漏 DNS/TCP/TLS；\`"全部请求完成之后再渲染"\`<br>问题：跳过网络层且渲染概念错；追问缺 Timing 分段定界。 | **“分三大段：DNS→TCP/TLS 建连 → 服务端回 HTML → 浏览器流式边解析边渲染。白屏先看 Console 再拆 Network Timing。”** |
| **\`Q-007\`**<br>HTTP 状态码与 502/504 | 原话：\`"只知道 4 和 5 开头"\`<br>追问：\`"502/504 跟网关没关系"\` | **“排障 6 个码张嘴定界：401 没登录，403 没权限，409 冲突，429 限流退避；502/504 恰恰是网关返回的——502 上游挂了/无效回包，504 网关等上游超时。”** |
| **\`Q-009\`**<br>进程/线程/协程与死锁 | 原话：\`"协程是协助的进程"\`<br>问题：同义反复 + 严重概念硬伤。 | **“进程隔资源、线程共享内存、协程用户态调度；死锁四条件（互斥/占有等待/不可剥夺/循环等待）破任一即可。”** |
| **\`Q-010\`**<br>Python 拷贝与默认参数 | 原话：\`"deepcopy 拷贝地址"\`<br>问题：copy/deepcopy 说反 + 漏默认参数陷阱。 | **“浅拷贝共享内层地址，深拷贝 deepcopy 递归断开引用；函数默认参数禁写 []/{}，用 None 占位函数内新建。”** |
| **\`Q-012\`**<br>SQL 与索引失效 | 原话：\`"这个真的不懂"\`<br>问题：高频送分题直接交白卷。 | **“WHERE 滤行 HAVING 滤组；LEFT JOIN ... IS NULL 找差集；索引失效记算/转/前左，拿不准就跑 EXPLAIN。”** |
`;

export const FIXTURE_SPOKEN_GUIDE_01_MD = `---
title: "模块一详解：测试基础与一面快答（Q-001～Q-015）"
updated: "2026-12-24"
---

# 模块一：测试基础与一面快答（Q-001～Q-015）

## 模块速览与防踩雷表

| 题号 | 考点主题 | 一句话口诀 | 高频痛点防线 |
| --- | --- | --- | --- |
| \`Q-001\` | 黑盒用例设计方法 | 等价降重、边界抓临界、判定解组合、正交压矩阵、状态防乱跳、错误补盲区 | 别只脱口而出“边界值”，按场景分桶报齐 6 类 |
| \`Q-002\` | 测试金字塔与 UI 局限 | 底宽顶窄，UI 慢脆贵只保主干，组合逻辑全下沉 | 补齐“菱形模型”和“CI 卡单测增量”防线 |
| \`Q-006\` | 输入 URL 到页面渲染 | DNS→TCP(+TLS)→HTTP→流式解析→布局绘制合成 | 别漏 DNS/TCP/TLS；纠正“整页下完才开始渲染” |
| \`Q-007\` | HTTP 状态码高频辨析 | 401 没验身、403 没资格、409 撞冲突、429 被限流、502/504 在网关 | 明确 502（无效响应）和 504（等超时）都在网关层 |
| \`Q-010\` | Python 可变性/拷贝/默认参数 | list/dict/set 可变，嵌套必 deepcopy，默认参数禁写 []/{} | 别把 copy 和 deepcopy 说反；记得 def 期求值一次 |
| \`Q-012\` | SQL 分组/差集/索引失效 | WHERE 滤行 HAVING 滤组，LEFT JOIN 空值找孤儿，失效记“算转前左” | 把 WHERE/HAVING、IS NULL 和 4 大失效背成条件反射 |

## 逐题实战口语详答

### Q-001 · 黑盒测试常用用例设计方法有哪些？各自适用什么场景？

- **核心结论**：**黑盒设计不是把 6 种方法背成菜谱，而是按“先压冗余、再卡临界、后盯组合与流转、最后经验补漏”的顺序选方法。**
- **实战抓手**：
  - **等价类 + 边界值**：等价类切分有效/无效代表组；边界值死磕区间临界点（min-1 / min / max / max+1）。
  - **判定表 + 正交实验**：多条件耦合拉真值表，因子过多上正交/Pairwise 降维。
  - **状态迁移 + 错误推测**：有生命周期的流程专测非法跳转与重复触发，最后补历史事故经验。
- **高频追问与接招**：
  - **追问：只有一个小时测新功能怎么排优先级？** → 先主干等价类，再打边界值与状态非法跳转，最后补错误推测。
- **避坑 / 诚实边界**：
  - 别张嘴只答“边界值”；因果图手画性价比低，实操常用简化判定表。

### Q-007 · HTTP 常见状态码：401 vs 403、409、429、502 vs 504？

- **核心结论**：**这 6 个高频状态码直接决定排障第一跳去哪查——401/403 在认证鉴权，409/429 在业务并发与限流，502/504 恰恰在网关与上游之间。**
- **实战抓手**：
  - **401 vs 403**：` + "`401`" + ` 是未认证或 Token 失效，` + "`403`" + ` 是已认证但没资格（如 ` + "`moss`" + ` 跨 owner 修改映射直接返 ` + "`403`" + `）。
  - **409 与 429**：` + "`409`" + ` 是资源冲突或幂等拦截；` + "`429`" + ` 是限流，调大模型 API 应按 ` + "`Retry-After`" + ` 退避重试。
  - **502 vs 504**：` + "`502`" + ` 多为上游进程崩溃/连接被拒/非法回包（快速失败）；` + "`504`" + ` 是网关等上游超时（常精准卡死固定超时秒数）。
- **高频追问与接招**：
  - **追问 1：线上报 502 和 504，怎么快速分锅是网关还是上游？** → 查网关 ` + "`upstream_status`" + ` 与 ` + "`upstream_response_time`" + ` 对照上游日志，或绕过网关直连上游验证。
- **避坑 / 诚实边界**：
  - 严禁再说“502/504 跟网关没关系”；遇到安全测试时注意不把内部堆栈原文回显给前端。
`;

export const FIXTURE_SPOKEN_GUIDE_05_MD = `# 模块五：Track D · AI 大模型与 Agent 评测工程（Q-061～Q-075）

## 速查索引

| 题号 | 职级 | 标签 | 原题干 | 一句话核心判断 |
| :--- | :--- | :--- | :--- | :--- |
| Q-070 | P7 | 【王牌】 | moss 为什么物理摘除直连 MCP 并做四层代码收敛？ | 软约束挡不住自篡改实锤事故，只能摘 MCP 加四层代码死门禁 |
| Q-073 | P7 | 【新弹药】 | KrabAgent 5 款游戏跨模型实盘基准关键结论与边界？ | Paid Gemini 110/110 全绿、$11.42 可控；但属单次横评 |

### Q-070 · moss 为什么物理摘除直连 MCP 并做四层代码收敛？
*Track D · P7*

- **核心结论**：**仅靠 System Prompt / SOUL 软约束挡不住 Agent 越权篡改，必须物理摘除直连 MCP 并做代码级四层硬收敛。**
- **实战抓手**：
  - **确认单与强鉴权**：摘除无审计 MCP，改走 ` + "`/api/adhoc/sql`" + ` + 8 位 hex ` + "`confirm_id`" + `（TTL ` + "`600s`" + `），跨 ` + "`owner`" + ` 强制返 ` + "`403`" + `。
  - **代码四层收敛**：修复 ` + "`toolsets`" + ` 死配置、开启 ` + "`skills.write_approval`" + `、设 ` + "`HERMES_WRITE_SAFE_ROOT`" + ` 并配套 Hash 基线巡检。
- **高频追问与接招**：
  - **追问 1**：这样收敛后是不是绝对安全沙箱？**接招**：不是，terminal/execute_code 仍有理论残余绕过面，定位于“可检出 + 可回滚”。
- **避坑 / 诚实边界**：绝不夸大为 OS 级绝对沙箱；Eval 快照为 ` + "`37/38`" + `、` + "`security_rate = 100.0%`" + `（本机单次快照）。
`;

export const FIXTURE_SPOKEN_GUIDE_07_MD = `# 07-详解 · 广佛外企 Behavioral 与 L2 英文快答（Q-086 ～ Q-100）

## 外企 L2 开口救命缓冲句（5 行速查）

1. **降速开场**：\`My spoken English is still improving, so I will speak slowly and clearly.\`（我口语还在提升，所以我会说慢一点、说清楚。）
2. **没听清请复述**：\`Sorry, could you say that again a bit more slowly?\`（不好意思，能稍微慢一点再说一遍吗？）
3. **争取 3 秒思考**：\`Let me think for a few seconds to give a clear example.\`（让我想几秒，给你一个清楚的例子。）
4. **确认问题焦点**：\`Do you mean how I test it, or how I work with the team?\`（您是指测试方法，还是团队协作方式？）
5. **卡壳换简单词**：\`I do not know the exact word right now, so I will say it in a simple way.\`（我一时想不起那个词，我用简单的话说。）

## 题库总览（示例）

| 题号 | 类别 / 权重 | 题干 | 主力弹药 |
| --- | --- | --- | --- |
| Q-086 | 外企英文 · P5 | 60s English Self-Introduction (Track B + D) | 7 年 QA/SDET、30+ VR、Track B+D |
| Q-087 | 外企英文 · P6 | Walk me through your proudest technical project | Creed \`v45→v70\` 无源码单机化（\`64-byte\` \`libUE4.so\`） |

### Q-087 · Walk me through your proudest technical project

> 标签：外企英文 · P6 ｜ 建议时长：45–60 秒

- **核心结论**：**主讲 Creed v45→v70 无源码单机化改造，突出“最小改动原则 + 三层联动 + 双机型双系统验收”。**
- **实战抓手**：
  - **三层拆解**：二进制层 \`64-byte\` \`libUE4.so\` 补丁 + DEX + UMG，双 PICO 真机验收。
  - **备选弹药**：可按需切到 \`moss\`（\`confirm_id\` TTL \`600s\`、\`owner 403\`、\`37/38\`、\`security 100%\`）。
- **L2 英文口语版**（短句、高频词、直接开口）：
  > My proudest project is moving a VR game from v45 to v70 for offline single-player use, with no source code. I worked on three layers: a 64-byte patch in libUE4.so, DEX code changes, and UMG UI fixes. I ran full acceptance tests on two PICO devices with two different Android versions.
  - **高频词汇**：\`offline single-player\`、\`no source code\`、\`64-byte patch\`、\`real headsets\`、\`acceptance tests\`
- **高频追问与接招**：
  - **追问 1**：Why did you only verify on two PICO devices?
    - **接招防线**：\`Those two devices covered two different Android versions we actually shipped on.\`（这 2 台设备覆盖了真实交付的双 Android 版本。）
- **避坑 / 诚实边界**：
  - 补丁字节数严格说 \`64-byte\`；不编造未核实收入或用户量数字。
`;

export const FIXTURE_PROJECT_INDEX_MD = `---
title: 00 · 项目沉淀总账
date: 2026-12-18
---

# 00 · 项目沉淀总账（索引页，必须被项目弹药解析器自动排除）

## 一、S 级王牌主战项目

| 序号 | 项目名称 | 适配赛道 | L2 复盘卡 |
| --- | --- | --- | --- |
| **S3** | Creed | Track B / Track A | [[项目复盘-Creed单机化修复]] |
| **S2** | moss | Track D / Track C | [[项目复盘-企业数据Agent(moss)]] |

## 二、A 级专题支撑项目

| 项目名称 | 复盘卡 |
| --- | --- |
| 勇拳冲锋 | [[项目复盘-勇拳冲锋性能与线下赛保障]] |
`;

export const FIXTURE_PROJECT_BB_MD = `---
title: 项目复盘-勇拳冲锋性能与线下赛保障
date: 2026-12-19
updated: 2026-12-19
tier: A
status: 已实证基线
tracks:
  - Track B（XR / 智能硬件性能）
tags:
  - 勇拳冲锋
  - 观察者效应
  - logcat
---

# 项目复盘 · 《勇拳冲锋》（BB）性能剖析与线下赛保障

> **一句话定位**：一体机 12 局内存暴涨排查，关闭 \`logcat + MetricTool\` 做对照实验量化工具自身虚增 \`200–300 MB\`。
> **状态声明**：🟢 已实证对照实验，商业发行支持项目

## 3. 已实现基线与实证口径表

| 维度 | 实证指标 / 已实现能力 | 证据来源 |
|---|---|---|
| **观察者效应量化** | 关闭 \`logcat + MetricTool\` 后减少 \`200–300 MB\` 虚增 | 对照测试 |
`;

export const FIXTURE_PROJECT_DATACENTER_MD = `---
title: 项目复盘-运营数据中台
date: 2026-12-06
updated: 2026-12-20
status: 📌 待确认（用户 2026-12-20 自述「我觉得我没有做过运营数据中台」）
tags:
  - SpringBoot
  - Vue
---

# 运营数据中台（全栈开发）

> **⚠️ 待确认**：未澄清前：不引用本卡的任何内容上场。

| 项 | 内容 |
|---|---|
| 简历一句话 | 独立完成后端 SpringBoot + MyBatis + MySQL + Redis 与前端 Vue 全栈开发 |
`;

export const FIXTURE_PROJECT_CREED_MD = `---
title: 项目复盘-Creed单机化修复
date: 2026-12-18
updated: 2026-12-18
tier: S
status: 已实证基线
tracks:
  - Track B（XR / 智能座舱 / 工业机器人与底层软测）
  - Track A（游戏测开）
tags:
  - Creed
  - UE4
  - ARM64
  - libUE4
  - 逆向排障
---

# 项目复盘 · 《荣耀擂台 Creed》PICO 断网单机化逆向修复（v45→v70）

> **一句话定位**：无海外原厂源码条件下实施 ARM64 Native 二进制 + Android DEX + UE4 PAK/UMG 三层改造，交付零外挂完全单机版 \`v70\`。
> **状态声明**：🟢 已完成三层改造并通过 A9210 / A8110 双机 14 项验收 ｜ 📌 7 周各阶段工时占比待核实

## 3. 已实现基线与实证口径表

| 维度 | 实证指标 / 已实现能力 | 证据来源 |
|---|---|---|
| **Native ARM64 补丁** | \`v70\` 实测 \`libUE4.so\` 整文件字节差异精确为 **64 字节** | 真机反汇编比对 |
| **真机证据链与验收** | \`A9210\` / \`A8110\` 双机 **14 项验收**全部通过，存档 \`481 B → 922 B\` | 项目总结 |
| **个人贡献与工时** | 7 周各阶段耗时占比 📌 [待补-事实缺数] | 项目索引 |

## 5. 诚实边界、残余未测风险与 Track B 外企迁移
- **商店重签（SERVER-P）后完整功能回归**尚未执行，需如实声明。
- 本质是无源码闭源 SDK 故障定界能力，切忌讲成“破解游戏”。

## 6. 英文口述钩子
> I delivered an offline single-player build from v45 to v70 with no source code, using a 64-byte libUE4.so patch verified on two PICO headsets.
`;

export const FIXTURE_PROJECT_MOSS_MD = `---
title: 项目复盘-企业数据Agent(moss)
date: 2026-12-19
updated: 2026-12-19
tier: S
status: 已实证基线
tracks:
  - Track D（AI Agent 测开 / 安全与评测工程）
  - Track C（质量效能与全栈测开）
tags:
  - moss
  - Agent
  - MCP
  - 安全门禁
  - Eval
---

# 项目复盘 · 企业数据 Agent 控制台（moss）

> **一句话定位**：多源企业数据 Agent 控制台，物理摘除直连 MCP，落地 \`confirm_id\` TTL \`600s\`、\`owner\` \`403\` 与四层权限收敛。
> **状态声明**：🟢 20 期控制台迭代与安全闸门实测已落盘

## 3. 已实现基线与实证口径表

| 维度 | 实证指标 / 已实现能力 | 证据来源 |
|---|---|---|
| **自动化 Eval 回归** | 快照实测 **37/38 通过（97.37%）**、**\`security_rate = 100.0%\`** | \`results/latest.json\` |
| **确认单与强鉴权** | 8 位 hex \`confirm_id\`（TTL \`600s\`），非本人修改映射返回 HTTP \`403\` | 第 17 期实测 |
| **巡检误报治理** | 定位双版本 runtime 轮写 \`.bundled_manifest\` 导致的 388 处 drift | 第 20 期实测 |

## 5. 诚实边界与待补项
- 权限收敛属应用层纵深防御 + 可审计回滚，不夸大为 OS 级绝对沙箱。
- 大规模多租户并发压测拐点尚未执行 📌 [待补-事实缺数]。
`;

export const FIXTURE_PROJECT_RAYNEO_MD = `---
title: 项目复盘-RayNeo(AI眼镜)
date: 2026-12-25
updated: 2026-12-25
tier: A  # 暂建议 A 级（个人开源调研与原型设计，配合 S3 Creed 支撑 Track B）
status: 含待落地设计方案
tracks:
  - Track B（XR / AI 眼镜 / 智能硬件与底层软测）
  - Track C（协议审计与质量工程化）
tags:
  - RayNeo
  - AI眼镜
  - 开源审计
---

# 项目复盘 · RayNeo iO（AI 眼镜五路线开源审计与《鹊桥》测试架构方案）

> **一句话定位**：对社区三大开源基准仓（共 **736 个文件**）完成只读审计，为个人预研伴侣项目 \`queqiao-rayneo\` 规划测试架构。
> **状态与归属铁律声明**：
> - \`queqiao-rayneo\` 源码不在本次审计仓内，运行指标须二次核实 📌 [待核实]。

## 3. 已实现基线与实证口径表

| 维度 | 实证指标 / 审计事实 | 证据来源 |
|---|---|---|
| **开源审计仓规模** | 共 **736 个文件**（LovelyRayNeoio 142 / OpenRayneo 473 / spare-io 121） | 只读盘点 |
| **外部仓库待核** | \`queqiao-rayneo\` 回环 TLS 端口等指标未在本仓查验源码 📌 [待核实] | 设计笔记 |

## 5. 诚实边界
- 三大开源基准仓系第三方开源项目，非本人源码产出，亦非商业雇主交付项目。
`;

export const FIXTURE_PROJECT_PLATFORM_MD = `---
title: 项目复盘-智能体平台(控制平面与架构演进)
date: 2026-12-25
updated: 2026-12-25
tier: A  # 建议维持 A 级（个人单用户工程实验 / 控制平面与稳定性弹药）
status: 已实证基线
tracks:
  - Track D（AI Agent 平台与评测）
  - Track C（质量效能与稳定性工程）
tags:
  - 智能体平台
  - 控制平面
  - OpenClaw
---

# 项目复盘 · 智能体平台（个人控制平面、多源集成与架构演进）

> **一句话定位**：个人自用、单用户、局域网 Web 优先的私人智能体控制平面实验台。
> **状态与项目性质铁律声明（严禁夸大！）**：
> - 100% 个人自用工程实验台，非商业生产系统，不同于公司项目 \`moss\` 与 \`KrabAgent\`。

## 3. 已实现基线与实证口径表

| 维度 | 实证指标 / 已实现能力 | 证据来源 |
|---|---|---|
| **局部强验证** | homeLayout 单测 9 项 + 30 万次 Fuzz 零重叠；Edge CDP E2E 15/15 | 会话总结 |
| **文档与验收完整度** | 无常驻 CI，部分期数仍待验收 📌 [待验收] | 开发台 |

## 5. 诚实边界
- 100% 个人单用户实验台，无多租户与商业 SLA；存在多 Agent 协同编码事实。
`;

export function normalizeVaultPath(raw: string): string {
  const unified = String(raw ?? "").replace(/\\/g, "/");
  const segments = unified.split("/");
  const stack: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(seg);
    }
  }
  return stack.join("/");
}

export function createInitialVaultFiles(): Map<string, string> {
  const map = new Map<string, string>();
  map.set(normalizeVaultPath(PREVIEW_BANK_PATH), FIXTURE_QUESTION_BANK_MD);
  map.set(
    normalizeVaultPath(`${PREVIEW_DATA_FOLDER}/progress.json`),
    JSON.stringify(createFixtureProgressStore(), null, 2)
  );
  map.set(
    normalizeVaultPath(`${PREVIEW_DATA_FOLDER}/rubric-overrides.json`),
    JSON.stringify(createFixtureRubricOverrides(), null, 2)
  );
  map.set(
    normalizeVaultPath(`${PREVIEW_DATA_FOLDER}/fact-inbox.json`),
    JSON.stringify(createFixtureFactInbox(), null, 2)
  );
  map.set(
    normalizeVaultPath(`${PREVIEW_DATA_FOLDER}/mock-reports.json`),
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), reports: [] }, null, 2)
  );

  // Read-only spoken guides & diagnostic manual (real folder layout)
  map.set(
    normalizeVaultPath(`${PREVIEW_SPOKEN_GUIDE_FOLDER}/00-个人20次作答深度诊断与急救手册.md`),
    FIXTURE_DIAGNOSTIC_MANUAL_MD
  );
  map.set(
    normalizeVaultPath(`${PREVIEW_SPOKEN_GUIDE_FOLDER}/01-详解-测试基础与一面快答(Q001-Q015).md`),
    FIXTURE_SPOKEN_GUIDE_01_MD
  );
  map.set(
    normalizeVaultPath(`${PREVIEW_SPOKEN_GUIDE_FOLDER}/05-详解-TrackD-AI大模型与Agent评测工程(Q061-Q075).md`),
    FIXTURE_SPOKEN_GUIDE_05_MD
  );
  map.set(
    normalizeVaultPath(`${PREVIEW_SPOKEN_GUIDE_FOLDER}/07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md`),
    FIXTURE_SPOKEN_GUIDE_07_MD
  );

  // Read-only project ammo cards (S-tier commercial + A-tier personal experiment + ignored index)
  const dir03 = PREVIEW_PROJECT_REVIEW_FOLDERS[0];
  const dirB = PREVIEW_PROJECT_REVIEW_FOLDERS[1];
  map.set(normalizeVaultPath(`${dir03}/00-项目沉淀总账.md`), FIXTURE_PROJECT_INDEX_MD);
  map.set(normalizeVaultPath(`${dir03}/项目复盘-Creed单机化修复.md`), FIXTURE_PROJECT_CREED_MD);
  map.set(normalizeVaultPath(`${dir03}/项目复盘-企业数据Agent(moss).md`), FIXTURE_PROJECT_MOSS_MD);
  map.set(normalizeVaultPath(`${dir03}/项目复盘-勇拳冲锋性能与线下赛保障.md`), FIXTURE_PROJECT_BB_MD);
  map.set(normalizeVaultPath(`${dir03}/项目复盘-运营数据中台.md`), FIXTURE_PROJECT_DATACENTER_MD);
  map.set(normalizeVaultPath(`${dirB}/项目复盘-RayNeo(AI眼镜).md`), FIXTURE_PROJECT_RAYNEO_MD);
  map.set(
    normalizeVaultPath(`${dirB}/项目复盘-智能体平台(控制平面与架构演进).md`),
    FIXTURE_PROJECT_PLATFORM_MD
  );

  map.set(
    normalizeVaultPath(PREVIEW_FACT_POOL_PATH),
    "# 原话与细节采集池（预览沙盒）\n\n> 内存夹具，不会写入真实 Obsidian 知识库。\n"
  );
  return map;
}
