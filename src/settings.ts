import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import * as path from "path";
import {
  INTERVIEWER_PERSONA_LIST,
  detectAgyCliPath,
  normalizePersona,
  runEvaluation
} from "./engine";
import { normalizeLanguageMode } from "./englishL2Coach";
import type CareerDrillPlugin from "./main";
import { PACING_TARGETS, normalizeTargetDuration } from "./oralScaffold";
import {
  DEFAULT_SETTINGS,
  UI_COLOR_PALETTES,
  UI_SURFACE_EDITIONS,
  normalizeUiColorPalette,
  normalizeUiSurfaceEdition,
  normalizeUiThemePreset,
  type AgyEffort,
  type ApiFormat,
  type EngineMode,
  type UiThemePreset
} from "./types";

export class CareerDrillSettingTab extends PluginSettingTab {
  plugin: CareerDrillPlugin;

  constructor(app: App, plugin: CareerDrillPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Career Drill · 面试精练台设置" });

    new Setting(containerEl)
      .setName("默认评分大脑引擎")
      .setDesc(
        "默认走本机 AGY CLI（消耗 Antigravity 额度、零额外 API 费用）；在无 CLI 的电脑可一键切换 LLM API。"
      )
      .addDropdown((dd) =>
        dd
          .addOption("agy-cli", "⚡ AGY CLI（本地默认）")
          .addOption("llm-api", "🌐 LLM API（OpenAI 兼容 / Gemini）")
          .setValue(this.plugin.settings.engineMode)
          .onChange(async (val) => {
            this.plugin.settings.engineMode = val as EngineMode;
            await this.plugin.saveSettings();
            this.display();
          })
      );

    containerEl.createEl("h3", { text: "⚡ AGY CLI 配置" });

    new Setting(containerEl)
      .setName("AGY CLI 可执行文件路径")
      .setDesc(
        "留空则自动检测本机 PATH 与默认安装目录；也可手动填写绝对路径（如 .../agy/bin/agy.exe）。"
      )
      .addText((text) =>
        text
          .setPlaceholder("留空自动检测 agy.exe")
          .setValue(this.plugin.settings.agyCliPath)
          .onChange(async (val) => {
            this.plugin.settings.agyCliPath = val.trim();
            await this.plugin.saveSettings();
          })
      )
      .addButton((btn) =>
        btn.setButtonText("自动检测").onClick(async () => {
          const detected = detectAgyCliPath();
          if (detected) {
            this.plugin.settings.agyCliPath = detected;
            await this.plugin.saveSettings();
            new Notice(`已检测到 AGY CLI：${detected}`);
            this.display();
          } else {
            new Notice("未在默认位置或 PATH 中检测到 agy CLI");
          }
        })
      );

    new Setting(containerEl)
      .setName("AGY 推理强度（--effort）")
      .setDesc("练题评分推荐 low（约 8–12 秒，省时省额度）。")
      .addDropdown((dd) =>
        dd
          .addOption("low", "low（推荐·最快）")
          .addOption("medium", "medium（更细致）")
          .addOption("high", "high（深度复盘）")
          .setValue(this.plugin.settings.agyEffort)
          .onChange(async (val) => {
            this.plugin.settings.agyEffort = val as AgyEffort;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("AGY 模型覆盖（可选）")
      .setDesc("留空则使用 agy CLI 当前默认模型。")
      .addText((text) =>
        text
          .setPlaceholder("例如 gemini-4-hydrogen")
          .setValue(this.plugin.settings.agyModel)
          .onChange(async (val) => {
            this.plugin.settings.agyModel = val.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("AGY 超时时间（秒）")
      .addText((text) =>
        text
          .setValue(String(this.plugin.settings.agyTimeoutSec))
          .onChange(async (val) => {
            const num = parseInt(val, 10);
            if (!Number.isNaN(num) && num >= 15) {
              this.plugin.settings.agyTimeoutSec = num;
              await this.plugin.saveSettings();
            }
          })
      );

    containerEl.createEl("h3", { text: "🌐 LLM API 备用引擎配置" });

    new Setting(containerEl)
      .setName("API 协议格式")
      .addDropdown((dd) =>
        dd
          .addOption("openai-compatible", "OpenAI 兼容（DeepSeek/SiliconFlow/中转）")
          .addOption("gemini", "Google Gemini REST API")
          .setValue(this.plugin.settings.apiFormat)
          .onChange(async (val) => {
            this.plugin.settings.apiFormat = val as ApiFormat;
            if (
              val === "gemini" &&
              this.plugin.settings.apiBaseUrl.includes("deepseek")
            ) {
              this.plugin.settings.apiBaseUrl =
                "https://generativelanguage.googleapis.com/v1beta";
              this.plugin.settings.apiModel = "gemini-2.5-flash";
            }
            await this.plugin.saveSettings();
            this.display();
          })
      );

    new Setting(containerEl)
      .setName("API Base URL")
      .addText((text) =>
        text
          .setPlaceholder("https://api.deepseek.com/v1")
          .setValue(this.plugin.settings.apiBaseUrl)
          .onChange(async (val) => {
            this.plugin.settings.apiBaseUrl = val.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("API Key")
      .setDesc("仅保存在本机插件 data.json，切勿提交到公开仓库。")
      .addText((text) => {
        text.inputEl.type = "password";
        text
          .setPlaceholder("sk-...")
          .setValue(this.plugin.settings.apiKey)
          .onChange(async (val) => {
            this.plugin.settings.apiKey = val.trim();
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName("模型名称")
      .addText((text) =>
        text
          .setPlaceholder("deepseek-chat")
          .setValue(this.plugin.settings.apiModel)
          .onChange(async (val) => {
            this.plugin.settings.apiModel = val.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("连通性测试")
      .setDesc("使用当前选中的引擎跑一次 1 句话最小评分测试。")
      .addButton((btn) =>
        btn
          .setButtonText("测试当前引擎")
          .setCta()
          .onClick(async () => {
            btn.setDisabled(true);
            btn.setButtonText("测试中...");
            try {
              const vaultBase = this.plugin.getVaultBasePath();
              const schemaPath = path.join(
                this.plugin.getPluginAbsDir(),
                "drill-schema.json"
              );
              const res = await runEvaluation(
                this.plugin.settings,
                {
                  id: "TEST-001",
                  section: "连通性测试",
                  track: "测试",
                  level: "P5",
                  question: "简述 HTTP 401 和 403 的区别。",
                  anchor: "401 未认证，403 已认证无权限。",
                  detailLink: "",
                  detailNote: "",
                  detailHeading: ""
                },
                "401 是未登录/未认证，403 是已经认证但没有访问权限。",
                schemaPath,
                vaultBase
              );
              new Notice(
                `✅ ${res.engineLabel} 连通成功！得分 ${res.evalResult.score}/10（${res.durationSec ?? "?"}s）`
              );
            } catch (e) {
              new Notice(`❌ 测试失败：${(e as Error).message}`, 8000);
            } finally {
              btn.setDisabled(false);
              btn.setButtonText("测试当前引擎");
            }
          })
      );

    containerEl.createEl("h3", { text: "🎙️ 口述脚手架与面试官人格" });

    const personaSetting = new Setting(containerEl)
      .setName("默认面试官人格")
      .setDesc(
        "影响追问风格与反馈语气；个人评分校准清单（仅了解·不扣分）始终为最高优先级。"
      );
    const personaGroup = personaSetting.controlEl.createDiv({
      cls: "cd-setting-pill-group"
    });
    personaGroup.setAttribute("role", "group");
    personaGroup.setAttribute("aria-label", "默认面试官人格");
    const activePersona = normalizePersona(this.plugin.settings.interviewerPersona);
    for (const meta of INTERVIEWER_PERSONA_LIST) {
      const btn = personaGroup.createEl("button", {
        text: meta.label,
        cls: `cd-setting-pill ${activePersona === meta.id ? "is-active" : ""}`
      });
      btn.type = "button";
      btn.setAttribute("aria-pressed", activePersona === meta.id ? "true" : "false");
      btn.title = meta.description;
      btn.addEventListener("click", async () => {
        await this.plugin.controller.setInterviewerPersona(meta.id);
        this.display();
      });
    }

    const targetSetting = new Setting(containerEl)
      .setName("默认口述目标时长")
      .setDesc("用于刷题工作台实时语速节奏进度条（60s / 90s / 120s）。");
    const targetGroup = targetSetting.controlEl.createDiv({
      cls: "cd-setting-pill-group"
    });
    targetGroup.setAttribute("role", "group");
    targetGroup.setAttribute("aria-label", "默认口述目标时长");
    const activeTarget = normalizeTargetDuration(
      this.plugin.settings.defaultTargetDurationSec
    );
    for (const sec of PACING_TARGETS) {
      const btn = targetGroup.createEl("button", {
        text: `${sec}s`,
        cls: `cd-setting-pill cd-mono cd-tabular ${
          activeTarget === sec ? "is-active" : ""
        }`
      });
      btn.type = "button";
      btn.setAttribute("aria-pressed", activeTarget === sec ? "true" : "false");
      btn.addEventListener("click", async () => {
        await this.plugin.controller.setDefaultTargetDuration(sec);
        this.display();
      });
    }

    const langSetting = new Setting(containerEl)
      .setName("默认作答语言模式")
      .setDesc(
        "主工作台默认语言评分校准；「外企英语」专页始终按 L2 实用短句标准评分。"
      );
    const langGroup = langSetting.controlEl.createDiv({
      cls: "cd-setting-pill-group"
    });
    langGroup.setAttribute("role", "group");
    langGroup.setAttribute("aria-label", "默认作答语言模式");
    const activeLang = normalizeLanguageMode(
      this.plugin.settings.defaultLanguageMode
    );
    for (const item of [
      { id: "zh" as const, label: "中文口述" },
      { id: "en-l2" as const, label: "L2 外企英语" }
    ]) {
      const btn = langGroup.createEl("button", {
        text: item.label,
        cls: `cd-setting-pill ${activeLang === item.id ? "is-active" : ""}`
      });
      btn.type = "button";
      btn.setAttribute("aria-pressed", activeLang === item.id ? "true" : "false");
      btn.addEventListener("click", async () => {
        await this.plugin.controller.setDefaultLanguageMode(item.id);
        this.display();
      });
    }

    const surfaceSetting = new Setting(containerEl)
      .setName("界面外观风格")
      .setDesc(
        "默认启用「3D 软浮雕」。4 套 Atelier 风格均自带悬浮胶囊顶栏、完整浅/深色支持，可与顶栏外观切换器实时同步。"
      );
    const surfaceGroup = surfaceSetting.controlEl.createDiv({
      cls: "cd-setting-pill-group"
    });
    surfaceGroup.setAttribute("role", "radiogroup");
    surfaceGroup.setAttribute("aria-label", "界面外观风格");
    const activeSurface = normalizeUiSurfaceEdition(
      this.plugin.settings.uiSurfaceEdition
    );
    for (const opt of UI_SURFACE_EDITIONS) {
      const btn = surfaceGroup.createEl("button", {
        text: opt.label,
        cls: `cd-setting-pill ${activeSurface === opt.id ? "is-active" : ""}`
      });
      btn.type = "button";
      btn.title = opt.desc;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", activeSurface === opt.id ? "true" : "false");
      btn.addEventListener("click", async () => {
        await this.plugin.controller.setSurfaceEdition(opt.id);
        this.display();
      });
    }

    const paletteSetting = new Setting(containerEl)
      .setName("Atelier 主题配色")
      .setDesc("作用于全部 4 套 Atelier 外观，并自动同步 ECharts 图表色板。");
    const paletteGroup = paletteSetting.controlEl.createDiv({
      cls: "cd-setting-pill-group"
    });
    paletteGroup.setAttribute("role", "radiogroup");
    paletteGroup.setAttribute("aria-label", "Atelier 主题配色");
    const activePalette = normalizeUiColorPalette(
      this.plugin.settings.uiColorPalette
    );
    for (const opt of UI_COLOR_PALETTES) {
      const btn = paletteGroup.createEl("button", {
        text: opt.label,
        cls: `cd-setting-pill ${activePalette === opt.id ? "is-active" : ""}`
      });
      btn.type = "button";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", activePalette === opt.id ? "true" : "false");
      btn.addEventListener("click", async () => {
        await this.plugin.controller.setColorPalette(opt.id);
        this.display();
      });
    }

    const themeSetting = new Setting(containerEl)
      .setName("经典主题预设（原版模式生效）")
      .setDesc(
        "仅在外观切换为「原版经典」时生效：瓷白默认、暖纸适合长口语阅读、晴空适合仪表盘与模拟面试。"
      );
    const themeGroup = themeSetting.controlEl.createDiv({
      cls: "cd-setting-pill-group"
    });
    themeGroup.setAttribute("role", "radiogroup");
    themeGroup.setAttribute("aria-label", "界面主题预设");
    const activeTheme = normalizeUiThemePreset(
      this.plugin.settings.uiThemePreset
    );
    const themeOptions: Array<{ id: UiThemePreset; label: string }> = [
      { id: "porcelain", label: "瓷白 Porcelain" },
      { id: "sage", label: "暖纸 Sage Paper" },
      { id: "azure", label: "晴空 Azure Lab" }
    ];
    for (const opt of themeOptions) {
      const btn = themeGroup.createEl("button", {
        text: opt.label,
        cls: `cd-setting-pill ${activeTheme === opt.id ? "is-active" : ""}`
      });
      btn.type = "button";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", activeTheme === opt.id ? "true" : "false");
      btn.addEventListener("click", async () => {
        await this.plugin.controller.setThemePreset(opt.id);
        this.display();
      });
    }

    containerEl.createEl("h3", { text: "📁 题库与数据路径（Vault 相对路径）" });

    new Setting(containerEl)
      .setName("只读题库主表路径")
      .addText((text) =>
        text
          .setValue(this.plugin.settings.questionBankPath)
          .onChange(async (val) => {
            this.plugin.settings.questionBankPath = val.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("练题数据目录（独立存储）")
      .setDesc("保存 progress.json、fact-inbox.json 与自动生成的准确率看板。")
      .addText((text) =>
        text
          .setValue(this.plugin.settings.dataFolder)
          .onChange(async (val) => {
            this.plugin.settings.dataFolder = val.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("新经验确认后追加目标")
      .addText((text) =>
        text
          .setValue(this.plugin.settings.factPoolPath)
          .onChange(async (val) => {
            this.plugin.settings.factPoolPath = val.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("每次评分后自动同步《刷题准确率看板.md》")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoSyncDashboard)
          .onChange(async (val) => {
            this.plugin.settings.autoSyncDashboard = val;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("每次评分后自动写入可读练习日志")
      .setDesc(
        "追加至 _drill_data/练习日志/YYYY-MM-DD.md（保留原话、纠错与标杆答法，不污染源题库）。"
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoWriteDailyLog)
          .onChange(async (val) => {
            this.plugin.settings.autoWriteDailyLog = val;
            await this.plugin.saveSettings();
          })
      );

    containerEl.createEl("h3", { text: "📚 口语详答与项目弹药库（只读）" });

    new Setting(containerEl)
      .setName("口语详答与诊断目录（100% 只读）")
      .setDesc(
        "扫描 00-诊断手册与 01–07 详答 Markdown。以上目录 100% 只读访问，插件绝不向其中写入任何文件。"
      )
      .addText((text) =>
        text
          .setValue(this.plugin.settings.spokenGuideFolder)
          .onChange(async (val) => {
            this.plugin.settings.spokenGuideFolder = val.trim();
            await this.plugin.saveSettings();
          })
      )
      .addButton((btn) =>
        btn.setButtonText("重置默认").onClick(async () => {
          this.plugin.settings.spokenGuideFolder =
            DEFAULT_SETTINGS.spokenGuideFolder;
          await this.plugin.saveSettings();
          this.display();
        })
      );

    new Setting(containerEl)
      .setName("项目复盘与弹药库目录（每行一个，100% 只读）")
      .setDesc(
        "支持多目录聚合 S/A 级复盘卡（自动排除总账索引与 B 级杂务）。以上目录 100% 只读访问，插件绝不写入。"
      )
      .addTextArea((ta) => {
        ta.inputEl.rows = 3;
        ta.inputEl.style.width = "100%";
        ta.setValue(this.plugin.settings.projectReviewFolders.join("\n")).onChange(
          async (val) => {
            this.plugin.settings.projectReviewFolders = val
              .split(/\r?\n/)
              .map((line) => line.replace(/\\/g, "/").trim())
              .filter(Boolean);
            await this.plugin.saveSettings();
          }
        );
      })
      .addButton((btn) =>
        btn.setButtonText("重置默认").onClick(async () => {
          this.plugin.settings.projectReviewFolders = [
            ...DEFAULT_SETTINGS.projectReviewFolders
          ];
          await this.plugin.saveSettings();
          this.display();
        })
      );

    new Setting(containerEl)
      .setName("重新加载只读资料")
      .setDesc("立即重扫口语详答、诊断手册与项目弹药库（绝不修改源文件）。")
      .addButton((btn) =>
        btn
          .setButtonText("重新加载只读资料")
          .setCta()
          .onClick(async () => {
            btn.setDisabled(true);
            btn.setButtonText("加载中...");
            try {
              const summary = await this.plugin.reloadReadOnlyKnowledge();
              this.plugin.controller.notify();
              new Notice(
                `已重载：详答 ${summary.guides} 题 · 诊断 ${summary.diagnostics} 题 · 项目弹药 S:${summary.sCards} / A:${summary.aCards}（警告 ${summary.warnings}）`,
                5000
              );
            } finally {
              btn.setDisabled(false);
              btn.setButtonText("重新加载只读资料");
            }
          })
      );
  }
}
