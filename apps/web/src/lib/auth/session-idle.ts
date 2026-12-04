/**
 * Shared idle-session timing.
 *
 * The browser timer is a usability layer; Supabase Auth enforces the same
 * policy server-side through `[auth.sessions] inactivity_timeout`. Keeping the
 * arithmetic in one place makes the two values easy to compare and test.
 */

/** Total idle time before sign-out. Mirrors `[auth.sessions] inactivity_timeout`. */
export const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

/** How long before sign-out the countdown warning appears. */
export const SESSION_WARNING_MS = 30 * 1000;

/** Milliseconds left before an idle session is signed out. Never negative. */
export function idleRemainingMs(lastActivity: number, now = Date.now()): number {
  return Math.max(0, lastActivity + SESSION_IDLE_TIMEOUT_MS - now);
}

/** Delay before the warning should appear, clamped at zero. */
export function warningDelayMs(lastActivity: number, now = Date.now()): number {
  return Math.max(0, idleRemainingMs(lastActivity, now) - SESSION_WARNING_MS);
}
