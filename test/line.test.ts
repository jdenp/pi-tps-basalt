import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLine, formatTime, formatTokens } from "../line.ts";
import { Tracker } from "../tracker.ts";

const plain = (_color: string, text: string) => text;
const slot = (more: object) => [{ is_processing: true, started: 1, prompt_tokens: 500_000, ...more }];

test("every column before the bar keeps its place", () => {
  const lines = [
    formatLine({ label: "read", readTokens: 310_000, promptTokens: 1_048_576, tokensPerSecond: 2840, seconds: 727 }, plain),
    formatLine({ label: "read", promptTokens: 12 }, plain),
    formatLine({ label: "think", generated: 7, tokensPerSecond: 9, seconds: 1 }, plain),
    formatLine({ label: "write", generated: 65_536, tokensPerSecond: 111, seconds: 599 }, plain),
    formatLine({ label: "idle" }, plain),
    formatLine({ label: "-" }, plain),
  ];
  const bar = lines[0].indexOf("█");
  for (const line of lines.slice(1)) assert.equal(line.length, bar - 2, line);
  for (const line of lines) assert.equal(line.slice(0, 5).length, 5);
});

test("only a read with known progress has a bar", () => {
  assert.match(formatLine({ label: "read", readTokens: 62, promptTokens: 100 }, plain), /█{6}░{4}   62%$/);
  assert.doesNotMatch(formatLine({ label: "read", promptTokens: 100 }, plain), /[█░%]/);
  assert.doesNotMatch(formatLine({ label: "write", generated: 100 }, plain), /[█░%]/);
});

test("numbers", () => {
  assert.deepEqual([0, 999, 1000, 999_949, 999_950].map(formatTokens), ["0", "999", "1.0k", "999.9k", "1.00M"]);
  assert.deepEqual([0, 59.6, 67, 727].map(formatTime), ["0m 00s", "1m 00s", "1m 07s", "12m 07s"]);
});

test("a read leaves out what was already cached from its speed", () => {
  const t = new Tracker();
  t.update({ busy: true }, slot({ state: "prefill", prefill_done: 400_000 }), 0);
  assert.equal(t.activity.tokensPerSecond, undefined);
  t.update({ busy: true }, slot({ state: "prefill", prefill_done: 403_000 }), 1000);
  assert.equal(t.activity.tokensPerSecond, 3000);
  assert.equal(Math.round(t.activity.seconds!), 32);
});

test("idle keeps the last reply, with its exact count", () => {
  const t = new Tracker();
  t.update({ busy: true, phase: "thinking" }, slot({ state: "decoding", generated: 12, tok_s: 48 }), 0);
  assert.equal(t.activity.label, "think");
  t.update({ busy: true, phase: "answering" }, slot({ state: "decoding", generated: 162, tok_s: 92 }), 2000);
  t.update({ busy: false }, [], 2500);
  t.finish(190);
  assert.deepEqual(t.activity, { label: "idle", generated: 190, tokensPerSecond: 92, seconds: 2 });
});

test("a cancelled read leaves no numbers behind", () => {
  const t = new Tracker();
  t.update({ busy: true }, slot({ state: "prefill", prefill_done: 1000 }), 0);
  t.update({ busy: false }, [], 500);
  assert.deepEqual(t.activity, { label: "idle" });
});
