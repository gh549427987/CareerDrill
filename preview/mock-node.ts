/* Browser-safe Node builtin shim for CareerDrill preview sandbox.
 * Strictly forbids silently falling back when agy-cli spawn() is requested.
 */

export const PREVIEW_SPAWN_ERROR_MESSAGE =
  "预览沙盒禁调本地 agy.exe，请保持预览 Mock 评分模式（严禁静默降级）。";

export function spawn(): never {
  throw new Error(PREVIEW_SPAWN_ERROR_MESSAGE);
}

export function existsSync(): boolean {
  return false;
}

export function homedir(): string {
  return "/preview-home";
}

export function normalize(p: string): string {
  const input = String(p ?? "").replace(/\\/g, "/");
  const isAbs = input.startsWith("/");
  const parts = input.split("/");
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (stack.length > 0 && stack[stack.length - 1] !== "..") {
        stack.pop();
      } else if (!isAbs) {
        stack.push("..");
      }
    } else {
      stack.push(part);
    }
  }
  const joined = stack.join("/");
  return isAbs ? `/${joined}` : joined || ".";
}

export function join(...segments: string[]): string {
  return normalize(segments.filter(Boolean).join("/"));
}

export function resolve(...segments: string[]): string {
  return normalize(`/${segments.filter(Boolean).join("/")}`);
}

export function dirname(p: string): string {
  const norm = normalize(p);
  const idx = norm.lastIndexOf("/");
  if (idx === -1) return ".";
  if (idx === 0) return "/";
  return norm.slice(0, idx);
}

export function basename(p: string): string {
  const norm = normalize(p);
  const idx = norm.lastIndexOf("/");
  return idx === -1 ? norm : norm.slice(idx + 1);
}

export const sep = "/";
export const posix = { normalize, join, resolve, dirname, basename, sep: "/" };

export default {
  spawn,
  existsSync,
  homedir,
  normalize,
  join,
  resolve,
  dirname,
  basename,
  sep,
  posix
};
