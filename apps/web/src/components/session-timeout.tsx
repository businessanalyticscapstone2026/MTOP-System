"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";

import { Modal } from "@/components/dialog";
import { Button } from "@/components/ui";
import { getBrowserClient } from "@/lib/supabase/client";
import { isDemoMode } from "@/lib/env";
import {
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_WARNING_MS,
  idleRemainingMs,
  warningDelayMs,
} from "@/lib/auth/session-idle";

/**
 * Signs the user out after a period of inactivity.
 *
 * The time-out used to drop straight to /login with no warning, so anyone who
 * paused to read or think was silently discarded mid-task. It now raises a
 * countdown modal first, giving them the chance to stay signed in. Any activity
 * (including using the buttons) resets the idle clock.
 *
 * Activity and sign-out are shared between tabs. Without that, one idle tab
 * could sign the user out while another tab is actively being used.
 */
const ACTIVITY_EVENTS = ["keydown", "click", "scroll", "touchstart"] as const;
const ACTIVITY_KEY = "sbtf:session:last-activity";
const CHANNEL_NAME = "sbtf-session-timeout";
const ACTIVITY_WRITE_INTERVAL_MS = 1000;

type SessionMessage = { type: "activity"; at: number } | { type: "signout" };

function readStoredActivity(): number | null {
  try {
    const raw = window.localStorage.getItem(ACTIVITY_KEY);
    const parsed = raw ? Number(raw) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function storeActivity(at: number): void {
  try {
    window.localStorage.setItem(ACTIVITY_KEY, String(at));
  } catch {
    // Storage can be unavailable (private mode, quota). The server-side
    // inactivity timeout still applies.
  }
}

function clearStoredActivity(): void {
  try {
    window.localStorage.removeItem(ACTIVITY_KEY);
  } catch {
    // Ignore.
  }
}

export function SessionTimeout() {
  const signOutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastActivityRef = useRef<number>(0);
  const lastStoredRef = useRef<number>(0);
  const signingOutRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const clearTimers = useCallback(() => {
    if (signOutTimer.current) clearTimeout(signOutTimer.current);
    if (warningTimer.current) clearTimeout(warningTimer.current);
    if (countdownTimer.current) clearInterval(countdownTimer.current);
    signOutTimer.current = null;
    warningTimer.current = null;
    countdownTimer.current = null;
  }, []);

  const signOut = useCallback(
    async (notifyOtherTabs = true) => {
      if (signingOutRef.current) return;
      signingOutRef.current = true;

      clearTimers();
      setSecondsLeft(null);
      clearStoredActivity();

      if (notifyOtherTabs) {
        channelRef.current?.postMessage({ type: "signout" } satisfies SessionMessage);
      }

      if (!isDemoMode()) {
        const supabase = getBrowserClient();
        const { data } = await supabase.auth.getUser();
        if (data.user) {
          await supabase.rpc("rpc_log_activity", { p_action: "logout" });
        }
        // Revoke every refresh token for this account, not just this tab.
        await supabase.auth.signOut({ scope: "global" });
      }

      // A hard navigation discards the client router cache. `replace` also
      // removes the protected page from the Back history.
      window.location.replace("/login");
    },
    [clearTimers],
  );

  // Schedules the warning and the sign-out from the shared last-activity
  // timestamp, so a tab opened later inherits the same deadline.
  const schedule = useCallback(() => {
    clearTimers();

    const now = Date.now();
    const remaining = idleRemainingMs(lastActivityRef.current, now);
    const warningIn = warningDelayMs(lastActivityRef.current, now);

    warningTimer.current = setTimeout(() => {
      setSecondsLeft(Math.ceil(Math.min(SESSION_WARNING_MS, remaining) / 1000));
      countdownTimer.current = setInterval(() => {
        setSecondsLeft((previous) => (previous === null ? null : Math.max(previous - 1, 0)));
      }, 1000);
    }, warningIn);

    signOutTimer.current = setTimeout(() => {
      void signOut();
    }, remaining);
  }, [clearTimers, signOut]);

  // Invoked by user activity: dismiss any visible warning, publish the new
  // timestamp to the other tabs, and restart the clock.
  const resetIdle = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    setSecondsLeft(null);

    if (now - lastStoredRef.current >= ACTIVITY_WRITE_INTERVAL_MS) {
      lastStoredRef.current = now;
      storeActivity(now);
    }
    channelRef.current?.postMessage({ type: "activity", at: now } satisfies SessionMessage);
    schedule();
  }, [schedule]);

  useEffect(() => {
    const stored = readStoredActivity();
    if (stored !== null && Date.now() - stored < SESSION_IDLE_TIMEOUT_MS) {
      lastActivityRef.current = stored;
    } else {
      lastActivityRef.current = Date.now();
      storeActivity(lastActivityRef.current);
    }
    lastStoredRef.current = Date.now();

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event: MessageEvent<SessionMessage>) => {
        const message = event.data;
        if (message?.type === "activity") {
          lastActivityRef.current = message.at;
          setSecondsLeft(null);
          schedule();
        } else if (message?.type === "signout") {
          void signOut(false);
        }
      };
    }

    // Fallback for browsers without BroadcastChannel (and for tabs restored
    // from the back/forward cache).
    function onStorage(event: StorageEvent) {
      if (event.key !== ACTIVITY_KEY || !event.newValue) return;
      const at = Number(event.newValue);
      if (!Number.isFinite(at)) return;
      lastActivityRef.current = at;
      setSecondsLeft(null);
      schedule();
    }
    window.addEventListener("storage", onStorage);

    schedule();
    for (const event of ACTIVITY_EVENTS) {
      document.addEventListener(event, resetIdle);
    }

    return () => {
      clearTimers();
      channel?.close();
      channelRef.current = null;
      window.removeEventListener("storage", onStorage);
      for (const event of ACTIVITY_EVENTS) {
        document.removeEventListener(event, resetIdle);
      }
    };
  }, [clearTimers, resetIdle, schedule, signOut]);

  const remaining = secondsLeft ?? 0;

  return (
    <Modal
      open={secondsLeft !== null}
      title="Are you still there?"
      description="For your security, the MTOP System signs you out automatically when you are inactive."
      onClose={resetIdle}
      width="sm"
      footer={
        <>
          <Button variant="outline" onClick={() => void signOut()}>
            Sign out now
          </Button>
          <Button onClick={resetIdle}>Stay signed in</Button>
        </>
      }
    >
      <div className="flex items-center gap-3">
        <span className="rounded-md bg-warning-50 p-2 text-warning-600">
          <Clock className="h-4 w-4" />
        </span>
        <p className="text-[0.875rem] text-ink">
          You have been inactive for a while. You will be signed out in{" "}
          <span className="font-semibold tabular-nums text-ink">
            {remaining} second{remaining === 1 ? "" : "s"}
          </span>
          .
        </p>
      </div>
    </Modal>
  );
}
