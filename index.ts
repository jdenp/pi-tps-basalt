import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ExtensionAPI, type ExtensionContext, getAgentDir, type Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import { barPainter, DEFAULT_BAR_COLOR, readBarColor } from "./config.ts";
import { formatLine, type Paint } from "./line.ts";
import { type BasaltSlot, type BasaltStatus, Tracker } from "./tracker.ts";

const WIDGET_KEY = "tps-basalt";
const BUSY_POLL_MS = 500;
const IDLE_POLL_MS = 1000;
const NOT_BASALT_POLL_MS = 10000;
const REQUEST_TIMEOUT_MS = 800;

const tracker = new Tracker();
let ctx: ExtensionContext | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let run = 0;
let requestRender: (() => void) | undefined;

function serverUrl(): string | undefined {
  return ctx?.model?.baseUrl?.replace(/\/+$/, "").replace(/\/v1$/, "");
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

async function poll(thisRun: number): Promise<void> {
  let next = NOT_BASALT_POLL_MS;
  const url = serverUrl();
  try {
    if (!url) throw new Error("the model has no baseUrl");
    const [status, slots] = (await Promise.all([getJson(`${url}/status`), getJson(`${url}/slots`)])) as [
      BasaltStatus,
      BasaltSlot[],
    ];
    if (typeof status.busy !== "boolean" || !Array.isArray(slots)) throw new Error("not a Basalt server");
    if (thisRun !== run) return;
    tracker.update(status, slots, Date.now());
    next = status.busy ? BUSY_POLL_MS : IDLE_POLL_MS;
  } catch {
    if (thisRun !== run) return;
    tracker.notBasalt();
  }
  requestRender?.();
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
  if (ctx?.hasUI) void poll(run);
}

function linePaint(theme: Theme): Paint {
  const themeFg = (name: string, text: string) => theme.fg(name as Parameters<Theme["fg"]>[0], text);
  let bar = (text: string) => themeFg(DEFAULT_BAR_COLOR, text);
  try {
    bar = barPainter(readBarColor(readFileSync(join(getAgentDir(), "settings.json"), "utf8")), themeFg);
  } catch {
    ctx?.ui.notify("tpsBasalt.barColor in settings.json must be a theme color name or #rrggbb", "warning");
  }
  return (color, text) => (color === "bar" ? bar(text) : theme.fg(color, text));
}

function showLine(): void {
  ctx?.ui.setWidget(
    WIDGET_KEY,
    (tui, theme) => {
      const paint = linePaint(theme);
      requestRender = () => tui.requestRender();
      return {
        render: (width: number) => [truncateToWidth(` ${formatLine(tracker.activity, paint)}`, width, "")],
        invalidate() {},
      };
    },
    { placement: "belowEditor" },
  );
}

export default function (pi: ExtensionAPI): void {
  pi.on("session_start", (_event, c) => {
    ctx = c;
    if (c.hasUI) showLine();
    restart();
  });

  pi.on("model_select", (_event, c) => {
    ctx = c;
    restart();
  });

  pi.on("before_provider_request", () => {
    restart();
  });

  pi.on("message_end", (event) => {
    if (event.message.role !== "assistant" || !event.message.usage?.output) return;
    tracker.finish(event.message.usage.output);
    requestRender?.();
  });

  pi.on("session_shutdown", () => {
    stop();
    requestRender = undefined;
  });
}
