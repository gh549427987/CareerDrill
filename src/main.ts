import {
  Editor,
  FileSystemAdapter,
  MarkdownView,
  Menu,
  Plugin,
  WorkspaceLeaf,
  normalizePath
} from "obsidian";
import * as path from "path";
import { normalizePersona } from "./engine";
import { normalizeLanguageMode } from "./englishL2Coach";
import { normalizeTargetDuration } from "./oralScaffold";
import type { LearnLabSpec } from "./learnLabTypes";
import { parseQuestionBank } from "./parser";
import {
  createEmptyProjectAmmoBundle,
  loadProjectAmmoBundle
} from "./projectAmmoParser";
import { CareerDrillSettingTab } from "./settings";
import {
  createEmptySpokenGuideBundle,
  loadSpokenGuideBundle
} from "./spokenGuideParser";
import { DrillController } from "./state";
import {
  loadCachedLearnLabs,
  loadFactInbox,
  loadLearnProgressStore,
  loadMockReports,
  loadProgressStore,
  loadRubricOverrides,
  saveCachedLearnLab,
  saveFactInbox,
  saveLearnProgressStore,
  saveMockReports,
  saveProgressStore,
  saveRubricOverrides
} from "./store";
import {
  type CareerDrillSettings,
  DEFAULT_SETTINGS,
  type DrillQuestion,
  type FactInboxStore,
  type LearnProgressStore,
  type MockReportStore,
  normalizeUiColorPalette,
  normalizeUiSurfaceEdition,
  normalizeUiThemePreset,
  type ProgressStore,
  type ProjectAmmoBundle,
  type RubricOverrideStore,
  type SpokenGuideBundle
} from "./types";
import {
  CareerDrillSidebarView,
  CareerDrillWorkspaceView,
  VIEW_TYPE_SIDEBAR,
  VIEW_TYPE_WORKSPACE
} from "./views";

export default class CareerDrillPlugin extends Plugin {
  settings: CareerDrillSettings = { ...DEFAULT_SETTINGS };
  questions: DrillQuestion[] = [];
  progressStore: ProgressStore = { version: 1, updatedAt: "", items: {} };
  factInbox: FactInboxStore = { version: 1, updatedAt: "", items: [] };
  rubricOverrides: RubricOverrideStore = { version: 1, updatedAt: "", rules: [] };
  mockReportStore: MockReportStore = { version: 1, updatedAt: "", reports: [] };
  learnProgressStore: LearnProgressStore = { version: 1, updatedAt: "", items: {} };
  cachedLearnLabs: Record<string, LearnLabSpec> = {};
  spokenGuideBundle: SpokenGuideBundle = createEmptySpokenGuideBundle();
  projectAmmoBundle: ProjectAmmoBundle = createEmptyProjectAmmoBundle();
  controller: DrillController;
  private loaded = false;

  constructor(app: Plugin["app"], manifest: Plugin["manifest"]) {
    super(app, manifest);
    this.controller = new DrillController(this);
  }

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(
      VIEW_TYPE_WORKSPACE,
      (leaf: WorkspaceLeaf) => new CareerDrillWorkspaceView(leaf, this)
    );
    this.registerView(
      VIEW_TYPE_SIDEBAR,
      (leaf: WorkspaceLeaf) => new CareerDrillSidebarView(leaf, this)
    );

    // Default ribbon opens the full-width Main Tab Studio!
    this.addRibbonIcon("target", "打开面试精练台（大屏工作台）", () => {
      this.activateWorkspaceView();
    });

    this.addCommand({
      id: "open-career-drill-workspace",
      name: "打开面试精练台（大屏主标签页）",
      callback: () => this.activateWorkspaceView()
    });

    this.addCommand({
      id: "open-career-drill-sidebar",
      name: "打开精练快栏（右侧轻量侧边栏）",
      callback: () => this.activateSidebarView()
    });

    this.addCommand({
      id: "drill-smart-next",
      name: "智能抽取下一道高频题",
      callback: async () => {
        await this.activateWorkspaceView();
        this.controller.drawNext();
      }
    });

    this.addCommand({
      id: "drill-selected-text",
      name: "用精练快栏练习当前选中内容",
      editorCallback: async (editor: Editor, view: MarkdownView) => {
        const sel = editor.getSelection();
        await this.activateSidebarView();
        this.controller.loadCustomSelection(sel, view.file?.path ?? "");
      }
    });

    this.registerEvent(
      this.app.workspace.on(
        "editor-menu",
        (menu: Menu, editor: Editor, view: MarkdownView) => {
          const sel = editor.getSelection().trim();
          if (!sel) return;
          menu.addItem((item) => {
            item
              .setTitle("🎯 用 Career Drill 练习选中内容")
              .setIcon("target")
              .onClick(async () => {
                await this.activateSidebarView();
                this.controller.loadCustomSelection(sel, view.file?.path ?? "");
              });
          });
        }
      )
    );

    this.addSettingTab(new CareerDrillSettingTab(this.app, this));
  }

  onunload(): void {
    this.controller.dispose();
    this.app.workspace.detachLeavesOfType(VIEW_TYPE_WORKSPACE);
    this.app.workspace.detachLeavesOfType(VIEW_TYPE_SIDEBAR);
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    await this.reloadAllData();
    this.controller.ensureInitialQuestion();
    this.loaded = true;
  }

  async reloadAllData(): Promise<void> {
    const bankPath = normalizePath(this.settings.questionBankPath);
    if (await this.app.vault.adapter.exists(bankPath)) {
      const md = await this.app.vault.adapter.read(bankPath);
      this.questions = parseQuestionBank(md);
    } else {
      this.questions = [];
    }
    this.progressStore = await loadProgressStore(this.app, this.settings);
    this.factInbox = await loadFactInbox(this.app, this.settings);
    this.rubricOverrides = await loadRubricOverrides(this.app, this.settings);
    this.mockReportStore = await loadMockReports(this.app, this.settings);
    this.learnProgressStore = await loadLearnProgressStore(this.app, this.settings);
    this.cachedLearnLabs = await loadCachedLearnLabs(this.app, this.settings);
    await this.reloadReadOnlyKnowledge();
  }

  async reloadReadOnlyKnowledge(): Promise<{
    guides: number;
    diagnostics: number;
    sCards: number;
    aCards: number;
    warnings: number;
  }> {
    try {
      this.spokenGuideBundle = await loadSpokenGuideBundle(
        this.app,
        this.settings.spokenGuideFolder
      );
    } catch (err) {
      this.spokenGuideBundle = createEmptySpokenGuideBundle();
      this.spokenGuideBundle.warnings.push(
        `加载口语详答失败：${(err as Error)?.message ?? String(err)}`
      );
    }
    try {
      this.projectAmmoBundle = await loadProjectAmmoBundle(
        this.app,
        this.settings.projectReviewFolders
      );
    } catch (err) {
      this.projectAmmoBundle = createEmptyProjectAmmoBundle();
      this.projectAmmoBundle.warnings.push(
        `加载项目弹药失败：${(err as Error)?.message ?? String(err)}`
      );
    }
    const sCards = this.projectAmmoBundle.cards.filter((c) => c.tier === "S").length;
    const aCards = this.projectAmmoBundle.cards.filter((c) => c.tier === "A").length;
    return {
      guides: Object.keys(this.spokenGuideBundle.guidesById).length,
      diagnostics: Object.keys(this.spokenGuideBundle.diagnosticsById).length,
      sCards,
      aCards,
      warnings:
        this.spokenGuideBundle.warnings.length +
        this.projectAmmoBundle.warnings.length
    };
  }

  async persistProgress(): Promise<void> {
    await saveProgressStore(this.app, this.settings, this.progressStore);
  }

  async persistInbox(): Promise<void> {
    await saveFactInbox(this.app, this.settings, this.factInbox);
  }

  async persistRubricOverrides(): Promise<void> {
    await saveRubricOverrides(this.app, this.settings, this.rubricOverrides);
  }

  async persistMockReports(): Promise<void> {
    await saveMockReports(this.app, this.settings, this.mockReportStore);
  }

  async persistLearnProgress(): Promise<void> {
    await saveLearnProgressStore(this.app, this.settings, this.learnProgressStore);
  }

  async persistCachedLearnLab(spec: LearnLabSpec): Promise<void> {
    this.cachedLearnLabs[spec.questionId] = spec;
    await saveCachedLearnLab(this.app, this.settings, spec);
  }

  getVaultBasePath(): string {
    const adapter = this.app.vault.adapter;
    if (adapter instanceof FileSystemAdapter) {
      return adapter.getBasePath();
    }
    return "";
  }

  getPluginAbsDir(): string {
    const base = this.getVaultBasePath();
    const configDir = this.app.vault.configDir || ".obsidian";
    return path.join(base, configDir, "plugins", this.manifest.id);
  }

  async activateWorkspaceView(): Promise<void> {
    await this.ensureLoaded();
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_WORKSPACE)[0];
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: VIEW_TYPE_WORKSPACE,
        active: true
      });
    }
    workspace.revealLeaf(leaf);
  }

  async activateSidebarView(): Promise<void> {
    await this.ensureLoaded();
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_SIDEBAR)[0];
    if (!leaf) {
      const rightLeaf = workspace.getRightLeaf(false);
      if (rightLeaf) {
        leaf = rightLeaf;
        await leaf.setViewState({
          type: VIEW_TYPE_SIDEBAR,
          active: true
        });
      }
    }
    if (leaf) workspace.revealLeaf(leaf);
  }

  async loadSettings(): Promise<void> {
    const raw = (await this.loadData()) as Partial<CareerDrillSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, raw ?? {});
    if (!Array.isArray(this.settings.projectReviewFolders)) {
      this.settings.projectReviewFolders = [
        ...DEFAULT_SETTINGS.projectReviewFolders
      ];
    }
    this.settings.interviewerPersona = normalizePersona(
      this.settings.interviewerPersona
    );
    this.settings.defaultTargetDurationSec = normalizeTargetDuration(
      this.settings.defaultTargetDurationSec
    );
    this.settings.defaultLanguageMode = normalizeLanguageMode(
      this.settings.defaultLanguageMode
    );
    this.settings.uiThemePreset = normalizeUiThemePreset(
      this.settings.uiThemePreset
    );
    this.settings.uiSurfaceEdition = normalizeUiSurfaceEdition(
      this.settings.uiSurfaceEdition
    );
    this.settings.uiColorPalette = normalizeUiColorPalette(
      this.settings.uiColorPalette
    );
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
