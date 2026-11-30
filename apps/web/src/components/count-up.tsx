"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Animates the numeric part of a pre-formatted string (for example "1,248",
 * "4.2 days" or "86.5%") from its previous value to the target whenever the
 * value changes. Non-numeric text such as "—" or "Less than a day" is rendered
 * unchanged.
 *
 * The start value is 0 on first mount so every card visibly counts up, and the
 * last rendered target is kept as the next start value so realtime updates
 * animate from where the number currently stands instead of jumping back.
 */
const NUMBER_PATTERN = /-?\d[\d,]*(?:\.\d+)?/;

interface Parsed {
  prefix: string;
  suffix: string;
  target: number;
  decimals: number;
  grouped: boolean;
}

function parse(value: string): Parsed | null {
  const match = value.match(NUMBER_PATTERN);
  if (!match || match.index === undefined) return null;

  const raw = match[0];
  const target = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(target)) return null;

  return {
    prefix: value.slice(0, match.index),
    suffix: value.slice(match.index + raw.length),
    target,
    decimals: raw.includes(".") ? raw.split(".")[1]!.length : 0,
    grouped: raw.includes(","),
  };
}

function format(value: number, decimals: number, grouped: boolean): string {
  if (grouped) {
    return value.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  return value.toFixed(decimals);
}

export function CountUp({
  value,
  duration = 900,
}: {
  value: string;
  duration?: number;
}) {
  const parsed = parse(value);
  const target = parsed?.target ?? null;
  const [display, setDisplay] = useState(0);
  const previous = useRef(0);

  useEffect(() => {
    if (target === null) return;

    const from = previous.current;
    previous.current = target;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion || from === target) {
      setDisplay(target);
      return;
    }

    let frame = 0;
    let started: number | null = null;
    const tick = (now: number) => {
      if (started === null) started = now;
      const progress = Math.min((now - started) / duration, 1);
      // Ease out cubic: fast at first, settles gently on the final value.
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (target - from) * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        setDisplay(target);
      }
    };
    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
    // Depend on the parsed target only: re-render churn must not restart the
    // animation, and a new server value is what should trigger a new count.
  }, [target, duration]);

  if (!parsed) return <>{value}</>;

  return (
    <>
      <span aria-hidden="true">
        {parsed.prefix}
        {format(display, parsed.decimals, parsed.grouped)}
        {parsed.suffix}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
