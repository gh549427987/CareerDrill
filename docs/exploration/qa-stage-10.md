# Gate 2 Adversarial QA Audit — Wave 2 / Stage 10 (`011-case-matrix-and-code-tear-mode`, `v4.2.0`)

- **Auditor**: `adversarial-qa` (Red-Team Gate 2)
- **Date**: `2026-12-31`
- **Branch**: `feat/v4-studio`
- **Version Parity**: `package.json` = `4.2.0`, `manifest.json` = `4.2.0` (`versions.json` not present in repo root)
- **Files Inspected**: `src/caseAndCodeScaffold.ts`, `src/ui/CaseCodeAssistBar.tsx`, `src/ui/WorkspaceApp.tsx`, `src/ui/SmoothCollapse.tsx`, `styles.css`, `package.json`, `manifest.json`, `tests/stage10.test.mjs`, `tests/e2e/preview.e2e.mjs`, `specs/011-case-matrix-and-code-tear-mode/spec.md`
- **Adversarial Suite Written**: `tests/stage10-adversarial.test.mjs` (`12 / 13` pass; `S10-ADV-13` intentionally fails as regression guard for `QA10-01` & `QA10-02`)

---

## 1. Six-Dimension Audit Summary

| # | Dimension | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Build & Test Gate | PASS | `typecheck` exit 0, `build` exit 0, `build:preview` exit 0 (`1255208` bytes, 0 unresolved requires), `npm test` **`273 / 273` pass (0 fail, 0 skipped)**, `npm run test:e2e` exit 0 (Stage 0–10 all green). Prior `tests/stage9*.test.mjs` only updated strict version equality `=== "4.1.0"` → `>= 4.1.0` synced with `manifest.json` (no domain assertions weakened). |
| 2 | Adversarial DDT Unit/Contract Tests | FAIL (`QA10-01`, `QA10-02`) | `tests/stage10-adversarial.test.mjs`: all pure-function checks in `S10-ADV-01..12` PASS (ID precedence `Q-028` Text-to-SQL → `case-design`, `Q-031..Q-045` → `code-tear`, `mysql` vs `my`/`nosql`/`pythonic`/`mypy`/`mysqlite`, empty 8D skeleton `0 / 8` across LF/CRLF/whitespace/ASCII colon, `200`/`Q-016`/`502`/`14010`/`24031` numeric boundary guards, manual tri-state & corrupt override, duplicate guard & exact Unicode/emoji/CRLF undo, `applyTwoSpaceTabIndent` bounds/CRLF/LF, 20KB ReDoS stress `< 3ms` total, XSS inert). `S10-ADV-13` FAILS on `WorkspaceApp.tsx` missing modifier guard & stale selection ref guard. |
| 3 | Playwright Headless Chrome Verification | PASS w/ 3 Live Defect Repros | Built-in `preview.e2e.mjs` passed all Stage 0–10 assertions (`0 console.error`, `0 pageerror`, `0 external requests`, `0` overflow across 3 themes × Light/Dark × `1440×900` & `1024×768`). Additional adversarial Playwright probe confirmed **`Esc` exits indent mode WITHOUT closing open AI Coach Orb** and **subsequent `Tab` leaves textarea (WCAG 2.1.2 PASS)**, `orbDockOverlap: false`, **AND reproduced `QA10-01`, `QA10-02`, and `QA10-03` live**. |
| 4 | `jhua-ui-ux` Compliance Scan | PASS | Static + DOM scan: `0` naked `<select>`, `0` `alert(`/`confirm(`/`prompt(`, `0` `dangerouslySetInnerHTML`/`innerHTML`, `0` unlabeled icon-only buttons in `CaseCodeAssistBar`, `tabular-nums` verified via `getComputedStyle` on `[data-testid="assist-readout"]`, semantic text + icons + `aria-pressed` + `role="status"` + `aria-expanded` on non-empty confirm trigger, zero hardcoded `#fff`/`#000` in `.cd-assist-*` CSS. `.cd-smooth-collapse[data-open="false"] > .cd-smooth-collapse-inner` has `visibility: hidden;` preventing hidden focus traps. |
| 5 | Real `agy.exe` Smoke Check | N/A | Stage 10 adds pure client-side Case 8D / Code-Tear scaffolding only (no grading engine changes); skipped per milestone scope. |
| 6 | Obsidian Vault Read-Only Integrity Check | PASS | `progress.json`: `97166` bytes, `2026-12-23T10:01:33.5309197Z` (exact match). `00-高频面试刷题总表.md`: `32687` bytes, `2026-12-21T15:14:44.0540641Z` (exact match). |

---

## 2. Defect Registry

### `QA10-01` — `MAJOR`: Stale `pendingSelectionRef` teleports caret backwards after no-op `Shift+Tab`
- **File / Line**: `src/ui/WorkspaceApp.tsx:449-459` and `src/ui/WorkspaceApp.tsx:1355-1359`
- **Reproduction (verified live in headless Chrome)**:
  1. Open `Q-012` (`code-tear`), set draft to `"abc"`.
  2. Enable `Tab 2空格缩进`.
  3. Click inside textarea, place caret at index `1` (`a|bc`).
  4. Press `Shift+Tab` (no-op because line has no leading spaces; `applyTwoSpaceTabIndent` returns unchanged `{ value: "abc", selectionStart: 1, selectionEnd: 1 }`).
  5. Move caret to end (`index 3`, `abc|`) and type `"X"`.
  - **Expected**: `{ value: "abcX", selectionStart: 4, selectionEnd: 4 }`.
  - **Actual**: `{ value: "abcX", selectionStart: 1, selectionEnd: 1 }` — cursor jumps back to index `1`!
- **Root-Cause Hypothesis**: Line 1355 sets `pendingSelectionRef.current = { start: 1, end: 1 }` unconditionally, then calls `ctrl.setSlotDraft(q.id, "abc")`. Because `slot.draft` did not change, `useLayoutEffect(..., [slot?.draft])` does not fire to consume and clear the ref. The ref lingers until the next keystroke changes `slot.draft`, yanking the user's cursor back to the stale `Shift+Tab` position during live coding.
- **Recommended Fix**: Only set `pendingSelectionRef.current` when `next.value !== el.value`; when `next.value === el.value`, clear `pendingSelectionRef.current = null` (and call `el.setSelectionRange(next.selectionStart, next.selectionEnd)` directly if needed). Also clear `pendingSelectionRef.current = null` on `Escape` and textarea `onBlur`.

### `QA10-02` — `MAJOR`: `Tab` indent handler lacks modifier guard, hijacking `Ctrl+Tab` / `Alt+Tab` / `Meta+Tab` and mutating draft
- **File / Line**: `src/ui/WorkspaceApp.tsx:1346-1360`
- **Reproduction (verified live in headless Chrome)**:
  1. Open `Q-012`, set draft to `"xyz"`, enable `Tab 2空格缩进`.
  2. Focus textarea with caret at `0`, press `Control+Tab`.
  - **Expected**: Shortcut is not intercepted; draft stays `"xyz"`.
  - **Actual**: `e.preventDefault()` swallows `Control+Tab` AND mutates draft to `"  xyz"`.
- **Root-Cause Hypothesis**: Line 1346 checks `if (tabIndentEnabled && e.key === "Tab")` without excluding `!e.ctrlKey && !e.metaKey && !e.altKey`.
- **Recommended Fix**: Change condition to `if (tabIndentEnabled && e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey)`.

### `QA10-03` — `MINOR`: Inline non-destructive matrix confirm strip remains open after draft is cleared
- **File / Line**: `src/ui/CaseCodeAssistBar.tsx:117-122`, `183-194`
- **Reproduction (verified live in headless Chrome)**:
  1. Open `Q-024`, type `"hello"`.
  2. Click `插入 8 维矩阵` (inline confirm strip opens with `"输入框已有内容，选择无损插入位置（绝不覆盖原文）："`).
  3. Clear the draft to `""`.
  - **Actual**: `SmoothCollapse` stays `data-open="true"` even though the textarea is empty.
- **Recommended Fix**: Close `confirmOpen` via `useEffect` whenever `draft.trim() === "" && confirmOpen`.

### `QA10-04` — `MINOR`: Unanchored `QUESTION_ID_REGEX` matches non-`Q-` prefixes
- **File / Line**: `src/caseAndCodeScaffold.ts:89`
- **Details**: `const QUESTION_ID_REGEX = /q-(\d+)/i;` matches substrings such as `"FAQ-020"` → `"case-design"` or `"REQ-035"` → `"code-tear"`. Safe for the real 100Q bank, minor defensive gap for arbitrary IDs.
- **Recommended Fix**: Anchor as `/^q-(\d+)(?:$|[^a-z0-9])/i` after `.trim()`.

### `QA10-05` — `MINOR`: Boundary `"0"` regex misses `"0元"` / `"=0"` / `"为0"`
- **File / Line**: `src/caseAndCodeScaffold.ts:292`
- **Details**: Numeric false-positive guards properly reject `200`, `Q-016`, `502`, `1080p`, `0.0`, `01`, `10`, `0x00`, `14010`, `24031`, while matching `"0 秒"` / `"(0)"` / `"0%"`. Natural Chinese forms like `"余额为0"` or `"金额0元"` or `"count=0"` do not auto-highlight `boundary`.

### `QA10-06` — `MINOR` (Info): Override chip toggle cycles `manual-off` ↔ `manual-on` without click-back to `auto`
- **File / Line**: `src/caseAndCodeScaffold.ts:456-460`, `src/ui/CaseCodeAssistBar.tsx:153-163`
- **Details**: Data model supports `auto` / `manual-on` / `manual-off` / `none`, and UI click toggles between `manual-off` and `manual-on` (consistent with Spec 011 FR-002). Switching questions resets overrides.

### `QA10-07` — `MINOR` (Info): `applyTwoSpaceTabIndent` CRLF mid-pair edge case & `versions.json` absent
- **Details**: Standard CRLF multiline indent/unindent preserves `\r\n` cleanly; only a synthetic unit-test caret placed strictly between `\r` and `\n` would split the pair (browsers normalize textarea values to LF). `package.json` and `manifest.json` are both strictly `4.2.0`; `versions.json` is not present.

---

## 3. Verification Highlights (What Passed Cleanly)
- **WCAG 2.1.2 `Esc` Escape & Orb Preservation**: Live Playwright test opened the AI Coach Orb, enabled `Tab 2空格缩进`, indented via `Tab`, pressed `Escape` inside textarea → indent mode exited immediately, **Coach Orb remained open**, and next `Tab` moved focus out of the textarea.
- **Anti-Cheat 8D Skeleton**: Empty 8D skeleton stays honestly at `0 / 8 维已覆盖` across LF, CRLF, whitespace, and ASCII/full-width colons.
- **ID Precedence**: All `Q-016`–`Q-030` (including `Q-028` Text-to-SQL) stay `"case-design"`, and all `Q-031`–`Q-045` stay `"code-tear"`.
- **ReDoS Safety**: Five 20KB adversarial inputs all completed in `2.15ms` combined (`< 20ms` ceiling).
- **Zero Drift on Obsidian Vault**: Both baseline files byte-length and `LastWriteTimeUtc` matched verbatim.

---

## 4. Re-Gate Exit Criteria
Fix `QA10-01` and `QA10-02` in `src/ui/WorkspaceApp.tsx` (recommended: also `QA10-03` in `src/ui/CaseCodeAssistBar.tsx`), rebuild (`npm run build` + `npm run build:preview`), and re-run:
1. `node --test tests/stage10-adversarial.test.mjs` (`13 / 13` pass)
2. Full Gate 1 (`typecheck`, `build`, `build:preview`, `npm test`, `npm run test:e2e`)
3. Playwright check confirming no-op `Shift+Tab` caret stays at end and `Ctrl+Tab` does not mutate draft.

**VERDICT: FAIL** (`0 BLOCKER`, `2 MAJOR`: `QA10-01`, `QA10-02`; `5 MINOR`: `QA10-03`–`QA10-07`)


---

## Fix Round 1 Re-Audit (`QA10-01`–`QA10-05`)

- **Re-Audit Date**: `2027-01-01`
- **Status**: All 2 `MAJOR` and 3 targeted `MINOR` defects (`QA10-01`–`QA10-05`) verified fixed cleanly with zero regressions.

| Check | Result | Evidence |
| --- | --- | --- |
| `QA10-01` live Playwright repro (no-op `Shift+Tab` → move caret to 3 → type `"X"`) | FIXED | Expected `{ value: "abcX", start: 4, end: 4 }`; Actual `{ value: "abcX", start: 4, end: 4 }` (`bugReproduced: false`). `pendingSelectionRef.current` cleared on unchanged value, `Escape`, and `onBlur`. |
| `QA10-02` live Playwright repro (`Ctrl+Tab` with indent ON) | FIXED | Draft remained `"xyz"` (`bugReproduced: false`); handler now guards `!e.ctrlKey && !e.metaKey && !e.altKey`. |
| `QA10-03` live Playwright repro (clear draft while confirm strip open) | FIXED | `confirmOpenWhileEmpty: false` (`bugReproduced: false`). |
| `QA10-04` (`QUESTION_ID_REGEX` prefix anchoring) | FIXED | `FAQ-020` → `"general"`, `REQ-035` → `"general"`, `Q-028` Text-to-SQL → `"case-design"`. |
| `QA10-05` (boundary `"0"` natural forms) | FIXED | `"余额为0"` / `"金额0元"` / `"count=0"` → `true`; `"HTTP 200 OK Q-016 502"` → `false`. |
| `npm run typecheck` / `build` / `build:preview` | PASS | Exit 0 across all three (`preview/dist/bundle.js` `1255413` bytes, 0 unresolved requires). |
| `npm test` | PASS | **`286 / 286` pass** (0 fail, 0 skipped), including untouched `tests/stage10-adversarial.test.mjs` **`13 / 13` pass**. |
| `npm run test:e2e` | PASS | Exit 0 — ALL Stage 0–10 checks passed (`0 console.error`, `0 pageerror`, `0 external requests`). |
| Extra live Playwright DOM & WCAG 2.1.2 probe | PASS | `Esc` preserves open AI Coach Orb; subsequent `Tab` exits textarea; `0` naked `<select>`, `0` unlabeled icon buttons, `tabular-nums`, `orbDockOverlap: false`, `0` overflow. |
| Obsidian Vault Read-Only Integrity | PASS | `progress.json` = `97166` bytes (`2026-12-23T10:01:33.5309197Z`); `00-高频面试刷题总表.md` = `32687` bytes (`2026-12-21T15:14:44.0540641Z`). |

**VERDICT: PASS** (`0 BLOCKER`, `0 MAJOR`, `2` informational `MINOR` notes retained: `QA10-06`, `QA10-07`).
