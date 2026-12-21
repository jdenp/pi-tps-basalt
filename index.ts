import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const STATUS_KEY = "tps-basalt";
const POLL_MS = 1000;
const NOT_BASALT_POLL_MS = 10000;
const REQUEST_TIMEOUT_MS = 800;

interface BasaltStatus {
  busy?: boolean;
  phase?: string | null;
  prompt_tokens?: number;
  generated?: number;
  tokens_per_s?: number;
}

let ctx: ExtensionContext | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let shown = false;

function statusUrl(): string | undefined {
  const base = ctx?.model?.baseUrl;
  if (!base) return undefined;
  return base.replace(/\/+$/, "").replace(/\/v1$/, "") + "/status";
}

function show(text: string | undefined): void {
  if (!ctx?.hasUI) return;
  if (text === undefined && !shown) return;
  shown = text !== undefined;
  ctx.ui.setStatus(STATUS_KEY, text);
}

function render(s: BasaltStatus): string | undefined {
  if (!s.busy) return undefined;
  const fg = ctx!.ui.theme.fg.bind(ctx!.ui.theme);
  const generated = s.generated ?? 0;
  if (generated === 0) return fg("muted", `reading ${(s.prompt_tokens ?? 0).toLocaleString()} tok`);
  const parts = [fg("muted", s.phase ?? "generating"), fg("text", `${generated.toLocaleString()} tok`)];
  if (s.tokens_per_s) parts.push(fg("accent", `${Math.round(s.tokens_per_s)} tok/s`));
  return parts.join(fg("dim", " · "));
}

async function poll(): Promise<number> {
  const url = statusUrl();
  if (!url) return NOT_BASALT_POLL_MS;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!res.ok) throw new Error(String(res.status));
    const s = (await res.json()) as BasaltStatus;
    if (typeof s.busy !== "boolean") throw new Error("not basalt");
    show(render(s));
    return POLL_MS;
  } catch {
    show(undefined);
    return NOT_BASALT_POLL_MS;
  }
}

function schedule(ms: number): void {
  timer = setTimeout(async () => schedule(await poll()), ms);
  timer.unref?.();
}

function stop(): void {
  if (timer) clearTimeout(timer);
  timer = undefined;
  show(undefined);
}

export default function (pi: ExtensionAPI): void {
  pi.on("session_start", (_event, c) => {
    ctx = c;
    stop();
    schedule(0);
  });

  pi.on("model_select", (_event, c) => {
    ctx = c;
  });

  pi.on("session_shutdown", () => {
    stop();
  });
}
