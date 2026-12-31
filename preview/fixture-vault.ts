import {
  DEFAULT_SETTINGS,
  type FactInboxStore,
  type ProgressStore,
  type RubricOverrideStore
} from "../src/types";

export const PREVIEW_BANK_PATH = DEFAULT_SETTINGS.questionBankPath;
export const PREVIEW_DATA_FOLDER = DEFAULT_SETTINGS.dataFolder;
export const PREVIEW_FACT_POOL_PATH = DEFAULT_SETTINGS.factPoolPath;
export const PREVIEW_VAULT_BASE = "/preview-vault";

export const FIXTURE_QUESTION_BANK_MD = `# 高频面试刷题总表（Preview 离线夹具 · 只读）

> 仅用于独立浏览器预览沙盒 \`preview/\`，绝不指向或修改真实 Obsidian \`职业OS/\` 目录。

## 通用基础与质量工程（\`Q-001\`–\`Q-005\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-001\` | 通用基础 | P5 | 给一个登录表单（手机号/邮箱 + 密码 + 验证码）设计测试用例，你会怎么分层覆盖？ | 先给分层结论（功能/等价类边界值/状态迁移/安全/弱网兼容/可测性），别只说“手动点”或“有边界值分析”。 | [[09-真实面试回答指南/口语详答-通用基础#Q-001\\|查看详答]] |
| \`Q-002\` | 通用基础 | P5 | 黑盒、白盒与灰盒测试在什么阶段用？你平时怎么做组合？ | 结合 CI 单测/接口契约/UI 冒烟金字塔说明投入产出比与风险覆盖，不要背教材定义。 | [[09-真实面试回答指南/口语详答-通用基础#Q-002\\|查看详答]] |
| \`Q-003\` | 通用基础 | P5 | HTTP 401、403、404、429、502/504 在接口测试与排障中分别怎么定位？ | 区分认证 vs 鉴权、限流退避与网关超时，并能落地到抓包与日志追踪。 | [[09-真实面试回答指南/口语详答-通用基础#Q-003\\|查看详答]] |
| \`Q-004\` | 通用基础 | P5 | 发现一个偶现线上 Crash（复现率 < 5%），怎么从零推进到根因闭环？ | 保现场→查堆栈/版本差异→二分缩小变量→补监控埋点与回归护栏。 | [[09-真实面试回答指南/口语详答-通用基础#Q-004\\|查看详答]] |
| \`Q-005\` | 通用基础 | P5 | 自动化测试脚本经常 Flaky（时过时挂），你有一套什么治理机制？ | 隔离数据与时间依赖、显式等待替代 sleep、重试分级与 Quarantined 池治理。 | [[09-真实面试回答指南/口语详答-通用基础#Q-005\\|查看详答]] |

## 测试体系与场景决策（\`Q-006\`–\`Q-012\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-006\` | 场景决策 | P6 | 上线前 2 小时发现一个 P1 边缘 Bug，开发说“来不及改了先发”，你怎么判断并推动决策？ | 结论先行（发/不发/灰度条件），用影响面×概率×回滚成本量化，不能把发版判断权甩给开发或产品。 | [[09-真实面试回答指南/口语详答-场景决策#Q-006\\|查看详答]] |
| \`Q-012\` | 场景决策 | P6 | 接手一个几乎零自动化的老项目，90 天内你怎么制定质量工程落地路线？ | 前 30 天止血与发布基线，中 30 天高频核心冒烟，后 30 天指标看板与门禁固化。 | [[09-真实面试回答指南/口语详答-场景决策#Q-012\\|查看详答]] |

## Track B · XR / 智能硬件与底层排障（\`Q-024\`–\`Q-055\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-024\` | Track B | P6 | AI 眼镜 / XR 头显做 OTA 固件升级，怎么设计防变砖与弱网中断测试方案？ | 电量阈值、断点续传、A/B 双分区回滚、蓝牙/Wi-Fi 切换中断与版本跨度矩阵。 | [[09-真实面试回答指南/口语详答-TrackB#Q-024\\|查看详答]] |
| \`Q-053\` | Track B | P7 | 讲一个你在闭源 SDK / 零源码环境下定位并推进修复复杂兼容性问题的真实案例。 | Creed v45→v70：零源码定位→libUE4.so 64B 补丁 + DEX + UMG→双 PICO 真机验收。 | [[03-项目复盘/Creed-v70-闭源SDK排障#Q-053\\|查看详答]] |
| \`Q-054\` | Track B | P6 | 做客户端性能采集时，如何识别并排除工具自身造成的“观察者效应”？ | 勇拳冲锋：对比关闭 logcat + MetricTool 前后，量化工具自身虚增 200–300 MB 内存开销。 | [[03-项目复盘/勇拳冲锋-观察者效应#Q-054\\|查看详答]] |
| \`Q-055\` | Track B | P6 | 边缘节点 Ping 延迟已经降下来了，但玩家进大厅依然卡顿，怎么向团队解释并定位？ | 驼崽派对：广州 PoP Ping 258→30ms 但大厅仍 250ms；严禁把边缘 ICMP 延迟当端到端游戏延迟。 | [[03-项目复盘/驼崽派对-网络定界#Q-055\\|查看详答]] |

## Track D · AI Agent 评测与安全（\`Q-028\`–\`Q-073\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-028\` | Track D | P6 | 给一个 Text-to-SQL Agent 设计离线与线上评测方案，怎么避免只看字符串相等？ | 执行结果等价性、Schema 幻觉、越权/注入防线、多轮澄清率与延迟成本。 | [[09-真实面试回答指南/口语详答-TrackD#Q-028\\|查看详答]] |
| \`Q-029\` | Track D | P6 | 多步工具调用 Agent 准备上生产，你会在 CI/CD 里卡哪几道发布门禁？ | pass^k 稳定性、关键工具参数 Schema 合法率、Prompt 注入红线与预算熔断。 | [[09-真实面试回答指南/口语详答-TrackD#Q-029\\|查看详答]] |
| \`Q-070\` | Track D | P7 | 你做过的 AI 安全评测里，发现最棘手的风险是什么？最后怎么在架构上收敛的？ | moss 项目 37/38 安全评测结论，明确风险面并推动摘除直连 MCP 收敛攻击路径。 | [[03-项目复盘/moss-安全评测#Q-070\\|查看详答]] |
| \`Q-072\` | Track D | P7 | LLM-as-a-Judge 容易出现位置偏差和脑补幻觉，你在真实评测管线里怎么约束可追溯性？ | KrabAgent 证据短编号机制，要求判分引证可回溯原始响应，人工复核抽样对齐。 | [[03-项目复盘/KrabAgent-评测基准#Q-072\\|查看详答]] |
| \`Q-073\` | Track D | P7 | 多模型跨场景评测如何兼顾预算上限与高完成率？给出一组可验证数据。 | KrabAgent：5 款游戏跨模型基准 110/110 零失败、434/434 HTTP 200、成本 $11.42 封顶 $14.54。 | [[03-项目复盘/KrabAgent-评测基准#Q-073\\|查看详答]] |

## 性能 / 稳定性与联机网络（\`Q-041\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-041\` | Track C | P6 | 压测时 P99 突然抖动，但平均 RT 和 CPU 都不高，你按什么顺序排查？ | GC/锁竞争/连接池排队/下游毛刺/观察者自身瓶颈，先看分位分布与 Trace 关键路径墙钟时间。 | [[09-真实面试回答指南/口语详答-性能网络#Q-041\\|查看详答]] |

## 外企英文 L2 与行为面（\`Q-086\`–\`Q-090\`）

| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |
| --- | --- | --- | --- | --- | --- |
| \`Q-086\` | 外企英文 | P6 | Give a 60-second English self-introduction highlighting XR/hardware QA and AI Agent evaluation. | L2 短句：7 years SDET, Track B XR/device troubleshooting, Track D AI Agent safety & eval, calm clear pacing. | [[09-真实面试回答指南/口语详答-L2英文#Q-086\\|查看详答]] |
| \`Q-087\` | 外企英文 | P6 | Tell me about a tough debugging story with limited source code access (Creed v70). | STAR 短句：no source code, located libUE4.so issue, 64B patch + DEX + UMG, verified on two PICO devices. | [[09-真实面试回答指南/口语详答-L2英文#Q-087\\|查看详答]] |
| \`Q-090\` | 外企英文 | P6 | How do you prioritize testing under a tight release deadline? | 先风险排序，核心路径与回滚预案优先，用数据给 Go/No-Go 建议，英文保持短句直接。 | [[09-真实面试回答指南/口语详答-L2英文#Q-090\\|查看详答]] |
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
  const inTwoDays = localDateOffset(2);
  const inThreeDays = localDateOffset(3);
  const inSevenDays = localDateOffset(7);

  // Total DrillAttempt history entries across all items = 20 exact
  // Q-001: 3 attempts (0, 2, 2) -> avg 1.33, red
  // Q-002: 4 attempts (4, 5, 5, 5) -> avg 4.75, red
  // Q-003: 2 attempts (6, 7) -> yellow
  // Q-004: 1 attempt (3) -> red
  // Q-024: 1 attempt (6) -> yellow
  // Q-053: 2 attempts (7, 9 follow-up) -> green
  // Q-054: 1 attempt (8) -> green
  // Q-055: 1 attempt (7) -> yellow
  // Q-070: 2 attempts (8, 9 follow-up) -> green
  // Q-072: 1 attempt (8) -> green
  // Q-087: 1 attempt (6) -> yellow
  // Q-090: 1 attempt (5) -> red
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
        easeFactor: 1.82,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 21, 15),
        history: [
          {
            timestamp: daysAgoIso(6, 20, 10),
            engine: "AGY CLI",
            userAnswer: "手动点一下登录按钮看看能不能进首页。",
            score: 0,
            verdict: "red",
            durationSec: 8.4,
            summary: "仅停留于单点手测描述，完全缺少分层框架与异常路径。",
            hitPoints: [],
            missingPoints: ["分层测试策略", "等价类与边界值", "验证码与锁号状态迁移", "安全与弱网场景"],
            redFlags: ["把 7 年资深测开回答说成“手动点一下”"],
            corrections: [
              {
                original: "手动点一下登录按钮看看能不能进首页。",
                improved: "我会按功能主链路、边界异常、状态迁移、安全与弱网 4 层来拆分登录测试。",
                reason: "先抛分层框架，立刻拉开资深与初级差距。"
              }
            ],
            idealZh: "**核心结论：登录页我会按 4 层做风险分层覆盖，先保主链路和防刷安全。**\n- **输入与边界**：手机号/邮箱格式、空值、超长、首尾空格与粘贴兼容。\n- **状态迁移**：验证码过期、重发倒计时、错密锁定与跨端踢下线。\n- **安全与弱网**：撞库限流、弱网重试防重复提交与明文密码抓包校验。",
            idealEn: "**Core takeaway: I test login in four risk layers.**\n- **Inputs**: check valid, invalid, empty, and edge values.\n- **States**: test OTP expiry, lockout, and retry flows.\n- **Security**: verify rate limits and weak network behavior."
          },
          {
            timestamp: daysAgoIso(3, 21, 5),
            engine: "AGY CLI",
            userAnswer: "有边界值分析，还有正常密码和错误密码。",
            score: 2,
            verdict: "red",
            durationSec: 9.1,
            summary: "提到了边界值名词，但没有落到具体输入规则、状态流转与安全防刷。",
            hitPoints: ["提及边界值分析概念"],
            missingPoints: ["验证码与错密锁定状态迁移", "安全防刷与 SQL/XSS 校验", "弱网重复提交与可测性"],
            redFlags: ["只抛术语名词未展开具体场景"],
            idealZh: "**核心结论：先说风险优先级，再用具体场景支撑边界值与状态机。**\n- **功能与边界**：长度边界、特殊字符、国际区号。\n- **安全风控**：短信轰炸限流、暴力破解锁定与 Token 失效。",
            idealEn: "**Core takeaway: connect test methods to real failure risks.**\n- **Edges**: length limits and special characters.\n- **Protection**: rate limiting and account lockout."
          },
          {
            timestamp: daysAgoIso(1, 21, 15),
            engine: "AGY CLI",
            userAnswer: "登录表单有等价类和边界值分析，测一下手机号格式、密码长度、验证码对不对，还有手动点一遍兼容。",
            score: 2,
            verdict: "red",
            durationSec: 7.9,
            summary: "覆盖了基础字段校验，但缺少安全风控、弱网幂等、状态迁移与资深视角取舍。",
            hitPoints: ["覆盖手机号与密码基础校验", "提及验证码正反例"],
            missingPoints: ["状态迁移（过期/锁定/踢出）", "接口层并发与防刷安全", "弱网重试幂等"],
            redFlags: ["保留了“手动点一遍”这种降级表达"],
            idealZh: "**核心结论：我会把登录测试分层落到 UI、状态机、接口风控与弱网四个面。**\n- **字段与等价类**：手机号/邮箱正则、长度边界与粘贴空格清洗。\n- **状态与安全**：验证码过期/锁定、图形挑战降级与抓包脱敏。\n- **弱网与回归**：断网重连不双发请求，主链路沉淀为稳定冒烟脚本。",
            idealEn: "**Core takeaway: cover login across UI, state, API security, and network.**\n- **Validation**: format, edge length, and clipboard spaces.\n- **Risk**: OTP limits, lockout, and weak-network retries."
          }
        ]
      },
      "Q-002": {
        id: "Q-002",
        mastery: "red",
        attemptsCount: 4,
        bestScore: 5,
        lastScore: 5,
        avgScore: 4.75,
        easeFactor: 1.9,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(1, 20, 40),
        history: [
          {
            timestamp: daysAgoIso(6, 19, 0),
            engine: "AGY CLI",
            userAnswer: "黑盒看需求，白盒看代码，灰盒结合起来测接口。",
            score: 4,
            verdict: "red",
            durationSec: 8.2,
            summary: "概念正确但像教科书背诵，没有结合 CI 阶段与 ROI 分配策略。",
            hitPoints: ["正确区分黑/白/灰盒基本定义"],
            missingPoints: ["各阶段投入比例与测试金字塔", "真实项目中的灰盒排障案例"],
            redFlags: ["停留在定义层，缺少资深工程取舍"]
          },
          {
            timestamp: daysAgoIso(4, 19, 20),
            engine: "AGY CLI",
            userAnswer: "开发阶段做白盒单测，提测后做接口灰盒，上线前用黑盒走主流程。",
            score: 5,
            verdict: "red",
            durationSec: 9.0,
            summary: "阶段映射清楚，但未说明何时取舍以及如何用日志/Mock 提升灰盒定位效率。",
            hitPoints: ["清晰按阶段分配测试类型"],
            missingPoints: ["成本与缺陷拦截率的量化取舍", "闭源场景下的灰盒替代手段"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(2, 19, 45),
            engine: "AGY CLI",
            userAnswer: "平时按金字塔组合，底层白盒单测覆盖算法逻辑，中间灰盒查接口和 DB 状态，上层少量黑盒 UI 冒烟。",
            score: 5,
            verdict: "red",
            durationSec: 8.7,
            summary: "结构已接近及格线，补充 1 个闭源或高风险变更下调整比例的实战例子即可冲上黄/绿题。",
            hitPoints: ["引入测试金字塔思路", "灰盒结合 DB 状态断言"],
            missingPoints: ["缺少具体实战案例佐证", "未提回归维护成本控制"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(1, 20, 40),
            engine: "AGY CLI",
            userAnswer: "单测白盒兜底逻辑，灰盒看接口返回、缓存和日志状态，黑盒只守核心用户路径以控维护成本。",
            score: 5,
            verdict: "red",
            durationSec: 7.5,
            summary: "思路务实，但口述时缺少闭环案例与指标结果，导致仍卡在 5 分边缘。",
            hitPoints: ["明确控 UI 黑盒比例以降低维护成本", "灰盒覆盖缓存与日志状态"],
            missingPoints: ["未绑定真实项目例子或收益结论"],
            redFlags: []
          }
        ]
      },
      "Q-003": {
        id: "Q-003",
        mastery: "yellow",
        attemptsCount: 2,
        bestScore: 7,
        lastScore: 7,
        avgScore: 6.5,
        easeFactor: 2.36,
        intervalDays: 2,
        repetitions: 1,
        nextReviewDate: tomorrowStr,
        lastPracticedAt: daysAgoIso(2, 15, 10),
        history: [
          {
            timestamp: daysAgoIso(5, 15, 0),
            engine: "AGY CLI",
            userAnswer: "401 没登录，403 没权限，404 路径错，429 限流了，502 是网关问题。",
            score: 6,
            verdict: "yellow",
            durationSec: 7.8,
            summary: "含义全对，补上排障抓包顺序与 504 超时排查路径可稳上绿题。",
            hitPoints: ["准确区分 401/403/404/429"],
            missingPoints: ["502 vs 504 定位手段", "限流退避重试测试策略"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(2, 15, 10),
            engine: "AGY CLI",
            userAnswer: "401 未认证看 Token，403 已认证查 RBAC 权限，429 测指数退避与 Retry-After，502 看上游崩溃 504 看上游超时慢查询。",
            score: 7,
            verdict: "yellow",
            durationSec: 8.3,
            summary: "已经具备实战定位感，再补一句 TraceID 串前后端日志就非常稳了。",
            hitPoints: ["区分 502/504 根因", "提到 429 退避策略"],
            missingPoints: ["TraceID 跨网关链路定位"],
            redFlags: []
          }
        ]
      },
      "Q-004": {
        id: "Q-004",
        mastery: "red",
        attemptsCount: 1,
        bestScore: 3,
        lastScore: 3,
        avgScore: 3,
        easeFactor: 2.0,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: todayStr,
        lastPracticedAt: daysAgoIso(3, 18, 0),
        history: [
          {
            timestamp: daysAgoIso(3, 18, 0),
            engine: "AGY CLI",
            userAnswer: "先让测试同事多点几百次复现出来，复现不了就先记录观察。",
            score: 3,
            verdict: "red",
            durationSec: 8.0,
            summary: "被动靠人肉硬复现会拖慢线上止血，需要堆栈聚类、符号化与二分变量控制。",
            hitPoints: ["知道要留档记录"],
            missingPoints: ["保护现场与符号化堆栈", "版本/机型/环境维度聚类", "监控埋点与回归护栏"],
            redFlags: ["用低效人肉尝试替代系统化定位"]
          }
        ]
      },
      "Q-024": {
        id: "Q-024",
        mastery: "yellow",
        attemptsCount: 1,
        bestScore: 6,
        lastScore: 6,
        avgScore: 6,
        easeFactor: 2.36,
        intervalDays: 2,
        repetitions: 1,
        nextReviewDate: inTwoDays,
        lastPracticedAt: daysAgoIso(2, 11, 20),
        history: [
          {
            timestamp: daysAgoIso(2, 11, 20),
            engine: "AGY CLI",
            userAnswer: "OTA 主要测低电量拦截、升级中断网和跨版本升级，防止设备变砖。",
            score: 6,
            verdict: "yellow",
            durationSec: 9.2,
            summary: "抓住了防变砖主线，建议补充 A/B 双分区回滚与签名校验细节。",
            hitPoints: ["低电量保护", "弱网中断测试"],
            missingPoints: ["A/B 分区自动回滚验证", "包签名篡改校验"],
            redFlags: []
          }
        ]
      },
      "Q-053": {
        id: "Q-053",
        mastery: "green",
        attemptsCount: 2,
        bestScore: 9,
        lastScore: 9,
        avgScore: 8,
        easeFactor: 2.6,
        intervalDays: 7,
        repetitions: 2,
        nextReviewDate: inSevenDays,
        lastPracticedAt: daysAgoIso(1, 14, 25),
        history: [
          {
            timestamp: daysAgoIso(4, 14, 0),
            engine: "AGY CLI",
            userAnswer: "Creed 从 v45 升到 v70 时我们没有源码，定位到 libUE4.so 兼容性问题后，用 64B 补丁结合 DEX 和 UMG 调整，在双 PICO 真机上完成验收。",
            score: 7,
            verdict: "yellow",
            durationSec: 10.4,
            summary: "案例非常硬核且真实，补强“为什么选补丁方案的风险边界与回滚验证”即可拿高分。",
            hitPoints: ["零源码闭源定位链路清晰", "libUE4.so 64B 补丁 + DEX + UMG", "双 PICO 真机验收"],
            missingPoints: ["补丁回滚与影响面边界（细节待核实）"],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(1, 14, 25),
            engine: "AGY CLI",
            userAnswer: "在补丁前后我先用基线场景做双 PICO 真机对照，确认崩溃消除且核心渲染交互不退化，并把补丁范围锁死在最小 64B 变动。",
            score: 9,
            verdict: "green",
            durationSec: 9.6,
            isFollowUp: true,
            followUpQuestion: "零源码打 64B so 补丁风险很高，你怎么证明没引入隐性回归？",
            summary: "回答克制有工程判断力，明确最小变更范围与真机对照验收。",
            hitPoints: ["最小变更范围控制", "双 PICO 真机基线对照"],
            missingPoints: [],
            redFlags: []
          }
        ]
      },
      "Q-054": {
        id: "Q-054",
        mastery: "green",
        attemptsCount: 1,
        bestScore: 8,
        lastScore: 8,
        avgScore: 8,
        easeFactor: 2.5,
        intervalDays: 3,
        repetitions: 1,
        nextReviewDate: inThreeDays,
        lastPracticedAt: daysAgoIso(2, 16, 40),
        history: [
          {
            timestamp: daysAgoIso(2, 16, 40),
            engine: "AGY CLI",
            userAnswer: "勇拳冲锋排查内存虚高时，我们做对照实验关闭了 logcat + MetricTool，量化出采集工具自身虚增了 200–300 MB，避免误判为业务泄漏。",
            score: 8,
            verdict: "green",
            durationSec: 8.8,
            summary: "定量对照实验非常有说服力，直接点破观察者效应。",
            hitPoints: ["关闭 logcat + MetricTool 做 A/B 对照", "量化虚增 200–300 MB"],
            missingPoints: [],
            redFlags: []
          }
        ]
      },
      "Q-055": {
        id: "Q-055",
        mastery: "yellow",
        attemptsCount: 1,
        bestScore: 7,
        lastScore: 7,
        avgScore: 7,
        easeFactor: 2.36,
        intervalDays: 2,
        repetitions: 1,
        nextReviewDate: inTwoDays,
        lastPracticedAt: daysAgoIso(3, 10, 15),
        history: [
          {
            timestamp: daysAgoIso(3, 10, 15),
            engine: "AGY CLI",
            userAnswer: "驼崽派对里广州 PoP Ping 从 258ms 降到 30ms，但玩家进大厅还是 250ms，说明不能拿边缘 ICMP 当端到端游戏延迟。",
            score: 7,
            verdict: "yellow",
            durationSec: 9.1,
            summary: "核心定界非常准确！如果再补一句下一步如何分层拆回源/协议/逻辑耗时就满分。",
            hitPoints: ["广州 PoP Ping 258→30ms vs 大厅仍 250ms", "未混淆 ICMP 与端到端延迟"],
            missingPoints: ["后续回源与大厅逻辑拆分路径（待核实）"],
            redFlags: []
          }
        ]
      },
      "Q-070": {
        id: "Q-070",
        mastery: "green",
        attemptsCount: 2,
        bestScore: 9,
        lastScore: 9,
        avgScore: 8.5,
        easeFactor: 2.6,
        intervalDays: 7,
        repetitions: 2,
        nextReviewDate: inSevenDays,
        lastPracticedAt: daysAgoIso(0, 9, 50),
        history: [
          {
            timestamp: daysAgoIso(3, 9, 30),
            engine: "AGY CLI",
            userAnswer: "在 moss 的安全评测里我们跑了 37/38 项结论，暴露出直连 MCP 权限面过大的风险，最后架构上直接摘除直连 MCP 来收敛。",
            score: 8,
            verdict: "green",
            durationSec: 9.4,
            summary: "数字清晰且有明确架构收敛动作，不是只停留在“提个 Bug”。",
            hitPoints: ["37/38 安全评测结论", "推动摘除直连 MCP 收敛攻击面"],
            missingPoints: [],
            redFlags: []
          },
          {
            timestamp: daysAgoIso(0, 9, 50),
            engine: "AGY CLI",
            userAnswer: "未闭环的那 1 项我们明确标注边界，并通过网关白名单和最小权限替代直连 MCP，保留可审计记录。",
            score: 9,
            verdict: "green",
            durationSec: 8.5,
            isFollowUp: true,
            followUpQuestion: "剩下来的 1 项为什么没有强行宣称 38/38 全过？你怎么对上汇报风险？",
            summary: "诚实边界感很强，既不夸大也不推诿。",
            hitPoints: ["诚实披露未通过项边界", "用架构替代方案降低残余风险"],
            missingPoints: [],
            redFlags: []
          }
        ]
      },
      "Q-072": {
        id: "Q-072",
        mastery: "green",
        attemptsCount: 1,
        bestScore: 8,
        lastScore: 8,
        avgScore: 8,
        easeFactor: 2.5,
        intervalDays: 3,
        repetitions: 1,
        nextReviewDate: inThreeDays,
        lastPracticedAt: daysAgoIso(1, 16, 20),
        history: [
          {
            timestamp: daysAgoIso(1, 16, 20),
            engine: "AGY CLI",
            userAnswer: "KrabAgent 评测里我们引入了证据短编号机制，判分结论必须引用具体响应证据，方便人工抽样复核，避免 LLM 凭空打分。",
            score: 8,
            verdict: "green",
            durationSec: 9.0,
            summary: "工程化思路清晰，直接解决裁判模型不可追溯的痛点。",
            hitPoints: ["证据短编号可追溯", "配合人工复核抽样"],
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
            userAnswer: "In Creed v70, we had no source code. I checked the crash and patched libUE4.so 64 bytes with DEX and UMG, then tested on two PICO devices.",
            score: 6,
            verdict: "yellow",
            durationSec: 10.1,
            summary: "核心事实都表达出来了，L2 口语短句很自然；可把 Result 句补清楚让 STAR 更完整。",
            hitPoints: ["表达清晰简洁", "涵盖关键事实与双 PICO 验证"],
            missingPoints: ["补充简洁 Result 收尾句"],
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
            userAnswer: "When deadline is tight, maybe I ask PM which test cases to skip and we just test what we can.",
            score: 5,
            verdict: "red",
            durationSec: 9.3,
            summary: "表达偏被动，容易听起来像把质量决策甩给 PM；建议先给风险排序和 Go/No-Go 建议。",
            hitPoints: ["句式简单好懂"],
            missingPoints: ["主动风险排序", "明确 Go/No-Go 与回滚建议"],
            redFlags: ["把测试取舍责任直接交给 PM"]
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
        point: "教科书式八步故障分级表格背诵",
        note: "面试里只需讲清影响面、概率、回滚成本和明确发版判断，无需逐格背表格。",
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
        questionText: "多模型跨场景评测如何兼顾预算上限与高完成率？给出一组可验证数据。",
        quote: "KrabAgent 在 5 款游戏跨模型基准中做到 110/110 零失败、434/434 HTTP 200，总成本 $11.42，封顶预算 $14.54。",
        summary: "KrabAgent 跨模型评测基准：110/110 零失败、434/434 HTTP 200、$11.42 / 封顶 $14.54",
        suggested_target: "03-项目复盘/KrabAgent-评测基准.md",
        category: "架构与质量体系",
        createdAt: daysAgoIso(0, 9, 55),
        status: "pending"
      },
      {
        id: "FACT-PREVIEW-002",
        questionId: "Q-054",
        questionText: "做客户端性能采集时，如何识别并排除工具自身造成的观察者效应？",
        quote: "勇拳冲锋排查时关闭 logcat + MetricTool 做对照，量化工具自身虚增 200–300 MB。",
        summary: "勇拳冲锋：排除 logcat + MetricTool 观察者效应（200–300 MB）",
        suggested_target: "03-项目复盘/勇拳冲锋-观察者效应.md",
        category: "项目排障案例",
        createdAt: daysAgoIso(2, 17, 0),
        status: "approved"
      }
    ]
  };
}

export const FIXTURE_SPOKEN_GUIDE_Q001 = `# 口语详答 · Q-001（预览夹具样例）

## 一句话结论
登录页我会按 **字段与边界、状态机、风控安全、弱网兼容** 4 层来做风险覆盖，先守主链路与防刷底线。

## 30 秒口述骨架
- **输入层**：手机号/邮箱格式、长度边界、粘贴首尾空格清洗。
- **状态层**：验证码过期、错密锁定、多端登录互踢。
- **安全与弱网**：短信限流、抓包脱敏、弱网重试不双发。

## L2 English Cue
- "I test login in four layers: inputs, states, security, and network."
- *延伸细项：待核实*
`;

export const FIXTURE_PROJECT_AMMO_MD = `# 个人项目弹药卡（Preview 离线夹具 · 仅限已核实事实）

## 1. Creed v45 → v70（Track B · 闭源 SDK 排障）
- 已核实事实：零源码环境下定位并修复兼容性问题 → \`libUE4.so\` 64B 补丁 + DEX + UMG → 双 PICO 真机验收。
- 未核实延伸细节：具体耗时、崩溃率降幅百分比 → **待核实**。

## 2. moss 安全评测（Track D · Agent 安全）
- 已核实事实：\`37/38\` 安全评测结论，推动架构摘除直连 MCP 收敛风险面。
- 未核实延伸细节：其余用例原文与修复排期 → **待核实**。

## 3. KrabAgent 跨模型评测基准（Track D · Agent Eval）
- 已核实事实：5 款游戏跨模型基准 \`110/110\` 零失败、\`434/434\` HTTP 200、总成本 \`$11.42\`（封顶 \`$14.54\`）；引入证据短编号保障可追溯性。
- 未核实延伸细节：5 款游戏逐一名称与各模型分项分 → **待核实**。

## 4. 勇拳冲锋（Track B · 客户端性能排障）
- 已核实事实：关闭 \`logcat + MetricTool\` 做对照实验，量化工具自身虚增 \`200–300 MB\`。
- 未核实延伸细节：具体测试机型与持续时长 → **待核实**。

## 5. 驼崽派对（Track B/C · 联机网络定界）
- 已核实事实：广州 PoP Ping \`258→30ms\`，但大厅仍 \`250ms\`；用于论证不能拿边缘 ICMP 延迟当端到端游戏延迟。
- 未核实延伸细节：最终服务端改造方案与验收值 → **待核实**。
`;

export function normalizeVaultPath(raw: string): string {
  const unified = String(raw ?? "").replace(/\\/g, "/");
  const collapsed = unified.replace(/\/+/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  return collapsed;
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
  map.set(
    normalizeVaultPath(
      "02-Areas/04-工作领域/01-工作参考/职业OS/09-真实面试回答指南/口语详答-通用基础.md"
    ),
    FIXTURE_SPOKEN_GUIDE_Q001
  );
  map.set(
    normalizeVaultPath(
      "02-Areas/04-工作领域/01-工作参考/职业OS/03-项目复盘/项目弹药卡-预览夹具.md"
    ),
    FIXTURE_PROJECT_AMMO_MD
  );
  map.set(
    normalizeVaultPath(PREVIEW_FACT_POOL_PATH),
    "# 原话与细节采集池（预览沙盒）\n\n> 内存夹具，不会写入真实 Obsidian 知识库。\n"
  );
  return map;
}
