export interface TtsSpeakOptions {
  rate?: number;
  lang?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export interface MinimalVoice {
  name?: string;
  lang?: string;
  localService?: boolean;
  default?: boolean;
}

/**
 * Clamps TTS playback rate to a safe natural range for spoken English practice.
 */
export function clampTtsRate(rate?: number): number {
  const n = Number(rate);
  if (!Number.isFinite(n)) return 0.95;
  return Math.max(0.6, Math.min(1.5, Math.round(n * 100) / 100));
}

/**
 * Checks whether the current Chromium/Electron runtime supports Web Speech TTS.
 */
export function isTtsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

/**
 * Picks the clearest available English voice (preferring en-US / en-GB natural voices).
 */
export function pickEnglishVoice<T extends MinimalVoice>(
  voices: readonly T[] | null | undefined
): T | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const enVoices = voices.filter((v) => /^en(?:[-_]|$)/i.test(String(v?.lang ?? "")));
  if (enVoices.length === 0) return null;

  const score = (v: T): number => {
    const lang = String(v.lang ?? "").toLowerCase();
    const name = String(v.name ?? "").toLowerCase();
    let s = 0;
    if (lang.startsWith("en-us")) s += 35;
    else if (lang.startsWith("en-gb")) s += 24;
    else s += 10;
    if (/natural|aria|jenny|samantha|daniel|google us english|neural/.test(name)) {
      s += 25;
    }
    if (v.localService) s += 5;
    if (v.default) s += 4;
    return s;
  };

  return [...enVoices].sort((a, b) => score(b) - score(a))[0] ?? null;
}

/**
 * Cancels any ongoing English TTS playback safely.
 */
export function stopEnglishSpeech(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speechSynthesis cancel errors across Electron builds
  }
}

/**
 * Speaks an English sentence or paragraph using the browser/Electron SpeechSynthesis API.
 * Returns true if playback was initiated, false if unsupported or empty.
 */
export function speakEnglishText(
  text: string,
  opts: TtsSpeakOptions = {}
): boolean {
  const cleaned = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return false;
  if (!isTtsSupported()) {
    opts.onError?.("当前环境不支持原生语音朗读（Web Speech TTS）");
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = opts.lang ?? "en-US";
    utterance.rate = clampTtsRate(opts.rate);

    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const chosen = pickEnglishVoice(voices);
    if (chosen) {
      utterance.voice = chosen;
    }

    utterance.onstart = () => opts.onStart?.();
    utterance.onend = () => opts.onEnd?.();
    utterance.onerror = (ev) => {
      const errCode = String((ev as { error?: string })?.error ?? "");
      if (errCode === "canceled" || errCode === "interrupted") {
        opts.onEnd?.();
        return;
      }
      opts.onError?.(
        errCode ? `朗读失败（${errCode}）` : "朗读失败，请检查系统语音服务"
      );
    };

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    opts.onError?.("朗读初始化失败，请重试");
    return false;
  }
}
