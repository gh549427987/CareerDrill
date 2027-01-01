# Gate 2 Adversarial QA Audit — Wave 3 / Stage 11 (`012-workspace-modular-refactor-and-focus-trap`, `v4.2.5`)

- **Branch**: `feat/v4-studio` (`main` locked at `94f43d5` / `v3.0.0`)
- **Version parity**: `package.json` = `4.2.5`, `manifest.json` = `4.2.5`
- **Auditor**: `adversarial-qa` (Gate 2 6-Dimension Audit)
- **Date**: `2027-01-01`

---

## Summary Table

| Dimension | Status | Evidence |
| --- | --- | --- |
| 1. Build & Test Gate | **PASS** | `typecheck=0`, `build=0`, `build:preview=0`, `npm test` **310/310** (+ **6/6** new adversarial unit tests), `test:e2e=0`; zero weakened domain assertions |
| 2. Modular Refactor & Adversarial DDT | **PASS** | `WorkspaceApp.tsx` = **888 lines** (`< 1,000`); zero circular imports; zero `any`; `requestWorkspaceTab` fuzzing (20 dirty values including `__proto__`/`constructor`) safe; `jdText` / `jdActivePresetId` survive `bank → studio → history → bank` |
| 3. Playwright Focus Trap & 60-Cell Matrix | **FAIL (1 MAJOR)** | `ShortcutCheatDialog` & `AnswerDiffPanel` Tab/Shift+Tab trapping, IME `isComposing` `Esc`, layered `AiCoachOrb` `Esc`, opener focus restore, and cross-view Scenario A & B all PASS; 60/60 matrix cells (`5 tabs × 3 themes × Light/Dark × 2 viewports`) have `0 console.error`, `0 pageerror`, `0` overflow, `0` orb/dock overlap. **Defect `QA11-01` (MAJOR)**: pressing `Escape` while a `CustomSelect` dropdown is open inside `AnswerDiffPanel` closes the entire modal instead of only the dropdown. |
| 4. `jhua-ui-ux` Compliance Scan | **PASS (with 1 MINOR)** | Across all 11 audited files: `0` naked `<select>`, `0` `alert/confirm/prompt`, `0` code `dangerouslySetInnerHTML` (1 comment hit at `AnswerDiffPanel.tsx:363`), `0` `.innerHTML`, `0` hardcoded `#fff/#000`, `0` unlabeled icon buttons. Minor: `tabular-nums` missing on numeric table cells in `QuestionBankTab`/`HistoryReviewTab`. |
| 5. Real `agy.exe` Smoke Check | **N/A (not requested)** | Stage 11 is refactor/focus-trap/tab-sync (`specs/012` §5.3 specifies offline fixtures); `src/engine.ts` rule #5 prompt tightening verified by unit test (`≤ 18 词、总长 ≤ 100 词`). |
| 6. Obsidian Vault Read-Only Integrity | **PASS** | Byte length & `LastWriteTimeUtc` identical to baseline before and after all tests (`0` drift). |

---

## 1. Build & Test Gate

All baseline Gate 1 commands exited `0`:

- `npm run typecheck`: `EXIT=0`
- `npm run build`: `EXIT=0`
- `npm run build:preview`: `EXIT=0` (`preview\dist\bundle.js`, `1260755 bytes`, 0 unresolved requires)
- `npm test`: `EXIT=0` (`tests 310`, `pass 310`, `fail 0`, `skipped 0`, `duration_ms 1153.0112`)
- `npm run test:e2e`: `EXIT=0` (`ALL Stage 0–10 checks PASSED` + Stage 11 Focus Trap & Cross-view Tab Sync passed, `0 console.error`, `0 pageerror`, `0 external requests`)

**Weakened-assertion check (`git diff tests/`)**:
- `tests/stage10.test.mjs` and `tests/stage10-adversarial.test.mjs` only updated file pointers from `src/ui/WorkspaceApp.tsx` to `src/ui/StudioTab.tsx` (matching the modular extraction) and relaxed exact `"4.2.0"` version checks to `>= 4.2.0` with `package.json === manifest.json` parity. **Zero weakened domain assertions.**

**Line counts (verified via PowerShell `Get-Content`)**:
- `src/ui/WorkspaceApp.tsx`: **888 lines** (`< 1,000` PASS)
- `src/ui/StudioTab.tsx`: 761 lines
- `src/ui/StudioFloatingControls.tsx`: 146 lines
- `src/ui/HistoryReviewTab.tsx`: 331 lines
- `src/ui/QuestionBankTab.tsx`: 258 lines
- `src/ui/AnalyticsTab.tsx`: 298 lines
- `src/ui/FactInboxTab.tsx`: 238 lines
- `src/ui/useDialogFocusTrap.ts`: 209 lines
- `src/ui/AnswerDiffPanel.tsx`: 509 lines
- `src/ui/ShortcutCheatDialog.tsx`: 96 lines
- `src/ui/SidebarApp.tsx`: 475 lines
- `src/engine.ts`: 747 lines

---

## 2. Adversarial DDT Tests Added

- Added [tests/stage11-adversarial.test.mjs](file:///d:/deepseek-workspace/CareerDrill/tests/stage11-adversarial.test.mjs) — **6/6 PASS**:
  - `S11-ADV-01`: Line count `< 1,000` + zero `dangerouslySetInnerHTML`, `.innerHTML`, `<select>`, native dialogs, explicit `any`, `#fff/#000` across all 11 files.
  - `S11-ADV-02`: Prototype-pollution & dirty-value fuzzing (`__proto__`, `constructor`, `toString`, XSS, emoji, objects, arrays) on `isWorkspaceTab`, `requestWorkspaceTab`, `consumeRequestedWorkspaceTab`, and direct field corruption.
  - `S11-ADV-03`: Zero circular imports from extracted tab modules back to `WorkspaceApp`.
  - `S11-ADV-04`: Executes real compiled `useDialogFocusTrap` against a synthetic DOM verifying: empty container `Tab`/`Shift+Tab` prevention, `IME isComposing` `Esc` ignored, disconnected opener (`isConnected: false`) falls back to `restoreFocusRef`, skips hidden/disabled/`aria-hidden` focusables, wraps first↔last, pulls escaped external focus back inside, and restores focus on unmount-while-open.
  - `S11-ADV-05`: `package.json` & `manifest.json` exact `4.2.5` parity and hook dep check.
  - `S11-ADV-06`: `src/engine.ts` rule #5 keeps `≤ 18 词` & `≤ 100 词` bounds without breaking `ideal_answer_zh` / `extracted_facts`.
- Added [tests/e2e/stage11-adversarial.e2e.mjs](file:///d:/deepseek-workspace/CareerDrill/tests/e2e/stage11-adversarial.e2e.mjs) — ran live headless Chrome against ephemeral `127.0.0.1:0` preview server:
  - `ShortcutCheatDialog`: `IME isComposing` `Esc` leaves dialog open; real `Esc` closes & restores focus to opener.
  - `HistoryReviewTab → AnswerDiffPanel`: `IME isComposing` `Esc` leaves dialog open; `Tab` ×12 & `Shift+Tab` ×12 stay trapped; real `Esc` closes & restores focus to exact `对比演进` button in `HistoryReviewTab`.
  - `CustomSelect` open inside `AnswerDiffPanel`: `Tab` stays inside dialog; **`Escape` reproduces `QA11-01`**.
  - Invalid `requestWorkspaceTab` (`"__proto__"`, `"INVALID_TAB"`, `""`) leaves active tab unchanged.
  - `jdText` / `jdActivePresetId` round-trip persistence (`bank → studio → history → bank`): **PASS**.
  - 60-cell layout/a11y matrix (`5 tabs × 3 themes × Light/Dark × 1440×900 & 1024×768`): `0` overflow, `0` naked `<select>`, `0` unlabeled icon buttons, `0` orb/dock overlap, `0 console.error`, `0 pageerror`, `0` native dialogs.

---

## 3. Defects & Findings

### `QA11-01` — **`MAJOR`** (Blocks Gate 2)
- **Location**: [src/ui/useDialogFocusTrap.ts](file:///d:/deepseek-workspace/CareerDrill/src/ui/useDialogFocusTrap.ts#L147-L155) (`window.addEventListener("keydown", onKeyDown, true)` at line 178) interacting with [src/ui/primitives.tsx](file:///d:/deepseek-workspace/CareerDrill/src/ui/primitives.tsx#L148-L152) (`CustomSelect` bubble-phase `document.addEventListener("keydown", onKey)`).
- **Reproduction Steps**:
  1. Seed progress (`seedStreakProgressFixture`) and open `作答记录` → click `对比演进` (opens `AnswerDiffPanel`).
  2. Click the `基线作答` (or `对比作答`) `CustomSelect` trigger inside `AnswerDiffPanel` so `.cd-select-popover` (`[role="listbox"]`) is visible.
  3. Press `Escape`.
- **Actual**: Capture-phase `useDialogFocusTrap` intercepts `Escape` before `CustomSelect`'s bubble-phase listener runs, calls `e.preventDefault(); e.stopPropagation(); onCloseRef.current();`, and **closes the entire `AnswerDiffPanel` modal** instead of just closing the open dropdown listbox.
- **Expected**: Pressing `Escape` while a nested `CustomSelect` listbox is open must close **only** the dropdown listbox and keep `AnswerDiffPanel` open; pressing `Escape` a second time closes `AnswerDiffPanel` and returns focus to its opener button. (Matches Spec 012 §5.2 item 6: "按 Escape 仅关闭最顶层弹窗，不误关下层".)
- **Root-Cause Hypothesis**: Listener phase mismatch — modal trap runs on `window` **capture** phase while `CustomSelect` listens on `document` **bubble** phase.
- **Recommended Fix**: Either (a) move `CustomSelect`'s `Escape` listener to `window` capture phase (`{ capture: true }`) calling `e.preventDefault(); e.stopPropagation(); setOpen(false);` and returning focus to its trigger button, **or** (b) have `CustomSelect` register/mark open state and skip dialog close in `useDialogFocusTrap` when an inner `[role="listbox"]` / `.cd-select-popover` is open. Option (a) fixes layered `Escape` for all future dialogs automatically (watch listener registration order: `CustomSelect` mounts inside the dialog *after* the dialog opens, wait — capture runs `window` in registration order, so if `useDialogFocusTrap` registered on `window` first, `CustomSelect` listening on `window` capture would run *after*! Therefore **Option (b)** or checking `container.querySelector('.cd-select-popover')` / checking `e.target` in `useDialogFocusTrap` is much safer, or handling `Escape` at `container` bubble phase instead of `window` capture!).

### `QA11-02` — **`MINOR`**
- **Location**: [src/ui/useDialogFocusTrap.ts](file:///d:/deepseek-workspace/CareerDrill/src/ui/useDialogFocusTrap.ts#L185)
- **Observation**: `restoreFocusRef` is in the main open/close effect dependency array. Currently both callers (`AnswerDiffPanel`, `ShortcutCheatDialog`) pass stable `useRef` objects (or `undefined`), so no live bug occurs. If a future caller passes an unstable ref object while `open === true`, the effect cleanup + re-run would overwrite `prevFocusedRef.current` with an element inside the dialog. Consider ref-stabilizing `restoreFocusRef` just like `onCloseRef`.

### `QA11-03` — **`MINOR`**
- **Location**: [src/ui/QuestionBankTab.tsx](file:///d:/deepseek-workspace/CareerDrill/src/ui/QuestionBankTab.tsx#L218-L224) & [src/ui/HistoryReviewTab.tsx](file:///d:/deepseek-workspace/CareerDrill/src/ui/HistoryReviewTab.tsx)
- **Observation**: Static scan showed `0` `cd-tabular` hits in `QuestionBankTab.tsx`, `HistoryReviewTab.tsx`, `FactInboxTab.tsx`, and `StudioFloatingControls.tsx` (vs 4 in `AnalyticsTab.tsx` and 4 in `SidebarApp.tsx`). Adding `cd-tabular` alongside `cd-mono` on numeric table columns (`次数`, `最近分`, `下次复习`) and score chips will tighten alignment under `jhua-ui-ux`. (Pre-existing clickable `<tr>` in `QuestionBankTab.tsx` also lacks `onKeyDown` `Enter`/`Space` handling — noted for future polish.)

---

## 4. `jhua-ui-ux` Compliance Scan

| File | `<select>` | `alert/confirm/prompt` | `dangerouslySetInnerHTML` (code) | `.innerHTML` | `any` | `#fff/#000` | Unlabeled icon btn | `cd-tabular` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `src/ui/WorkspaceApp.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| `src/ui/StudioTab.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/ui/StudioFloatingControls.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `src/ui/HistoryReviewTab.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `src/ui/QuestionBankTab.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `src/ui/AnalyticsTab.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 |
| `src/ui/FactInboxTab.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `src/ui/useDialogFocusTrap.ts` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| `src/ui/AnswerDiffPanel.tsx` | 0 | 0 | 0* | 0 | 0 | 0 | 0 | — |
| `src/ui/ShortcutCheatDialog.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| `src/ui/SidebarApp.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 |

*\*Line 363 of `AnswerDiffPanel.tsx` is a comment: `{/* Safe React Text Diff (ZERO dangerouslySetInnerHTML) */}`.*

---

## 5. Obsidian Vault Read-Only Integrity Check

Checked before and after all unit & Playwright E2E runs:

| File | Expected Length | Actual Length | Expected `LastWriteTimeUtc` | Actual `LastWriteTimeUtc` | Drift |
| --- | :---: | :---: | :---: | :---: | :---: |
| `progress.json` | `97166` | `97166` | `2026-12-23T10:01:33.5309197Z` | `2026-12-23T10:01:33.5309197Z` | **0** |
| `00-高频面试刷题总表.md` | `32687` | `32687` | `2026-12-21T15:14:44.0540641Z` | `2026-12-21T15:14:44.0540641Z` | **0** |

---

## Final Gate 2 Verdict

- **BLOCKER**: 0
- **MAJOR**: 1 (`QA11-01` — `Escape` while `CustomSelect` dropdown is open inside `AnswerDiffPanel` closes the entire modal instead of only closing the dropdown)
- **MINOR**: 2 (`QA11-02`, `QA11-03`)

**Fix required before merge/deploy**: Resolve `QA11-01`, verify with `node tests/e2e/stage11-adversarial.e2e.mjs` (confirming `FINDINGS: []`), then re-run Gate 2 spot-check.

VERDICT: FAIL

---

## Fix Round 1 Re-Audit

- **Date**: `2027-01-01`
- **Verified Fixes**:
  - **`QA11-01` (MAJOR → RESOLVED)**:
    - `src/ui/useDialogFocusTrap.ts:157-162` yields `Escape` whenever an open `.cd-select-popover, [role="listbox"]` exists inside `container`.
    - `src/ui/primitives.tsx:152-158` guards `!ev.isComposing`, calls `ev.preventDefault(); ev.stopPropagation();`, closes the dropdown, and returns focus via `triggerRef.current?.focus()`.
  - **`QA11-02` (MINOR → RESOLVED)**: `src/ui/useDialogFocusTrap.ts:84,93-95,106,214` ref-stabilizes `restoreFocusRef` via `restoreFocusRefHolder`.
  - **`QA11-03` (MINOR → RESOLVED)**: Added `cd-tabular` alongside `cd-mono` in `src/ui/QuestionBankTab.tsx` (lines 202, 240, 241, 244) and `src/ui/HistoryReviewTab.tsx` (lines 238, 241, 251, 255).

- **Re-Verification Gate Results**:
  - `npm run typecheck`: `EXIT=0`
  - `npm run build`: `EXIT=0`
  - `npm run build:preview`: `EXIT=0` (`1261138 bytes`, 0 unresolved requires)
  - `npm test`: `EXIT=0` (**316/316 PASS**, `0` fail, `0` skipped — includes `stage11.test.mjs` & `stage11-adversarial.test.mjs`)
  - `node tests/e2e/stage11-adversarial.e2e.mjs`: `EXIT=0` (`[adv-e2e] CustomSelect Escape layered cleanly`, 60/60 matrix cells audited, **`FINDINGS: []`**)
  - `npm run test:e2e`: `EXIT=0` (`ALL Stage 0–10 checks PASSED` + Stage 11 Focus Trap & Cross-view Tab Sync, `0 console.error`, `0 pageerror`, `0 external requests`)
  - Vault Read-Only Integrity:
    - `progress.json`: `Length=97166`, `LastWriteTimeUtc=2026-12-23T10:01:33.5309197Z` (**0 drift**)
    - `00-高频面试刷题总表.md`: `Length=32687`, `LastWriteTimeUtc=2026-12-21T15:14:44.0540641Z` (**0 drift**)

- **Final Counts**: `0 BLOCKER`, `0 MAJOR`, `0 OPEN MINOR`

VERDICT: PASS
