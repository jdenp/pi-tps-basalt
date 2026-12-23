import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { barPainter, readBarColor } from "../config.ts";

const themeFg = (name: string, text: string) => {
  if (name !== "accent" && name !== "success") throw new Error(`Unknown theme color: ${name}`);
  return `<${name}>${text}`;
};

test("the bar color comes from settings, green when unset", () => {
  const dir = mkdtempSync(join(tmpdir(), "tps-basalt-"));
  const path = join(dir, "settings.json");
  try {
    assert.equal(readBarColor(path), "success");
    for (const [json, color] of [['{"tpsBasalt":{"barColor":"#ff8800"}}', "#ff8800"], ["{}", "success"], ["{", "success"]]) {
      writeFileSync(path, json);
      assert.equal(readBarColor(path), color);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("hex codes and theme names paint, anything else is refused", () => {
  assert.equal(barPainter("#ff8800", themeFg)("x"), "\x1b[38;2;255;136;0mx\x1b[39m");
  assert.equal(barPainter("accent", themeFg)("x"), "<accent>x");
  for (const bad of ["orange", "#fff", 5]) assert.throws(() => barPainter(bad, themeFg));
});
