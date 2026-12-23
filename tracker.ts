import type { Activity } from "./line.ts";

export interface BasaltStatus {
  busy?: boolean;
  phase?: string | null;
}

export interface BasaltSlot {
  is_processing?: boolean;
  state?: string;
  started?: number | null;
  prompt_tokens?: number;
  prefill_done?: number | null;
  generated?: number;
  tok_s?: number;
}

/** Turns the server's polled numbers into what the line shows. */
export class Tracker {
  activity: Activity = {};
  private request: number | null | undefined;
  private finishedRequest: number | null | undefined;
  private firstRead: { tokens: number; at: number } | undefined;
  private lastRead: { tokens: number; at: number } | undefined;
  private generatingSince: number | undefined;

  update(status: BasaltStatus, slots: BasaltSlot[], now: number): void {
    const slot = slots
      .filter((s) => s.is_processing)
      .sort((a, b) => (b.started ?? 0) - (a.started ?? 0))[0];
    const alreadyFinished = slot?.started != null && slot.started === this.finishedRequest;
    if (!status.busy || alreadyFinished) {
      if (this.activity.label === "think" || this.activity.label === "write") this.activity.label = "tools";
      else if (this.activity.label !== "tools") this.waiting();
      return;
    }
    if (!slot || slot.state === "preempted") {
      this.waiting();
      return;
    }
    if (slot.started !== this.request) this.startRequest(slot.started);
    this.activity = slot.state === "decoding"
      ? this.generating(status, slot, now)
      : this.reading(slot, now);
  }

  /** Keeps the last reply's numbers until the server starts on the next request. */
  waiting(): void {
    const { generated, tokensPerSecond, seconds } = this.activity;
    this.activity = generated === undefined ? { label: "wait" } : { label: "wait", generated, tokensPerSecond, seconds };
  }

  /** The finished reply's exact count. A short reply can start and end between two polls. */
  finish(generated: number): void {
    const { label } = this.activity;
    if (!label) return;
    this.finishedRequest = this.request;
    const polled = label === "think" || label === "write" || label === "tools";
    this.activity = polled ? { ...this.activity, generated } : { label: "tools", generated };
  }

  notBasalt(): void {
    this.activity = {};
  }

  private startRequest(started: number | null | undefined): void {
    this.request = started;
    this.firstRead = this.lastRead = undefined;
    this.generatingSince = undefined;
  }

  private reading(slot: BasaltSlot, now: number): Activity {
    const promptTokens = slot.prompt_tokens ?? 0;
    const readTokens = slot.prefill_done ?? undefined;
    if (readTokens !== undefined && readTokens !== this.lastRead?.tokens) {
      this.lastRead = { tokens: readTokens, at: now };
      if (!this.firstRead || readTokens < this.firstRead.tokens) this.firstRead = this.lastRead;
    }
    if (!this.firstRead || !this.lastRead) return { label: "read" };
    const cachedTokens = this.firstRead.tokens;
    const activity: Activity = {
      label: "read",
      readTokens: this.lastRead.tokens - cachedTokens,
      newTokens: Math.max(0, promptTokens - cachedTokens),
    };
    if (this.lastRead.at > this.firstRead.at) {
      const tokensPerSecond =
        ((this.lastRead.tokens - this.firstRead.tokens) * 1000) / (this.lastRead.at - this.firstRead.at);
      if (tokensPerSecond > 0) {
        activity.tokensPerSecond = tokensPerSecond;
        activity.seconds = Math.max(
          0,
          (promptTokens - this.lastRead.tokens) / tokensPerSecond - (now - this.lastRead.at) / 1000,
        );
      }
    }
    return activity;
  }

  private generating(status: BasaltStatus, slot: BasaltSlot, now: number): Activity {
    const firstPoll = this.generatingSince === undefined;
    this.generatingSince ??= now;
    return {
      label: status.phase === "answering" || status.phase?.includes("tool call") ? "write" : "think",
      generated: slot.generated ?? 0,
      tokensPerSecond: firstPoll ? undefined : slot.tok_s || undefined,
      seconds: (now - this.generatingSince) / 1000,
    };
  }
}
