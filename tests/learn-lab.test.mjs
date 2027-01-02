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

describe("Track B 15 interactive labs (Q-046..Q-060)", () => {
  it("defines all 15 Track B labs with valid defaults and takeaways", () => {
    for (let n = 46; n <= 60; n++) {
      const qid = `Q-0${n}`;
      const spec = trackB.TRACK_B_LABS[qid];
      assert.ok(spec, `Missing built-in lab for ${qid}`);
      assert.equal(spec.questionId, qid);
      assert.equal(spec.source, "builtin");
      assert.ok(spec.controls.length >= 1, `${qid} needs controls`);
      assert.ok(spec.takeaways.length >= 2, `${qid} needs takeaways`);
      const defaults = labTypes.getDefaultControlValues(spec);
      const ev = labTypes.evaluateLabState(spec, defaults);
      assert.ok(ev.metrics.length >= 2, `${qid} must produce metrics`);
      assert.ok(ev.headline.length > 0, `${qid} must produce diagnosis headline`);
    }
  });

  it("solves representative Track B challenges deterministically", () => {
    // Q-046: 90Hz + mainMs 8 + renderMs 5 -> jank
    const q46 = trackB.TRACK_B_LABS["Q-046"];
    assert.equal(labTypes.evaluateLabState(q46, { refreshHz: "90", mainMs: 5, renderMs: 3 }).challengeSolved, false);
    assert.equal(labTypes.evaluateLabState(q46, { refreshHz: "90", mainMs: 8, renderMs: 5 }).challengeSolved, true);

    // Q-054: observer effect stripped
    const q54 = trackB.TRACK_B_LABS["Q-054"];
    assert.equal(labTypes.evaluateLabState(q54, { logcat: true, metricTool: true, coldStart: true }).challengeSolved, false);
    assert.equal(labTypes.evaluateLabState(q54, { logcat: false, metricTool: false, coldStart: false }).challengeSolved, true);

    // Q-058: floatDrift -> Desync
    const q58 = trackB.TRACK_B_LABS["Q-058"];
    assert.equal(labTypes.evaluateLabState(q58, { jitter: 40, floatDrift: false }).challengeSolved, false);
    assert.equal(labTypes.evaluateLabState(q58, { jitter: 40, floatDrift: true }).challengeSolved, true);
  });
});

describe("Mode A AI lab generator validation & store round-trip", () => {
  it("parses valid fenced JSON lab spec and sanitizes HTML tags", () => {
    const raw = [
      "```json",
      JSON.stringify({
        engine: "layer-lab",
        title: "<b>SQL 索引失效</b>",
        subtitle: "切换写法观察索引命中",
        controls: [{ kind: "toggle", id: "fn", label: "对索引列做函数运算", defaultValue: false }],
        layers: [{ id: "idx", label: "B+Tree 索引", sublabel: "最左前缀", controlId: "fn", faultNote: "会全表扫描" }],
        diagnosisRules: [{ when: [{ controlId: "fn", op: "eq", value: true }], severity: "error", headline: "索引失效", detail: "退化为全表扫描" }],
        defaultDiagnosis: { severity: "ok", headline: "命中索引", detail: "走 range 扫描" },
        challenge: { label: "触发失效", hint: "打开开关", when: [{ controlId: "fn", op: "eq", value: true }] },
        takeaways: ["不在索引列做函数运算"]
      }),
      "```"
    ].join("\n");
    const spec = genMod.parseGeneratedLearnLabJson(raw, "Q-012");
    assert.equal(spec.questionId, "Q-012");
    assert.equal(spec.engine, "layer-lab");
    assert.equal(spec.source, "ai-cached");
    assert.equal(spec.title, "SQL 索引失效");
    assert.equal(labTypes.evaluateLabState(spec, { fn: true }).challengeSolved, true);
  });

  it("rejects malformed or empty-controls AI responses", () => {
    assert.throws(() => genMod.parseGeneratedLearnLabJson("not json at all", "Q-099"));
    assert.throws(() => genMod.parseGeneratedLearnLabJson('{"engine":"layer-lab","controls":[]}', "Q-099"));
  });

  it("persists learn-progress.json and learn-labs/Q-012.json cleanly in memory adapter", async () => {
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

    const q54 = trackB.TRACK_B_LABS["Q-054"];
    await storeMod.saveCachedLearnLab(fakeApp, settings, { ...q54, questionId: "Q-101", source: "ai-cached" });
    const cached = await storeMod.loadCachedLearnLabs(fakeApp, settings);
    assert.equal(cached["Q-101"]?.source, "ai-cached");
  });
});
