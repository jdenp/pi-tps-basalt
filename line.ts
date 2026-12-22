export interface Activity {
  label: "read" | "think" | "write" | "wait" | "idle" | "-";
  readTokens?: number;
  promptTokens?: number;
  generated?: number;
  tokensPerSecond?: number;
  seconds?: number;
}

export type Paint = (color: "accent" | "bar" | "dim" | "muted" | "text", text: string) => string;

const BAR_WIDTH = 10;
const LABEL_WIDTH = 5;
const TOKENS_WIDTH = 15;
const RATE_WIDTH = 12;
const TIME_WIDTH = 9;
const LEFT_SUFFIX = " left";

export function formatTokens(n: number | undefined): string {
  if (n === undefined) return "-";
  if (n < 1000) return String(n);
  if (n < 999_950) return `${(n / 1000).toFixed(1)}k`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

export function formatTime(seconds: number | undefined): string {
  if (seconds === undefined) return "-";
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, "0")}s`;
}

export function formatLine(a: Activity, paint: Paint): string {
  const live = a.label !== "idle" && a.label !== "-";
  const reading = a.label === "read";
  const color = (c: Parameters<Paint>[0], text: string) => paint(live ? c : "dim", text);

  const tokens = reading
    ? `${formatTokens(a.readTokens)} / ${formatTokens(a.promptTokens)}`
    : formatTokens(a.generated);
  const rate = a.tokensPerSecond === undefined ? "-" : `${Math.round(a.tokensPerSecond)} tok/s`;
  const suffix = reading && a.seconds !== undefined ? LEFT_SUFFIX : "";

  const columns = [
    color("muted", a.label.padEnd(LABEL_WIDTH)),
    color("text", tokens.padStart(TOKENS_WIDTH)),
    color("accent", rate.padStart(RATE_WIDTH)),
    color("muted", formatTime(a.seconds).padStart(TIME_WIDTH) + suffix.padEnd(LEFT_SUFFIX.length)),
  ];
  if (reading && a.readTokens !== undefined && a.promptTokens) {
    const done = Math.min(1, a.readTokens / a.promptTokens);
    const filled = Math.floor(done * BAR_WIDTH);
    columns.push(
      paint("bar", "█".repeat(filled)) + paint("dim", "░".repeat(BAR_WIDTH - filled)),
      paint("text", `${Math.floor(done * 100)}%`.padStart(4)),
    );
  }
  return columns.join("  ");
}
