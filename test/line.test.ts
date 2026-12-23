import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLine, formatTime, formatTokens } from "../line.ts";
import { Tracker } from "../tracker.ts";

const plain = (_color: string, text: string) => text;
const slot = (more: object) => [{ is_processing: true, started: 1, prompt_tokens: 500_000, ...more }];

test("the speed never moves, and nothing moves while a phase runs", () => {
  const read = (readTokens: number, seconds: number) =>
    formatLine({ label: "read", readTokens, newTokens: 310_000, tokensPerSecond: 2840, seconds }, plain);
  const write = (generated: number, tokensPerSecond: number) =>
    formatLine({ label: "write", generated, tokensPerSecond, seconds: 5 }, plain);
  assert.equal(read(900, 59).length, read(309_000, 1).length);
  assert.equal(write(7, 9).length, write(65_536, 111).length);
  for (const line of [read(900, 59), write(7, 9), formatLine({ label: "wait" }, plain)])
    assert.equal(line.indexOf(" tok/s"), 11, line);
});

test("only a read with known progress has a bar", () => {
  assert.equal(
    formatLine({ label: "read", readTokens: 8500, newTokens: 31_200, tokensPerSecond: 2766, seconds: 8 }, plain),
    "read   2766 tok/s  ██░░░░░░░░  27%   8.5k/31.2k  0m08s left",
  );
  assert.equal(formatLine({ label: "read" }, plain), "read      - tok/s");
  assert.equal(
    formatLine({ label: "think", generated: 236, tokensPerSecond: 93, seconds: 3 }, plain),
    "think    93 tok/s    236 tok  0m03s",
  );
});

test("numbers", () => {
  assert.deepEqual([0, 999, 1000, 999_949, 999_950].map(formatTokens), ["0", "999", "1.0k", "999.9k", "1.00M"]);
  assert.deepEqual([0, 59.6, 67, 727].map(formatTime), ["0m00s", "1m00s", "1m07s", "12m07s"]);
});

test("a read counts only what was not cached", () => {
  const t = new Tracker();
  t.update({ busy: true }, slot({ state: "prefill", prefill_done: 400_000 }), 0);
  assert.deepEqual(t.activity, { label: "read", readTokens: 0, newTokens: 100_000 });
  t.update({ busy: true }, slot({ state: "prefill", prefill_done: 403_000 }), 1000);
  assert.equal(t.activity.readTokens, 3000);
  assert.equal(t.activity.tokensPerSecond, 3000);
  assert.equal(Math.round(t.activity.seconds!), 32);
});

test("tool calls and waiting keep the last reply, with its exact count", () => {
  const t = new Tracker();
  t.update({ busy: true, phase: "thinking" }, slot({ state: "decoding", generated: 12, tok_s: 48 }), 0);
  assert.equal(t.activity.label, "think");
  t.update({ busy: true, phase: "answering" }, slot({ state: "decoding", generated: 162, tok_s: 92 }), 2000);
  t.update({ busy: false }, [], 2500);
  t.finish(190);
  const last = { generated: 190, tokensPerSecond: 92, seconds: 2 };
  assert.deepEqual(t.activity, { label: "tools", ...last });
  t.waiting();
  t.update({ busy: false }, [], 3000);
  assert.deepEqual(t.activity, { label: "wait", ...last });
});

test("a cancelled read leaves no numbers behind", () => {
  const t = new Tracker();
  t.update({ busy: true }, slot({ state: "prefill", prefill_done: 1000 }), 0);
  t.update({ busy: false }, [], 500);
  assert.deepEqual(t.activity, { label: "wait" });
});

test("a read that restarts lower starts the bar again instead of going negative", () => {
  const tracker = new Tracker();
  tracker.update({ busy: true }, slot({ prefill_done: 40_000 }), 0);
  tracker.update({ busy: true }, slot({ prefill_done: 12_000 }), 500);
  assert.equal(tracker.activity.readTokens, 0);
  tracker.update({ busy: true }, slot({ prefill_done: 20_000 }), 1000);
  assert.equal(tracker.activity.readTokens, 8000);
  assert.equal(tracker.activity.newTokens, 488_000);
});

test("a negative read count draws an empty bar", () => {
  assert.match(formatLine({ label: "read", readTokens: -5, newTokens: 39_500 }, plain), /░{10}\s+0%/);
});

test("writing a tool call counts as writing", () => {
  const t = new Tracker();
  for (const phase of ["writing a tool call: bash", "tool call complete"]) {
    t.update({ busy: true, phase }, slot({ state: "decoding", generated: 5 }), 0);
    assert.equal(t.activity.label, "write");
  }
});

test("a reply too short to be polled replaces the numbers of the one before", () => {
  const t = new Tracker();
  t.update({ busy: true }, slot({ state: "decoding", generated: 900, tok_s: 90 }), 0);
  t.finish(900);
  t.waiting();
  t.finish(28);
  t.update({ busy: false }, [], 500);
  assert.deepEqual(t.activity, { label: "tools", generated: 28 });
});

test("a late poll of a finished reply does not undo its exact count", () => {
  const t = new Tracker();
  const poll = () => t.update({ busy: true }, slot({ state: "decoding", generated: 150 }), 0);
  poll();
  t.finish(190);
  poll();
  assert.equal(t.activity.label, "tools");
  assert.equal(t.activity.generated, 190);
  t.update({ busy: true }, slot({ started: 2, state: "decoding", generated: 3 }), 500);
  assert.equal(t.activity.generated, 3);
});
