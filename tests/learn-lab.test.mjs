import assert from "node:assert/strict";
import { describe, it } from "node:test";
import esbuild from "esbuild";

async function loadTs(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-learn-lab",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export class Notice { constructor(msg) { this.msg = msg; } }",
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/').replace(/\\/+$/, ''); }",
          "export async function requestUrl() { throw new Error('unused'); }"
        ].join("\n"),
        loader: "js"
      }));
    }
  };
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    plugins: [obsidianStubPlugin]
  });
  const encoded = Buffer.from(result.outputFiles[0].text, "utf8").toString("base64");
  return import(`data:text/javascript;base64,${encoded}`);
}

const parserMod = await loadTs("src/parser.ts");
const labTypes = await loadTs("src/learnLabTypes.ts");
const trackB = await loadTs("src/learnLabTrackB.ts");
const genMod = await loadTs("src/learnLabGenerator.ts");
const storeMod = await loadTs("src/store.ts");

describe("formatSectionLabel", () => {
  it("strips Chinese outline numbering and shortens verbose headers", () => {
    assert.equal(parserMod.formatSectionLabel("一、测试基础与一面 30 秒快答"), "测试基础与快答");
    assert.equal(parserMod.formatSectionLabel("二、经典现场测试用例设计"), "现场用例设计");
    assert.equal(parserMod.formatSectionLabel("三、测开工程化、后端压测与手撕代码"), "测开工程与压测");
    assert.equal(
      parserMod.formatSectionLabel("四、Track B · XR / Android 底层 / 智能硬件与座舱"),
      "Track B · XR / Android / 硬件"
    );
    assert.equal(
      parserMod.formatSectionLabel("五、Track D · AI 大模型与 Agent 评测工程"),
      "Track D · AI 与 Agent 评测"
    );
    assert.equal(parserMod.formatSectionLabel("六、高压场景决策与职场协作"), "高压决策与协作");
    assert.equal(
      parserMod.formatSectionLabel("七、广佛外企高频 Behavioral & 英文快答"),
      "外企英文与行为面"
    );
  });
});

describe("Track B 15 visual concept lessons (Q-046..Q-060)", () => {
  it("defines all 15 Track B concept diagrams with analogy, steps, facts, sections and tips", () => {
    const allowedVariants = new Set(labTypes.TRACK_B_VARIANTS);
    for (let n = 46; n <= 60; n++) {
      const qid = `Q-0${n}`;
      const spec = trackB.TRACK_B_LABS[qid];
      assert.ok(spec, `Missing built-in concept lesson for ${qid}`);
      assert.equal(spec.schemaVersion, 2);
      assert.equal(spec.questionId, qid);
      assert.equal(spec.source, "builtin");
      assert.equal(spec.diagramKind, "custom-track-b");
      assert.ok(allowedVariants.has(spec.variant), `${qid} invalid variant: ${spec.variant}`);
      assert.ok(spec.analogy.trim().length >= 10, `${qid} needs plain-language analogy`);
      assert.ok(spec.steps.length >= 3, `${qid} needs >= 3 visual walkthrough steps`);
      assert.ok(spec.keyFacts.length >= 2, `${qid} needs >= 2 keyFacts`);
      assert.ok(spec.sections.length >= 2, `${qid} needs >= 2 explanation sections`);
      assert.ok(spec.interviewTips.length >= 2, `${qid} needs >= 2 interviewTips`);
      assert.equal(labTypes.clampStepIndex(spec, -5), 0);
      assert.equal(labTypes.clampStepIndex(spec, 999), spec.steps.length - 1);
    }
  });
});

describe("Mode A v2 AI concept diagram generator & store round-trip", () => {
  it("parses valid pipeline, compare, layers and timeline v2 specs and strips HTML", () => {
    const pipelineRaw = [
      "```json",
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "pipeline",
        title: "<b>HTTP 请求生命周期</b>",
        analogy: "就像寄一封跨城挂号信。",
        steps: [
          { id: "s1", label: "① DNS", caption: "先把域名翻译成 IP", highlightIds: ["n1"], tone: "accent" },
          { id: "s2", label: "② TCP", caption: "三次握手建立可靠连接", highlightIds: ["n2"], tone: "ok" }
        ],
        keyFacts: [{ label: "握手次数", value: "3 次", note: "SYN/ACK", tone: "ok" }],
        sections: [{ heading: "为什么需要握手", body: "确保双方收发通道都正常。" }],
        interviewTips: ["重点提 SYN/ACK 序列号确认"],
        pipelineNodes: [
          { id: "n1", title: "DNS", sub: "域名解析", tone: "accent" },
          { id: "n2", title: "TCP", sub: "三次握手", tone: "ok" }
        ]
      }),
      "```"
    ].join("\n");
    const pSpec = genMod.parseGeneratedLearnLabJson(pipelineRaw, "Q-011");
    assert.equal(pSpec.schemaVersion, 2);
    assert.equal(pSpec.diagramKind, "pipeline");
    assert.equal(pSpec.title, "HTTP 请求生命周期");
    assert.equal(pSpec.source, "ai-cached");
    assert.equal(pSpec.pipelineNodes?.length, 2);

    const compareSpec = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "compare",
        title: "WHERE vs HAVING",
        analogy: "先筛原料再熬汤，还是熬好汤再尝咸淡。",
        steps: [
          { id: "s1", label: "① 过滤时机", caption: "WHERE 在分组前，HAVING 在分组后" },
          { id: "s2", label: "② 聚合函数", caption: "WHERE 不能直接用 COUNT/SUM" }
        ],
        sections: [{ heading: "执行顺序", body: "FROM -> WHERE -> GROUP BY -> HAVING。" }],
        compareData: {
          leftTitle: "WHERE",
          rightTitle: "HAVING",
          rows: [
            { id: "r1", aspect: "时机", left: "分组前", right: "分组后" },
            { id: "r2", aspect: "聚合", left: "不支持", right: "支持 COUNT/SUM" }
          ]
        }
      }),
      "Q-012"
    );
    assert.equal(compareSpec.diagramKind, "compare");
    assert.equal(compareSpec.compareData?.rows.length, 2);

    const layersSpec = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "layers",
        title: "OSI 模型",
        analogy: "快递打包一层层贴面单。",
        steps: [
          { id: "s1", label: "① 应用层", caption: "HTTP/JSON 数据" },
          { id: "s2", label: "② 传输层", caption: "TCP/UDP 端口与可靠性" }
        ],
        sections: [{ heading: "分层解耦", body: "每层只管自己职责。" }],
        layerItems: [
          { id: "l1", title: "应用层", sub: "HTTP", tag: "L7" },
          { id: "l2", title: "传输层", sub: "TCP/UDP", tag: "L4" }
        ]
      }),
      "Q-013"
    );
    assert.equal(layersSpec.diagramKind, "layers");
    assert.equal(layersSpec.layerItems?.length, 2);

    const timelineSpec = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "timeline",
        title: "超时预算",
        analogy: "像接力跑每人都有截止时间。",
        steps: [
          { id: "s1", label: "① 接入", caption: "网关鉴权耗时" },
          { id: "s2", label: "② 超线", caption: "后端慢查询触发超时" }
        ],
        sections: [{ heading: "级联超时", body: "下游超时不能大于上游。" }],
        timelineLanes: [
          { id: "t1", label: "网关", startPct: 0, widthPct: 25, valueText: "50ms", tone: "ok" },
          { id: "t2", label: "DB", startPct: 25, widthPct: 65, valueText: "300ms", tone: "error" }
        ],
        timelineMarker: { pct: 70, label: "SLA 200ms" }
      }),
      "Q-014"
    );
    assert.equal(timelineSpec.diagramKind, "timeline");
    assert.equal(timelineSpec.timelineMarker?.label, "SLA 200ms");
  });

  it("accepts omitted or string '2' schemaVersion when v2 fields are valid, while rejecting v1 and unknown versions", () => {
    const validBase = {
      diagramKind: "pipeline",
      title: "兼容测试图解",
      analogy: "就像一条清晰的三站流水线。",
      steps: [
        { id: "s1", label: "① 入口", caption: "接收并校验输入" },
        { id: "s2", label: "② 处理", caption: "完成核心计算" }
      ],
      sections: [{ heading: "核心原理", body: "按顺序流转保证清晰可维护。" }],
      pipelineNodes: [
        { id: "n1", title: "入口" },
        { id: "n2", title: "处理" }
      ]
    };

    const omittedSpec = genMod.parseGeneratedLearnLabJson(JSON.stringify(validBase), "Q-015");
    assert.equal(omittedSpec.schemaVersion, 2);
    assert.equal(omittedSpec.questionId, "Q-015");

    const strVerSpec = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({ ...validBase, schemaVersion: "2" }),
      "Q-016"
    );
    assert.equal(strVerSpec.schemaVersion, 2);
    assert.equal(strVerSpec.questionId, "Q-016");

    assert.throws(() =>
      genMod.parseGeneratedLearnLabJson(JSON.stringify({ ...validBase, schemaVersion: 1 }), "Q-099")
    );
    assert.throws(() =>
      genMod.parseGeneratedLearnLabJson(JSON.stringify({ ...validBase, schemaVersion: 99 }), "Q-099")
    );
  });

  it("unwraps live AGY CLI response envelope, rejects error status, and safely unwraps in parseGeneratedLearnLabJson", () => {
    const inner = JSON.stringify({
      schemaVersion: 2,
      diagramKind: "compare",
      title: "进程 vs 线程 vs 协程",
      analogy: "工厂、车间工位与流水线工人的关系。",
      steps: [
        { id: "s1", label: "① 资源隔离", caption: "进程各自独立地址空间" },
        { id: "s2", label: "② 轻量调度", caption: "协程在用户态切换成本最低" }
      ],
      sections: [{ heading: "核心差异", body: "隔离越强成本越高。" }],
      compareData: {
        leftTitle: "进程/线程",
        rightTitle: "协程",
        rows: [
          { id: "r1", aspect: "调度", left: "内核态", right: "用户态" },
          { id: "r2", aspect: "开销", left: "较重", right: "极轻" }
        ]
      }
    });
    const liveEnvelope = JSON.stringify({
      conversation_id: "6e01872a-e410-45d5-a6ed-9a4b9bce6814",
      status: "SUCCESS",
      response: "```json\n" + inner + "\n```\n",
      duration_seconds: 9.8,
      num_turns: 1,
      usage: { input_tokens: 19967, output_tokens: 73, total_tokens: 20040 }
    });

    const unwrapped = genMod.unwrapAgyLearnEnvelope(liveEnvelope);
    assert.ok(unwrapped.includes("进程 vs 线程 vs 协程"));

    const parsedDirect = genMod.parseGeneratedLearnLabJson(liveEnvelope, "Q-009");
    assert.equal(parsedDirect.schemaVersion, 2);
    assert.equal(parsedDirect.diagramKind, "compare");
    assert.equal(parsedDirect.compareData?.rows.length, 2);

    assert.throws(() =>
      genMod.unwrapAgyLearnEnvelope(
        JSON.stringify({ status: "ERROR", error: "quota exceeded" })
      )
    );
  });

  it("supports 6-node pipeline, 6-row compare, 6-layer layers, 6 steps without truncation and preserves sourceDocs", () => {
    const spec6 = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "pipeline",
        title: "黑盒六大方法",
        analogy: "挑作业检查的六套组合拳。",
        sourceDocs: ["概念-黑盒测试用例设计方法.md", "00-高频面试刷题总表.md"],
        steps: [1, 2, 3, 4, 5, 6].map((n) => ({
          id: `s${n}`,
          label: `① 方法${n}`,
          caption: `第 ${n} 个黑盒方法说明`,
          highlightIds: [`n${n}`]
        })),
        keyFacts: [1, 2, 3, 4, 5, 6].map((n) => ({
          label: `点${n}`,
          value: `V${n}`
        })),
        sections: [{ heading: "总结", body: "六个方法缺一不可。" }],
        pipelineNodes: [1, 2, 3, 4, 5, 6].map((n) => ({
          id: `n${n}`,
          title: `方法 ${n}`,
          sub: `说明 ${n}`
        }))
      }),
      "Q-001"
    );
    assert.equal(spec6.pipelineNodes?.length, 6);
    assert.equal(spec6.steps.length, 6);
    assert.equal(spec6.keyFacts.length, 6);
    assert.deepEqual(spec6.sourceDocs, ["概念-黑盒测试用例设计方法.md", "00-高频面试刷题总表.md"]);

    const cmp6 = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "compare",
        title: "六维对比",
        analogy: "六个维度逐一对照。",
        steps: [
          { id: "s1", label: "① 维1", caption: "说明1" },
          { id: "s2", label: "② 维2", caption: "说明2" }
        ],
        sections: [{ heading: "对比", body: "完整保留 6 行。" }],
        compareData: {
          leftTitle: "A",
          rightTitle: "B",
          rows: [1, 2, 3, 4, 5, 6].map((n) => ({
            id: `r${n}`,
            aspect: `维度${n}`,
            left: `A${n}`,
            right: `B${n}`
          }))
        }
      }),
      "Q-020"
    );
    assert.equal(cmp6.compareData?.rows.length, 6);

    const lay6 = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "layers",
        title: "六层结构",
        analogy: "像六层蛋糕。",
        steps: [
          { id: "s1", label: "① 层1", caption: "说明1" },
          { id: "s2", label: "② 层2", caption: "说明2" }
        ],
        sections: [{ heading: "结构", body: "完整保留 6 层。" }],
        layerItems: [1, 2, 3, 4, 5, 6].map((n) => ({
          id: `l${n}`,
          title: `层级 ${n}`,
          sub: `职责 ${n}`
        }))
      }),
      "Q-021"
    );
    assert.equal(lay6.layerItems?.length, 6);
  });

  it("collectLearnVaultContext auto-matches OB concept card and injects full grounding into buildLearnLabPrompt", async () => {
    const files = new Map([
      [
        "职业OS/10-概念与经验知识网/概念-黑盒测试用例设计方法.md",
        "---\ntitle: 黑盒\n---\n# 概念 · 黑盒测试用例设计方法\n对应题库：Q-001\n包含：等价类、边界值、判定表、正交实验、状态迁移、错误推测。"
      ],
      [
        "职业OS/05-面试题库/QA全流程与避坑指南.md",
        "# QA全流程与避坑指南\n阶段 2 用例设计必须覆盖等价类与边界值。"
      ]
    ]);
    const fakeApp = {
      vault: {
        adapter: {
          exists: async (p) => files.has(p) || Array.from(files.keys()).some((k) => k.startsWith(p + "/")),
          read: async (p) => files.get(p),
          list: async (dir) => ({
            files: Array.from(files.keys()).filter((k) => k.startsWith(dir + "/"))
          })
        }
      },
      metadataCache: {
        getFirstLinkpathDest: () => null
      }
    };
    const q = {
      id: "Q-001",
      section: "一、测试基础与一面 30 秒快答",
      track: "通用基础",
      level: "P5",
      question: "黑盒测试常用用例设计方法有哪些？各自适用什么场景？",
      anchor: "等价类、边界值、判定表/因果图、正交实验、状态迁移、错误推测",
      detailLink: "QA全流程与避坑指南"
    };
    const guide = {
      questionId: "Q-001",
      sourceFile: "01-测试基础与快答.md",
      oneLiner: "六法名字必须报齐",
      coreConclusion: "按输入/组合/状态/经验选打法",
      actionHooks: ["单字段用等价+边界"],
      pitfallGuard: "别只答边界值",
      pitfallBoundary: ["没正式算过正交矩阵表"],
      followUpDefenses: [{ question: "正交和判定表区别？", answer: "因子爆炸用正交" }],
      ammoHint: "影核月度参数"
    };
    const diag = {
      questionId: "Q-001",
      lossReason: "首答只说了边界值",
      p7Rewrite: "一口气报齐六法"
    };
    const ctx = await genMod.collectLearnVaultContext(
      fakeApp,
      { questionBankPath: "职业OS/05-面试题库/00-高频面试刷题总表.md" },
      q,
      guide,
      diag
    );
    assert.equal(ctx.conceptNoteTitle, "概念-黑盒测试用例设计方法.md");
    assert.ok(ctx.conceptNoteExcerpt?.includes("错误推测"));
    assert.equal(ctx.detailNoteTitle, "QA全流程与避坑指南.md");
    assert.ok(ctx.sourceDocs.includes("概念-黑盒测试用例设计方法.md"));
    assert.ok(ctx.sourceDocs.includes("00-高频面试刷题总表.md"));
    assert.ok(ctx.sourceDocs.includes("01-测试基础与快答.md"));

    const prompt = genMod.buildLearnLabPrompt(q, ctx);
    assert.ok(prompt.includes("等价类、边界值、判定表/因果图、正交实验、状态迁移、错误推测"));
    assert.ok(prompt.includes("概念-黑盒测试用例设计方法.md"));
    assert.ok(prompt.includes("严禁为了凑 4 个而强行合并"));
    assert.ok(prompt.includes("首答只说了边界值"));
    assert.ok(prompt.includes("没正式算过正交矩阵表"));
  });

  it("rejects malformed JSON and legacy v1 controls-only JSON", () => {
    assert.throws(() => genMod.parseGeneratedLearnLabJson("not json", "Q-099"));
    assert.throws(() =>
      genMod.parseGeneratedLearnLabJson(
        JSON.stringify({
          engine: "layer-lab",
          title: "旧版实验台",
          controls: [{ kind: "toggle", id: "c1", label: "开关", defaultValue: false }]
        }),
        "Q-099"
      )
    );
  });

  it("persists v2 learn-labs and safely skips stale v1 cached files", async () => {
    const files = new Map();
    const fakeApp = {
      vault: {
        adapter: {
          exists: async (p) => files.has(p) || Array.from(files.keys()).some((k) => k.startsWith(p + "/")),
          mkdir: async () => {},
          read: async (p) => files.get(p),
          write: async (p, c) => { files.set(p, c); },
          list: async (dir) => ({
            files: Array.from(files.keys()).filter((k) => k.startsWith(dir + "/"))
          })
        }
      }
    };
    const settings = { dataFolder: "_drill_data" };
    await storeMod.saveLearnProgressStore(fakeApp, settings, {
      version: 1,
      updatedAt: "",
      items: {
        "Q-046": { questionId: "Q-046", status: "mastered", challengeSolved: true, updatedAt: "2027-01-02T00:00:00Z" }
      }
    });
    const loadedProg = await storeMod.loadLearnProgressStore(fakeApp, settings);
    assert.equal(loadedProg.items["Q-046"].status, "mastered");

    // Seed a valid v2 cache file and a stale v1 cache file
    const v2Spec = genMod.parseGeneratedLearnLabJson(
      JSON.stringify({
        schemaVersion: 2,
        diagramKind: "pipeline",
        title: "测试图解",
        analogy: "通俗类比测试内容。",
        steps: [
          { id: "s1", label: "① 步骤一", caption: "步骤一说明" },
          { id: "s2", label: "② 步骤二", caption: "步骤二说明" }
        ],
        sections: [{ heading: "讲解", body: "详细内容" }],
        pipelineNodes: [
          { id: "n1", title: "A" },
          { id: "n2", title: "B" }
        ]
      }),
      "Q-101"
    );
    await storeMod.saveCachedLearnLab(fakeApp, settings, v2Spec);
    files.set("_drill_data/learn-labs/Q-102.json", JSON.stringify({ engine: "signal-lab", controls: [] }));

    const cached = await storeMod.loadCachedLearnLabs(fakeApp, settings);
    assert.equal(cached["Q-101"]?.source, "ai-cached");
    assert.equal(cached["Q-101"]?.schemaVersion, 2);
    assert.equal(cached["Q-102"], undefined);
  });
});
