import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import esbuild from "esbuild";
import {
  resolveSafeDistPath,
  startPreviewServer
} from "../preview/serve.mjs";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "preview", "dist");
const DIST_BUNDLE = path.join(DIST_DIR, "bundle.js");

let tempDir = "";
let mockNode;
let mockObsidian;
let storeMod;
let parserMod;

async function bundleTsModule(entryFile, outName, withAlias = false) {
  const outFile = path.join(tempDir, outName);
  const plugins = withAlias
    ? [
        {
          name: "preview-alias",
          setup(build) {
            build.onResolve({ filter: /^obsidian$/ }, () => ({
              path: path.join(ROOT, "preview", "mock-obsidian.ts")
            }));
            build.onResolve(
              { filter: /^(?:node:)?(?:child_process|fs|os|path|util)$/ },
              () => ({
                path: path.join(ROOT, "preview", "mock-node.ts")
              })
            );
          }
        }
      ]
    : [];

  await esbuild.build({
    entryPoints: [entryFile],
    outfile: outFile,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "es2020",
    plugins,
    logLevel: "silent"
  });
  return import(pathToFileURL(outFile).href);
}

function rawHttpRequest(port, method, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, method, path: rawPath },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8")
          })
        );
      }
    );
    req.on("error", reject);
    req.end();
  });
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "cd-stage0-adv-"));
  mockNode = await bundleTsModule(
    path.join(ROOT, "preview", "mock-node.ts"),
    "mock-node.mjs"
  );
  mockObsidian = await bundleTsModule(
    path.join(ROOT, "preview", "mock-obsidian.ts"),
    "mock-obsidian.mjs"
  );
  storeMod = await bundleTsModule(
    path.join(ROOT, "src", "store.ts"),
    "store.mjs",
    true
  );
  parserMod = await bundleTsModule(
    path.join(ROOT, "src", "parser.ts"),
    "parser.mjs",
    true
  );
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe("Stage 0 Adversarial: preview/serve.mjs security & HTTP contract", () => {
  let srv;
  let extraDist;

  before(async () => {
    extraDist = path.join(tempDir, "dist-fixture");
    fs.mkdirSync(extraDist, { recursive: true });
    fs.writeFileSync(path.join(extraDist, "index.html"), "<html>ok</html>");
    fs.writeFileSync(path.join(extraDist, "weird.xyz"), "opaque-data");
    fs.writeFileSync(path.join(extraDist, "sample.json"), '{"ok":true}');
    fs.mkdirSync(path.join(extraDist, "sub"), { recursive: true });
    fs.writeFileSync(path.join(extraDist, "sub", "index.html"), "sub-ok");
    fs.mkdirSync(path.join(extraDist, "empty-dir"), { recursive: true });
    // Sibling prefix directory outside distDir to catch startsWith(distDir) bug
    const siblingDir = path.join(tempDir, "dist-fixture-secret");
    fs.mkdirSync(siblingDir, { recursive: true });
    fs.writeFileSync(path.join(siblingDir, "leak.txt"), "TOP-SECRET");

    srv = await startPreviewServer({ port: 0, distDir: extraDist });
  });

  after(async () => {
    if (srv?.server) {
      await new Promise((resolve) => srv.server.close(resolve));
    }
  });

  test("blocks path traversal variants (.., encoded, double-encoded, backslash, null byte, Windows drive)", async () => {
    const blocked = [
      "/../../package.json",
      "/../dist-fixture-secret/leak.txt",
      "/%2e%2e/package.json",
      "/%2E%2E/main.js",
      "/%252e%252e/package.json",
      "/%25252e%25252e/package.json",
      "/..\\..\\package.json",
      "/%2e%2e%5cmain.js",
      "/%2e%2e%2fpackage.json",
      "/index.html%00.js",
      "/sub/../../package.json",
      "/C:/Windows/win.ini"
    ];

    for (const p of blocked) {
      const res = await rawHttpRequest(srv.port, "GET", p);
      assert.equal(
        res.status,
        403,
        `Expected 403 for traversal "${p}", got ${res.status} body=${res.body}`
      );
      assert.ok(
        !res.body.includes("TOP-SECRET"),
        `Leak detected for "${p}"`
      );
    }

    // Direct function check for raw null byte (Node http client rejects raw \0)
    assert.equal(resolveSafeDistPath("/index.html\0.js", extraDist).status, 403);
    assert.equal(resolveSafeDistPath("/../dist-fixture-secret/leak.txt", extraDist).status, 403);
  });

  test("rejects malformed percent-encoding with 400", async () => {
    const res = await rawHttpRequest(srv.port, "GET", "/%E0%A4%A");
    assert.equal(res.status, 400);
  });

  test("returns 404 for missing file and directory without index.html", async () => {
    const r1 = await rawHttpRequest(srv.port, "GET", "/does-not-exist.js");
    assert.equal(r1.status, 404);
    const r2 = await rawHttpRequest(srv.port, "GET", "/empty-dir");
    assert.equal(r2.status, 404);
  });

  test("serves known MIME types, fallback octet-stream for unknown extension, and HEAD with empty body", async () => {
    const jsonRes = await rawHttpRequest(srv.port, "GET", "/sample.json?cache=1#top");
    assert.equal(jsonRes.status, 200);
    assert.match(String(jsonRes.headers["content-type"]), /application\/json/);
    assert.equal(jsonRes.headers["cache-control"], "no-store");

    const unknownRes = await rawHttpRequest(srv.port, "GET", "/weird.xyz");
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownRes.headers["content-type"], "application/octet-stream");

    const headRes = await rawHttpRequest(srv.port, "HEAD", "/index.html");
    assert.equal(headRes.status, 200);
    assert.equal(headRes.body, "");
  });

  test("rejects non-GET/HEAD methods with 405", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
      const res = await rawHttpRequest(srv.port, method, "/index.html");
      assert.equal(res.status, 405, `Expected 405 for ${method}, got ${res.status}`);
    }
  });

  test("binds strictly to 127.0.0.1 and shuts down cleanly on SIGTERM", async () => {
    assert.equal(srv.server.address().address, "127.0.0.1");
    assert.ok(srv.url.startsWith("http://127.0.0.1:"));

    const child = spawn(
      process.execPath,
      [path.join(ROOT, "preview", "serve.mjs"), "--port", "0"],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] }
    );

    const startedUrl = await new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        child.kill();
        reject(new Error("serve.mjs failed to start"));
      }, 5000);
      child.stdout.on("data", (buf) => {
        const m = buf.toString("utf8").match(/http:\/\/127\.0\.0\.1:\d+/);
        if (m) {
          clearTimeout(t);
          resolve(m[0]);
        }
      });
      child.once("exit", (code) => {
        clearTimeout(t);
        reject(new Error(`serve.mjs exited early: ${code}`));
      });
    });

    assert.ok(startedUrl.startsWith("http://127.0.0.1:"));
    const exitResult = await new Promise((resolve) => {
      child.once("exit", (code, signal) => resolve({ code, signal }));
      child.kill("SIGTERM");
    });
    // On Windows child.kill("SIGTERM") terminates cleanly (code null/0, signal SIGTERM or exit 0)
    assert.ok(
      exitResult.code === 0 || exitResult.signal === "SIGTERM",
      `Unexpected exit result: ${JSON.stringify(exitResult)}`
    );
  });
});

describe("Stage 0 Adversarial: mock-node.ts explicit failure & safe stubs", () => {
  test("spawn() always throws explicit error with zero silent fallback", () => {
    assert.throws(
      () => mockNode.spawn("agy.exe", ["--print", "hi"]),
      (err) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /预览沙盒禁调本地 agy\.exe/);
        assert.match(err.message, /严禁静默降级/);
        return true;
      }
    );
  });

  test("safe stubs behave deterministically", () => {
    assert.equal(mockNode.existsSync("C:\\Windows\\System32\\cmd.exe"), false);
    assert.equal(mockNode.homedir(), "/preview-home");
    assert.equal(mockNode.join("a", "b\\c", "..", "d"), "a/b/d");
    assert.equal(mockNode.normalize(""), ".");
    assert.equal(mockNode.dirname("/a/b/c.ts"), "/a/b");
    assert.equal(mockNode.basename("/a/b/c.ts"), "c.ts");
    assert.equal(mockNode.resolve("foo", "bar/../baz"), "/foo/baz");
  });
});

describe("Stage 0 Adversarial: mock-obsidian.ts FixtureVault & requestUrl", () => {
  test("FixtureVault instances are isolated and reset restores exact initial state", async () => {
    const a1 = new mockObsidian.FileSystemAdapter();
    const a2 = new mockObsidian.FileSystemAdapter();

    const initialCount = Object.keys(a1.snapshot()).length;
    await a1.write("extra/test.json", '{"temp":true}');
    assert.equal(await a1.exists("extra/test.json"), true);
    assert.equal(await a2.exists("extra/test.json"), false);
    assert.equal(await a1.exists("extra"), true);

    a1.reset();
    assert.equal(await a1.exists("extra/test.json"), false);
    assert.equal(await a1.exists("extra"), false);
    assert.equal(Object.keys(a1.snapshot()).length, initialCount);
  });

  test("normalizePath cleans slashes consistently", () => {
    assert.equal(mockObsidian.normalizePath("\\\\a\\b///c/"), "a/b/c");
    assert.equal(mockObsidian.normalizePath("/foo/bar/"), "foo/bar");
    assert.equal(mockObsidian.normalizePath(""), "");
  });

  test("missing file and malformed JSON resilience with src/store.ts", async () => {
    const adapter = new mockObsidian.FileSystemAdapter(new Map());
    assert.equal(await adapter.exists("missing.json"), false);
    await assert.rejects(
      () => adapter.read("missing.json"),
      /FixtureVault file not found/
    );

    const mockApp = new mockObsidian.App(adapter);
    // Missing progress.json -> store returns empty default store
    const emptyProgress = await storeMod.loadProgressStore(mockApp, "_drill_data");
    assert.equal(emptyProgress.version, 1);
    assert.deepEqual(emptyProgress.items, {});

    // Corrupt JSON -> store recovers gracefully (does not crash)
    await adapter.write("_drill_data/progress.json", "{not valid json!!!");
    await assert.doesNotReject(async () => {
      const recovered = await storeMod.loadProgressStore(mockApp, "_drill_data");
      assert.equal(recovered.version, 1);
    });

    await adapter.write("_drill_data/fact-inbox.json", "<<<corrupt>>>");
    const inbox = await storeMod.loadFactInbox(mockApp, "_drill_data");
    assert.equal(inbox.version, 1);
    assert.deepEqual(inbox.items, []);

    await adapter.write("_drill_data/rubric-overrides.json", "null");
    const rubric = await storeMod.loadRubricOverrides(mockApp, "_drill_data");
    assert.equal(rubric.version, 1);
    assert.deepEqual(rubric.rules, []);

    await adapter.write("_drill_data/mock-reports.json", "[1,2,3]");
    const reports = await storeMod.loadMockReports(mockApp, "_drill_data");
    assert.equal(reports.version, 1);
    assert.deepEqual(reports.reports, []);
  });

  test("requestUrl strictly rejects all non-preview.mock URLs", async () => {
    const forbiddenUrls = [
      "https://api.openai.com/v1/chat/completions",
      "http://preview.mock.evil.com/v1/chat/completions",
      "http://preview.mock@evil.com/v1/chat/completions",
      "http://127.0.0.1:4179/",
      "file:///C:/Windows/win.ini",
      "javascript:alert(1)",
      ""
    ];
    for (const badUrl of forbiddenUrls) {
      await assert.rejects(
        () => mockObsidian.requestUrl({ url: badUrl, method: "POST" }),
        /预览沙盒拦截非 Mock 网络请求/,
        `Expected rejection for "${badUrl}"`
      );
    }
  });

  test("requestUrl handles empty, 20KB, XSS, Unicode/emoji answers deterministically", async () => {
    mockObsidian.setMockMode("normal");

    const cases = [
      "",
      "   \n\t  ",
      "🔥🚀🎯 等价类 边界值 状态迁移 弱网 安全 PICO MCP ICMP",
      '<img src=x onerror=alert(1)><script>alert(2)</script> ' + "A".repeat(20000)
    ];

    for (const ans of cases) {
      const body = JSON.stringify({
        messages: [
          {
            role: "user",
            content: `题号: Q-001\n=== 候选人真实作答 ===\n${ans}\n请严格返回 JSON 对象。`
          }
        ]
      });
      const res = await mockObsidian.requestUrl({
        url: "http://preview.mock/v1/chat/completions",
        method: "POST",
        body
      });
      assert.equal(res.status, 200);
      const evalJson = JSON.parse(res.json.choices[0].message.content);
      assert.equal(typeof evalJson.score, "number");
      assert.ok(evalJson.score >= 0 && evalJson.score <= 10);
      assert.ok(["green", "yellow", "red"].includes(evalJson.verdict));
      assert.equal(typeof evalJson.ideal_answer_zh, "string");
      assert.equal(typeof evalJson.ideal_answer_en, "string");
    }

    // Error mode returns HTTP 500 cleanly
    mockObsidian.setMockMode("error");
    const errRes = await mockObsidian.requestUrl({
      url: "http://preview.mock/v1/chat/completions",
      method: "POST",
      body: "{}"
    });
    assert.equal(errRes.status, 500);
    assert.match(errRes.json.error, /Mock grading service error/);

    // Clamp delay bounds
    mockObsidian.setMockDelayMs(-50);
    assert.equal(mockObsidian.getMockDelayMs(), 0);
    mockObsidian.setMockDelayMs(999999);
    assert.equal(mockObsidian.getMockDelayMs(), 10000);
    mockObsidian.setMockDelayMs(NaN);
    assert.equal(mockObsidian.getMockDelayMs(), 0);
    mockObsidian.setMockMode("normal");
  });

  test("fixture question bank parses cleanly and malformed markdown tables do not throw", async () => {
    const adapter = new mockObsidian.FileSystemAdapter();
    const bankPath = "02-Areas/04-工作领域/01-工作参考/职业OS/05-面试题库/00-高频面试刷题总表.md";
    const md = await adapter.read(bankPath);
    const parsed = parserMod.parseQuestionBank(md, bankPath);
    assert.ok(parsed.length >= 18 && parsed.length <= 24, `Unexpected question count: ${parsed.length}`);

    const ids = new Set(parsed.map((q) => q.id));
    for (const requiredId of [
      "Q-001", "Q-002", "Q-003", "Q-004", "Q-005",
      "Q-024", "Q-053", "Q-054", "Q-055",
      "Q-028", "Q-029", "Q-070", "Q-072", "Q-073",
      "Q-086", "Q-087", "Q-090"
    ]) {
      assert.ok(ids.has(requiredId), `Missing required fixture question ${requiredId}`);
    }

    // Malformed Markdown tables must not crash parser
    const malformed = [
      "",
      "| not | a | valid |",
      "## Broken\n| ID | Track |\n| --- |\n| Q-999 | only two cols",
      "| `Q-100` | Track B | P6 | <img src=x onerror=alert(1)> | anchor | [[link]] |"
    ];
    for (const badMd of malformed) {
      assert.doesNotThrow(() => parserMod.parseQuestionBank(badMd, "bad.md"));
    }
  });
});

describe("Stage 0 Adversarial: esbuild.preview.mjs bundle isolation", () => {
  test("preview/dist/bundle.js contains zero unresolved require() of node/obsidian modules and zero leaked secrets/vault paths", () => {
    assert.ok(fs.existsSync(DIST_BUNDLE), "preview/dist/bundle.js missing");
    const code = fs.readFileSync(DIST_BUNDLE, "utf8");

    const forbiddenRequires = [
      /require\(["']obsidian["']\)/g,
      /require\(["'](?:node:)?child_process["']\)/g,
      /require\(["'](?:node:)?fs["']\)/g,
      /require\(["'](?:node:)?os["']\)/g,
      /require\(["'](?:node:)?path["']\)/g,
      /require\(["']node:[^"']+["']\)/g
    ];
    for (const rx of forbiddenRequires) {
      const m = code.match(rx);
      assert.equal(m, null, `Bundle leaked forbidden require matching ${rx}: ${String(m)}`);
    }

    assert.equal(
      /Syncthing-Kopia|JHUA-Obsidian-Vault/.test(code),
      false,
      "Bundle must not reference real Obsidian Vault absolute path"
    );
    assert.equal(
      /sk-[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{20,}/.test(code),
      false,
      "Bundle must not contain real API keys"
    );
    assert.equal(
      /fonts\.googleapis\.com|fonts\.gstatic\.com/.test(code),
      false,
      "Bundle must not reference Google Fonts CDN"
    );
  });
});
