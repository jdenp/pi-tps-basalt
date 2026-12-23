import { readFileSync } from "node:fs";

export const DEFAULT_BAR_COLOR = "success";
const HEX = /^#[0-9a-f]{6}$/i;

export function readBarColor(settingsPath: string): unknown {
  try {
    return JSON.parse(readFileSync(settingsPath, "utf8"))?.tpsBasalt?.barColor ?? DEFAULT_BAR_COLOR;
  } catch {
    return DEFAULT_BAR_COLOR;
  }
}

/** Paints with a "#rrggbb" color or a theme color name. Throws when `color` is neither. */
export function barPainter(color: unknown, themeFg: (name: string, text: string) => string): (text: string) => string {
  if (typeof color !== "string") throw new Error("not a color");
  if (HEX.test(color)) {
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
    return (text) => `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m`;
  }
  themeFg(color, "");
  return (text) => themeFg(color, text);
}
