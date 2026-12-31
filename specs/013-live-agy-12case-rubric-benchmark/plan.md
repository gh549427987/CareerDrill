# Plan 013: 真实 `agy.exe` 12 题多维评分校准基准（Wave 4）

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写 `职业OS/`，不修改 `specs/CURRENT.md`）
- **目标版本**：`4.3.0`
- **零新依赖原则**：仅使用 Node 内置模块（`child_process`, `fs`, `os`, `path`, `perf_hooks`, `url`, `module`）与仓库既有 `esbuild` devDependency，不引入任何第三方测试或并发库。

---

## 1. 文件改动边界

### 新增文件
| 文件 | 职责 | 依赖 |
| --- | --- | --- |
| `scripts/run-agy-benchmark.mjs` | 独立 CLI 基准脚本：导出纯指标/调度/渲染函数 + `isMain` 入口；在 `os.tmpdir()` 沙盒中以并发 `2` 调度 12 次真实 `agy.exe` 评分并输出报告 | Node 内置 + `esbuild`（仅运行时内存/临时打包 `src/engine.ts`） |
| `tests/stage12-agy-benchmark.test.mjs` | 离线单测：覆盖 `EDGE-01`～`EDGE-10`、并发 `<= 2` 验证、无静默降级、报告 Markdown/JSON 转义与临时目录清理 | `node:test` / `node:assert/strict` + 导入 `scripts/run-agy-benchmark.mjs` 纯函数 |
| `docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md` | 运行 `npm run benchmark:agy` 后生成的真实 12 题校准报告（非手工编造） | 脚本产物 |

### 最小化修改文件
| 文件 | 改动内容 |
| --- | --- |
| `package.json` | 新增 `"benchmark:agy": "node scripts/run-agy-benchmark.mjs"`；将 `tests/stage12-agy-benchmark.test.mjs` 加入 `npm test`；目标阶段将 `"version"` 对齐为 `"4.3.0"` |
| `manifest.json` | 目标阶段将 `"version"` 对齐为 `"4.3.0"` |

> **零修改**：`src/*`、`preview/*`、`styles.css`、`drill-schema.json`（只读复用）、`specs/CURRENT.md` 与 Obsidian `职业OS/` 全部保持零改动。

---

## 2. 关键架构与技术决策

### 2.1 与生产 `src/engine.ts` 零漂移的打包加载策略
`scripts/run-agy-benchmark.mjs` 为原生 ESM `.mjs` 脚本，不能直接 `import` TypeScript 文件；同时严禁把 `SYSTEM_RUBRIC_PROMPT` 等大段 Prompt 复制粘贴到 `.mjs` 里（容易 drift 失真）。

**采用方案**：在 `loadProductionEngineBridge(tmpDir)` 中使用仓库已有 `esbuild.build()`，在内存中以最小 `obsidian` stub（仅提供 `requestUrl: () => { throw new Error("not used in benchmark"); }`）将 `src/engine.ts` 打包到 `path.join(tmpDir, "engine-bridge.cjs")`，再用 `createRequire(import.meta.url)` 加载并导出：
- `buildDrillPrompt`
- `parseAgyEnvelope`
- `normalizeEvalResult`
- `detectAgyCliPath`
- `INTERVIEWER_PERSONAS`

优点：
1. **100% 真实生产 Prompt**（包括 `SYSTEM_RUBRIC_PROMPT`、`L2_ENGLISH_RUBRIC_DIRECTIVE`、`softRules` 区块与 `persona` 指令）；
2. **零仓库残留**（产物落在 `tmpDir` 内，脚本结束即删）；
3. **`--dry-run` 与离线单测同样可用**（秒级 `< 100ms` 打包）。

### 2.2 100% `os.tmpdir()` 隔离与只读守卫
- **只读守卫 `assertSafeOutputPath(targetPath)`**：
  - `path.resolve(targetPath)` 后大小写不敏感检查是否包含 `职业OS`（以及 `JHUA-Obsidian-Vault`）；若命中直接抛错并 exit `2`。
- **临时沙盒**：
  ```js
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "careerdrill-agy-bench-"));
  try {
    const tmpSchemaPath = path.join(tmpDir, "drill-schema.json");
    fs.copyFileSync(repoSchemaPath, tmpSchemaPath);
    // All spawn() calls use cwd: tmpDir and --json-schema tmpSchemaPath
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  ```
- **安全子进程调用**：严格 `spawn(agyBin, args, { cwd: tmpDir, windowsHide: true })`，禁止 `shell: true`；参数顺序与 `src/engine.ts` 一致，`--print <prompt>` 永远在最后；超时后 `child.kill()` 并标记 `settled = true` 防重复回调。

### 2.3 有界并发调度器（`runWithConcurrency`）
- 纯 async worker-pool 实现（约 20 行）：维护共享 cursor `nextIndex`，启动 `Math.min(concurrency, items.length)` 个异步 worker 循环拉取任务并按原索引写回 `results[i]`，保证输出顺序确定（不随完成快慢乱序）。
- 默认 `concurrency = 2`，满足既缩短总耗时（12 题约缩短近一半）又避免触发本机 `agy.exe` 限流/高负载抖动。

### 2.4 误扣检测与口述精炼度算法
- **`checkSoftRuleLeakage(missingPoints, applicableRules)`**：
  - 对文本做 `.normalize("NFKC").toLowerCase().trim()` 归一化；
  - 每条规则匹配 `rule.point` 全文 **或** `rule.matchKeywords` 中长度 >= 3（中文 >= 2）的关键词（英文使用词边界或短语包含，中文使用子串包含），避免误伤无关词。
- **`checkIdealAnswerBrevity(text, lang, options)`**：
  - 复用 `src/oralScaffold.ts` 同款正则与中点语速（中文 `220 CPM`、英文 `120 WPM`），确保口径统一；
  - 英文分句保护常见小数/文件名（如 `libUE4.so`, `v70`）避免把 `libUE4.so` 切成两句影响 `maxSentenceWords`。
- **百分位**：明确使用 **Nearest-Rank**，避免小样本 `n = 12` 插值产生歧义。

### 2.5 真实样本数据防污染与核实
- `BENCHMARK_CASES` 12 条样本硬编码于 `scripts/run-agy-benchmark.mjs` 中，题干与锚点逐字摘自只读真源 `职业OS/05-面试题库/00-高频面试刷题总表.md`；
- `Q-053`、`Q-067`、`Q-087` 的 Green 作答仅引用可核实真源事实（`Creed v70`, `libUE4.so` 实测 `64B` 补丁, `DEX`, `UMG`, `2 PICO devices` / 双 Android 版本真机验收, `KrabAgent`, `moss 37/38 eval`），零编造数字。

---

## 3. 风险与缓解预案

| 风险 | 影响 | 缓解策略 |
| --- | --- | --- |
| `agy.exe` 并发 2 偶发限流或超 90s | 报告存在失败项 | 支持 `--concurrency 1` 与 `--timeout-sec 150` 重跑诊断；如仍失败如实记录错误并保持非零退出码，绝不伪造结果 |
| LLM 对临界 Red/Green 样本出现偶然平分（如都是 6 分） | 单调门禁未通过 | 保持样本真实代表性（绝不作弊塞关键词）；先复核是否属于 Prompt/Rubric 缺陷或样本区分度不足，如实写入校准报告 |
| `softRules` 在 `bar-raiser` 高压人格下被误放入 `missing_points` | 触发 Hard Gate 失败 | 这正是本基准的核心价值——若捕获真实误扣，输出完整证据供后续 Wave 调优 `SYSTEM_RUBRIC_PROMPT` |
| 报告中模型输出包含 ` ``` ` 或 `|` 破坏 Markdown | 报告渲染错乱 | 表格单元格转义 `\|` 与换行；嵌入式 JSON 块动态选择长于正文连续反引号数量的 fence |
| `esbuild` 打包 `src/engine.ts` 时因新依赖报错 | 脚本启动失败 | 在 `engine-bridge` 插件中仅 stub `obsidian`，其他 Node 内置标为 `platform: "node"` |

---

## 4. 回滚预案
本阶段仅新增基准脚本、离线单测与探索期报告文件，不修改任何产品源码 `src/*` 与 Obsidian Vault；若需回滚只需删除新增文件并还原 `package.json` / `manifest.json` 即可。
