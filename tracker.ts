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
  activity: Activity = { label: "-" };
  private request: number | null | undefined;
  private firstRead: { tokens: number; at: number } | undefined;
  private lastRead: { tokens: number; at: number } | undefined;
  private generatingSince: number | undefined;

  update(status: BasaltStatus, slots: BasaltSlot[], now: number): void {
    if (!status.busy) {
      this.activity = this.activity.label === "read" || this.activity.label === "wait"
        ? { label: "idle" }
        : { ...this.activity, label: "idle" };
      return;
    }
    const slot = slots
      .filter((s) => s.is_processing)
      .sort((a, b) => (b.started ?? 0) - (a.started ?? 0))[0];
    if (!slot || slot.state === "preempted") {
      this.activity = { label: "wait" };
      return;
    }
    if (slot.started !== this.request) this.startRequest(slot.started);
    this.activity = slot.state === "decoding"
      ? this.generating(status, slot, now)
      : this.reading(slot, now);
  }

  /** The finished reply's exact count, which the last poll can miss. */
  finish(generated: number): void {
    if (this.activity.label === "think" || this.activity.label === "write" || this.activity.label === "idle")
      this.activity = { ...this.activity, generated };
  }

  notBasalt(): void {
    this.activity = { label: "-" };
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
      this.firstRead ??= this.lastRead;
    }
    const activity: Activity = { label: "read", readTokens, promptTokens };
    if (this.firstRead && this.lastRead && this.lastRead.at > this.firstRead.at) {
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
      label: status.phase === "answering" ? "write" : "think",
      generated: slot.generated ?? 0,
      tokensPerSecond: firstPoll ? undefined : slot.tok_s || undefined,
      seconds: (now - this.generatingSince) / 1000,
    };
  }
}
