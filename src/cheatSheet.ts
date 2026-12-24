export interface OralFrameworkCard {
  id: string;
  badge: string;
  title: string;
  summary: string;
  steps: Array<{ key: string; text: string }>;
  pitfall: string;
}

export const ORAL_FRAMEWORK_CARDS: OralFrameworkCard[] = [
  {
    id: "conclusion-first",
    badge: "结构骨架",
    title: "结论先行三步法",
    summary: "前 10 秒先抛明确判断，避免绕弯子被面试官打断。",
    steps: [
      { key: "1. 结论", text: "直接给答案 / Go 或 No-Go / 核心方案选型。" },
      { key: "2. 依据", text: "用 2–3 条最硬的证据支撑（日志、边界、风险面）。" },
      { key: "3. 兜底", text: "补一句取舍、回滚预案或落地门禁闭环。" }
    ],
    pitfall: "忌：铺垫 1 分钟背景还没说出判断。"
  },
  {
    id: "star-metrics",
    badge: "项目深挖",
    title: "STAR 量化框架",
    summary: "把经历讲成“我做了什么工程动作 + 可核验结果”。",
    steps: [
      { key: "S/T", text: "1 句话交代约束与硬目标（设备/排期/风险）。" },
      { key: "A", text: "突出「我」的排查链路、工具与控制变量对比。" },
      { key: "R", text: "只报真实口径数据，区分墙钟耗时与累加耗时。" }
    ],
    pitfall: "忌：编造提效百分比或把“我们”当个人功劳。"
  },
  {
    id: "dev-disagreement",
    badge: "职场协作",
    title: "开发分歧分层定界",
    summary: "不情绪化争对错，把分歧转成“证据 + 风险优先级”。",
    steps: [
      { key: "排己方", text: "先自检四件套：环境 / 数据 / 安装包 / 需求原文。" },
      { key: "定性质", text: "固定复现与日志证据，分层定性（阻塞 / 体验 / 偶现）。" },
      { key: "交拍板", text: "不甩发版判断权；列选项与代价由决策人书面确认。" }
    ],
    pitfall: "忌：只说“开发觉得没事，那我也没法卡”。"
  },
  {
    id: "honest-l2",
    badge: "诚实边界 + L2",
    title: "诚实边界与英文过渡句",
    summary: "没做过直接坦诚并切到相关实践；英文优先短句。",
    steps: [
      { key: "接题缓冲", text: "“Good question — let me start with the short answer.”" },
      { key: "讲取舍", text: "“The trade-off here is speed versus irreversible risk.”" },
      { key: "划边界", text: "“To be honest, I haven't trained SFT, but I built deterministic eval gates.”" },
      { key: "收尾", text: "“I documented the skipped risks and shared them in writing.”" }
    ],
    pitfall: "忌：硬吹微调/生产压测，一追问就露馅。"
  }
];
