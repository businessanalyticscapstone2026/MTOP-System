import { describe, expect, it } from "vitest";

import {
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_WARNING_MS,
  idleRemainingMs,
  warningDelayMs,
} from "./session-idle";

const START = 1_700_000_000_000;

describe("session idle timing", () => {
  it("counts down from the shared last-activity timestamp", () => {
    expect(idleRemainingMs(START, START)).toBe(SESSION_IDLE_TIMEOUT_MS);
    expect(idleRemainingMs(START, START + 60_000)).toBe(SESSION_IDLE_TIMEOUT_MS - 60_000);
  });

  it("never returns a negative remaining time", () => {
    expect(idleRemainingMs(START, START + SESSION_IDLE_TIMEOUT_MS + 1)).toBe(0);
  });

  it("shows the warning 30 seconds before sign-out", () => {
    expect(warningDelayMs(START, START)).toBe(SESSION_IDLE_TIMEOUT_MS - SESSION_WARNING_MS);
    expect(warningDelayMs(START, START + SESSION_IDLE_TIMEOUT_MS - 10_000)).toBe(0);
  });
});
