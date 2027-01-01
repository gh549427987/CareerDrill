import assert from "node:assert/strict";
import { describe, it } from "node:test";
import esbuild from "esbuild";

async function loadShortcuts() {
  const result = await esbuild.build({
    entryPoints: ["src/shortcuts.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false
  });
  const encoded = Buffer.from(result.outputFiles[0].text, "utf8").toString(
    "base64"
  );
  return import(`data:text/javascript;base64,${encoded}`);
}

const { isCtrlOrMetaEnter, resolveShortcutAction } = await loadShortcuts();

describe("isCtrlOrMetaEnter & Ctrl+Enter hardening", () => {
  it("matches Ctrl+Enter, Cmd+Enter, NumpadEnter, LF newline, and keyCode 13", () => {
    assert.equal(isCtrlOrMetaEnter({ key: "Enter", ctrlKey: true }), true);
    assert.equal(isCtrlOrMetaEnter({ key: "Enter", metaKey: true }), true);
    assert.equal(
      isCtrlOrMetaEnter({ key: "", code: "NumpadEnter", ctrlKey: true }),
      true
    );
    assert.equal(
      isCtrlOrMetaEnter({ key: "", code: "Enter", metaKey: true }),
      true
    );
    assert.equal(isCtrlOrMetaEnter({ key: "\n", ctrlKey: true }), true);
    assert.equal(
      isCtrlOrMetaEnter({ key: "Process", keyCode: 13, ctrlKey: true }),
      true
    );
  });

  it("blocks IME composition, AltGr/Alt combinations, and bare Enter", () => {
    assert.equal(
      isCtrlOrMetaEnter({ key: "Enter", ctrlKey: true, isComposing: true }),
      false
    );
    assert.equal(
      isCtrlOrMetaEnter({
        key: "Enter",
        ctrlKey: true,
        altKey: true
      }),
      false
    );
    assert.equal(isCtrlOrMetaEnter({ key: "Enter" }), false);
    assert.equal(
      isCtrlOrMetaEnter({ key: "Enter", shiftKey: true }),
      false
    );
  });

  it("resolveShortcutAction routes all hardened variants to submit-active", () => {
    assert.deepEqual(
      resolveShortcutAction({ key: "", code: "NumpadEnter", ctrlKey: true }),
      { type: "submit-active" }
    );
    assert.deepEqual(
      resolveShortcutAction({ key: "\n", ctrlKey: true }),
      { type: "submit-active" }
    );
    assert.deepEqual(
      resolveShortcutAction({ key: "Process", keyCode: 13, metaKey: true }),
      { type: "submit-active" }
    );
    assert.equal(
      resolveShortcutAction({
        key: "Enter",
        ctrlKey: true,
        isComposing: true
      }),
      null
    );
    assert.equal(
      resolveShortcutAction({ key: "Enter", ctrlKey: true, altKey: true }),
      null
    );
  });
});
