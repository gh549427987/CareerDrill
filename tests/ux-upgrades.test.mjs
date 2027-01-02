import assert from "node:assert/strict";
import { describe, it } from "node:test";
import esbuild from "esbuild";

async function loadTs(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-ux-upgrades",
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
  const encoded = Buffer.from(result.outputFiles[0].text, "utf8").toString(
    "base64"
  );
  return import(`data:text/javascript;base64,${encoded}`);
}

const tts = await loadTs("src/tts.ts");
const aiHelpers = await loadTs("src/ui/aiCoachHelpers.ts");
const typesMod = await loadTs("src/types.ts");
const guideParser = await loadTs("src/spokenGuideParser.ts");
const stateMod = await loadTs("src/state.ts");

describe("Spoken guide exact heading & line jump", () => {
  it("parseSpokenGuideModule captures exact sourceHeading and YAML-adjusted sourceLine", () => {
    const md = [
      "---",
      "title: 测试基础详答",
      "---",
      "",
      "# 模块一",
      "",
      "### Q-012 · SQL `WHERE` vs `HAVING`、`LEFT JOIN` 找差集、索引失效 4 大诱因？",
      "- **一句话核心结论**：WHERE 过滤行，HAVING 过滤组。",
      ""
    ].join("\n");
    const parsed = guideParser.parseSpokenGuideModule(md, "01-详解.md");
    assert.equal(parsed.entries.length, 1);
    assert.equal(
      parsed.entries[0].sourceHeading,
      "Q-012 · SQL `WHERE` vs `HAVING`、`LEFT JOIN` 找差集、索引失效 4 大诱因？"
    );
    assert.equal(parsed.entries[0].sourceLine, 6);
  });

  it("openSpokenGuideOrNote passes exact metadataCache heading and eState.line to openLinkText", () => {
    const calls = [];
    const fakeFile = { path: "guides/01-详解.md" };
    const fakePlugin = {
      settings: {
        ...typesMod.DEFAULT_SETTINGS,
        spokenGuideFolder: "guides",
        questionBankPath: "bank.md"
      },
      app: {
        vault: { getAbstractFileByPath: (p) => (p === "guides/01-详解.md" ? fakeFile : null) },
        metadataCache: {
          getFileCache: (f) =>
            f === fakeFile
              ? {
                  headings: [
                    { heading: "模块一", position: { start: { line: 0 } } },
                    {
                      heading: "Q-012 · SQL WHERE vs HAVING、LEFT JOIN 找差集？",
                      position: { start: { line: 120 } }
                    }
                  ]
                }
              : null
        },
        workspace: {
          openLinkText: (...args) => calls.push(args)
        }
      }
    };
    const ctrl = new stateMod.DrillController(fakePlugin);
    ctrl.openSpokenGuideOrNote(
      { id: "Q-012", detailLink: "fallback" },
      {
        questionId: "Q-012",
        sourceFile: "01-详解.md",
        sourceHeading: "Q-012 · SQL `WHERE` vs `HAVING`",
        sourceLine: 6
      }
    );
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0][0],
      "guides/01-详解.md#Q-012 · SQL WHERE vs HAVING、LEFT JOIN 找差集？"
    );
    assert.equal(calls[0][1], "bank.md");
    assert.equal(calls[0][2], false);
    assert.deepEqual(calls[0][3], {
      eState: {
        line: 120,
        subpath: "#Q-012 · SQL WHERE vs HAVING、LEFT JOIN 找差集？"
      }
    });
  });

  it("openSpokenGuideOrNote falls back to sanitized sourceHeading and sourceLine when metadataCache misses", () => {
    const calls = [];
    const fakePlugin = {
      settings: {
        ...typesMod.DEFAULT_SETTINGS,
        spokenGuideFolder: "guides",
        questionBankPath: "bank.md"
      },
      app: {
        vault: { getAbstractFileByPath: () => null },
        metadataCache: { getFirstLinkpathDest: () => null, getFileCache: () => null },
        workspace: { openLinkText: (...args) => calls.push(args) }
      }
    };
    const ctrl = new stateMod.DrillController(fakePlugin);
    ctrl.openSpokenGuideOrNote(
      { id: "Q-012", detailLink: "fallback" },
      {
        questionId: "Q-012",
        sourceFile: "01-详解.md",
        sourceHeading: "Q-012 · SQL `WHERE` vs `HAVING`",
        sourceLine: 42
      }
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "guides/01-详解.md#Q-012 · SQL WHERE vs HAVING");
    assert.deepEqual(calls[0][3], {
      eState: { line: 42, subpath: "#Q-012 · SQL WHERE vs HAVING" }
    });
  });
});

describe("Production Atelier themes · types normalization", () => {
  it("defaults to atelier-3d surface and linen palette", () => {
    assert.equal(typesMod.DEFAULT_SETTINGS.uiSurfaceEdition, "atelier-3d");
    assert.equal(typesMod.DEFAULT_SETTINGS.uiColorPalette, "linen");
    assert.equal(typesMod.DEFAULT_SETTINGS.uiThemePreset, "porcelain");
  });

  it("normalizes surface editions with legacy aliases and safe fallback", () => {
    for (const ed of ["atelier-3d", "atelier-glass", "atelier-spatial", "atelier-zen", "classic"]) {
      assert.equal(typesMod.normalizeUiSurfaceEdition(ed), ed);
    }
    assert.equal(typesMod.normalizeUiSurfaceEdition("atelier"), "atelier-zen");
    assert.equal(typesMod.normalizeUiSurfaceEdition("atelier-gallery"), "atelier-zen");
    for (const bad of ["", null, undefined, "neon", "__proto__", 123]) {
      assert.equal(typesMod.normalizeUiSurfaceEdition(bad), "atelier-3d");
    }
  });

  it("normalizes all 6 color palettes safely", () => {
    for (const pal of ["linen", "matcha", "twilight", "aurora", "rose", "ink"]) {
      assert.equal(typesMod.normalizeUiColorPalette(pal), pal);
    }
    for (const bad of ["", null, undefined, "rainbow", "__proto__"]) {
      assert.equal(typesMod.normalizeUiColorPalette(bad), "linen");
    }
  });
});

describe("UX upgrades · TTS helper (src/tts.ts)", () => {
  it("clamps TTS rate safely into [0.6, 1.5] with 0.95 default", () => {
    assert.equal(tts.clampTtsRate(undefined), 0.95);
    assert.equal(tts.clampTtsRate(Number.NaN), 0.95);
    assert.equal(tts.clampTtsRate(0.1), 0.6);
    assert.equal(tts.clampTtsRate(3.0), 1.5);
    assert.equal(tts.clampTtsRate(1.1), 1.1);
  });

  it("picks natural en-US / en-GB voice and returns null when none match", () => {
    assert.equal(tts.pickEnglishVoice([]), null);
    assert.equal(
      tts.pickEnglishVoice([{ name: "Ting-Ting", lang: "zh-CN" }]),
      null
    );
    const chosen = tts.pickEnglishVoice([
      { name: "Australian Bob", lang: "en-AU" },
      { name: "Microsoft Aria Online (Natural)", lang: "en-US" },
      { name: "Daniel", lang: "en-GB", localService: true }
    ]);
    assert.equal(chosen?.lang, "en-US");
  });

  it("handles missing Web Speech API gracefully in Node without throwing", () => {
    assert.equal(tts.isTtsSupported(), false);
    let errMsg = "";
    const ok = tts.speakEnglishText("Hello interviewer", {
      onError: (m) => {
        errMsg = m;
      }
    });
    assert.equal(ok, false);
    assert.ok(errMsg.includes("不支持"));
    assert.doesNotThrow(() => tts.stopEnglishSpeech());
  });
});

describe("UX upgrades · buildAskAiPrompt", () => {
  const sampleQ = {
    id: "Q-009",
    section: "一、测试基础与一面 30 秒快答",
    track: "通用基础",
    level: "P5",
    question: "进程、线程、协程区别？死锁产生的四个必要条件？",
    anchor: "互斥+占有且等待+不可剥夺+循环等待",
    detailLink: "02-计算机网络与分布式系统深度八股"
  };

  it("returns empty string for null question", () => {
    assert.equal(aiHelpers.buildAskAiPrompt(null), "");
  });

  it("builds structured Chinese deep-dive prompt with draft context", () => {
    const prompt = aiHelpers.buildAskAiPrompt(sampleQ, {
      draft: "死锁好像有四个条件，不太懂怎么破坏"
    });
    assert.ok(prompt.includes("Q-009"));
    assert.ok(prompt.includes("进程、线程、协程区别"));
    assert.ok(prompt.includes("死锁好像有四个条件"));
    assert.ok(prompt.includes("易混概念对比表"));
  });

  it("builds L2 short-sentence English coaching prompt when language='en-l2'", () => {
    const prompt = aiHelpers.buildAskAiPrompt(sampleQ, {
      language: "en-l2",
      draft: "I am stuck on explaining coroutine."
    });
    assert.ok(prompt.includes("L2 实用口语短句"));
    assert.ok(prompt.includes("Q-009"));
    assert.ok(prompt.includes("<= 18 词"));
    assert.ok(prompt.includes("I am stuck on explaining coroutine."));
  });
});
