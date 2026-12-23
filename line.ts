export interface Activity {
  /** Undefined until a Basalt server has answered. */
  label?: "read" | "think" | "write" | "wait" | "tools";
  /** Prompt tokens read so far and to read in all, without the cached ones. */
  readTokens?: number;
  newTokens?: number;
  generated?: number;
  tokensPerSecond?: number;
  seconds?: number;
}

export type Paint = (color: "accent" | "bar" | "dim" | "muted" | "text", text: string) => string;

const BAR_WIDTH = 10;
const LABEL_WIDTH = 5;
const RATE_WIDTH = 4;
const GENERATED_WIDTH = 5;

export function formatTokens(n: number): string {
  if (n < 1000) return String(n);
  if (n < 999_950) return `${(n / 1000).toFixed(1)}k`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, "0")}s`;
}

export function formatLine(a: Activity, paint: Paint): string {
  const live = a.label === "read" || a.label === "think" || a.label === "write";
  const color = (c: Parameters<Paint>[0], text: string) => paint(live ? c : "dim", text);
  const rate = a.tokensPerSecond === undefined ? "-" : String(Math.round(a.tokensPerSecond));

  const parts = [
    color("muted", (a.label ?? "").padEnd(LABEL_WIDTH)),
    color("accent", `${rate.padStart(RATE_WIDTH)} tok/s`),
  ];
  if (a.label === "read") {
    if (a.readTokens !== undefined && a.newTokens) {
      const total = formatTokens(a.newTokens);
      const done = Math.min(1, Math.max(0, a.readTokens / a.newTokens));
      const filled = Math.floor(done * BAR_WIDTH);
      parts.push(
        paint("bar", "█".repeat(filled)) +
          paint("dim", "░".repeat(BAR_WIDTH - filled)) +
          paint("text", `${Math.floor(done * 100)}%`.padStart(5)),
        paint("text", `${formatTokens(a.readTokens).padStart(total.length)}/${total}`),
      );
    }
    if (a.seconds !== undefined) parts.push(paint("muted", `${formatTime(a.seconds)} left`));
  } else if (a.generated !== undefined) {
    parts.push(color("text", `${formatTokens(a.generated).padStart(GENERATED_WIDTH)} tok`));
    if (a.seconds !== undefined) parts.push(color("muted", formatTime(a.seconds)));
  }
  return parts.join("  ");
}
