import { join } from "node:path";
import { type ExtensionAPI, type ExtensionContext, getAgentDir, type Theme } from "@earendil-works/pi-coding-agent";
import { barPainter, DEFAULT_BAR_COLOR, readBarColor } from "./config.ts";
import { formatLine, type Paint } from "./line.ts";
import { type BasaltSlot, type BasaltStatus, Tracker } from "./tracker.ts";

const POLL_MS = 500;
const NOT_BASALT_POLL_MS = 10000;
const REQUEST_TIMEOUT_MS = 800;
const MAX_MISSED_POLLS = 10;
const WIDGET = "tps-basalt";

const tracker = new Tracker();
let ctx: ExtensionContext | undefined;
let paint: Paint | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let run = 0;
let missedPolls = 0;
let compacting = false;

function serverUrl(): string | undefined {
  return ctx?.model?.baseUrl?.replace(/\/+$/, "").replace(/\/v1$/, "");
}

function show(): void {
  if (!paint) return;
  const { activity } = tracker;
  if (!compacting) {
    ctx?.ui.setWorkingMessage(activity.label ? formatLine(activity, paint) : undefined);
    return;
  }
  // pi's compaction row takes no text from extensions
  const shown = activity.label === "tools" ? { ...activity, label: "wait" as const } : activity;
  ctx?.ui.setWidget(WIDGET, shown.label ? [` ${formatLine(shown, paint)}`] : undefined);
}

function endCompaction(): void {
  if (!compacting) return;
  compacting = false;
  stop();
  tracker.notBasalt();
  if (paint) ctx?.ui.setWidget(WIDGET, undefined);
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

async function poll(thisRun: number): Promise<void> {
  let next = POLL_MS;
  try {
    const url = serverUrl();
    if (!url) throw new Error("the model has no baseUrl");
    const [status, slots] = (await Promise.all([getJson(`${url}/status`), getJson(`${url}/slots`)])) as [
      BasaltStatus,
      BasaltSlot[],
    ];
    if (typeof status.busy !== "boolean" || !Array.isArray(slots)) throw new Error("not a Basalt server");
    if (thisRun !== run) return;
    tracker.update(status, slots, Date.now());
    missedPolls = 0;
  } catch {
    if (thisRun !== run) return;
    missedPolls++;
    if (!tracker.activity.label || missedPolls > MAX_MISSED_POLLS) {
      tracker.notBasalt();
      next = NOT_BASALT_POLL_MS;
    }
  }
  try {
    show();
  } catch {
    return; // an error here would end pi
  }
  timer = setTimeout(() => void poll(thisRun), next);
  timer.unref?.();
}

function stop(): void {
  run++;
  if (timer) clearTimeout(timer);
  timer = undefined;
}

function restart(): void {
  stop();
  if (paint) void poll(run);
}

function linePaint(theme: Theme): Paint {
  const themeFg = (name: string, text: string) => theme.fg(name as Parameters<Theme["fg"]>[0], text);
  let bar = (text: string) => themeFg(DEFAULT_BAR_COLOR, text);
  try {
    bar = barPainter(readBarColor(join(getAgentDir(), "settings.json")), themeFg);
  } catch {
    ctx?.ui.notify("tpsBasalt.barColor in settings.json must be a theme color name or #rrggbb", "warning");
  }
  return (color, text) => (color === "bar" ? bar(text) : theme.fg(color, text));
}

export default function (pi: ExtensionAPI): void {
  pi.on("session_start", (_event, c) => {
    endCompaction();
    stop();
    ctx = c;
    tracker.notBasalt();
    paint = c.hasUI ? linePaint(c.ui.theme) : undefined;
  });

  pi.on("model_select", (_event, c) => {
    stop();
    ctx = c;
    tracker.notBasalt();
    show();
  });

  pi.on("agent_start", () => {
    if (tracker.activity.label) tracker.waiting();
    show();
  });

  pi.on("before_provider_request", () => {
    if (tracker.activity.label) tracker.waiting();
    show();
    restart();
  });

  pi.on("message_end", (event) => {
    if (event.message.role !== "assistant" || !event.message.usage?.output) return;
    tracker.finish(event.message.usage.output);
    show();
  });

  pi.on("session_before_compact", (_event, c) => {
    ctx = c;
    compacting = true;
    tracker.notBasalt();
    restart();
  });

  pi.on("session_compact", endCompaction);

  pi.on("session_compact_failed", endCompaction);

  pi.on("agent_settled", () => {
    if (!compacting) stop();
  });

  pi.on("session_shutdown", stop);
}
