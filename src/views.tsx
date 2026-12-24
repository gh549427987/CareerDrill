import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { ItemView, WorkspaceLeaf } from "obsidian";
import type CareerDrillPlugin from "./main";
import { SidebarApp } from "./ui/SidebarApp";
import { WorkspaceApp } from "./ui/WorkspaceApp";

export const VIEW_TYPE_WORKSPACE = "career-drill-workspace";
export const VIEW_TYPE_SIDEBAR = "career-drill-sidebar";

export class CareerDrillWorkspaceView extends ItemView {
  plugin: CareerDrillPlugin;
  private root: Root | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: CareerDrillPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_WORKSPACE;
  }

  getDisplayText(): string {
    return "面试精练台";
  }

  getIcon(): string {
    return "target";
  }

  async onOpen(): Promise<void> {
    await this.plugin.ensureLoaded();
    const mount = this.contentEl;
    mount.empty();
    mount.addClass("cd-view-host");
    this.root = createRoot(mount);
    this.root.render(<WorkspaceApp ctrl={this.plugin.controller} />);
  }

  async onClose(): Promise<void> {
    this.root?.unmount();
    this.root = null;
  }
}

export class CareerDrillSidebarView extends ItemView {
  plugin: CareerDrillPlugin;
  private root: Root | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: CareerDrillPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_SIDEBAR;
  }

  getDisplayText(): string {
    return "精练快栏";
  }

  getIcon(): string {
    return "target";
  }

  async onOpen(): Promise<void> {
    await this.plugin.ensureLoaded();
    const mount = this.contentEl;
    mount.empty();
    mount.addClass("cd-view-host");
    this.root = createRoot(mount);
    this.root.render(<SidebarApp ctrl={this.plugin.controller} />);
  }

  async onClose(): Promise<void> {
    this.root?.unmount();
    this.root = null;
  }
}
