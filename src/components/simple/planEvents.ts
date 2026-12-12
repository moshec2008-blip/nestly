"use client";

import { useEffect, useRef } from "react";

/**
 * The planning shortcuts on the money screen ask a card to open its own form.
 * Cards listen here; the screen mounts them first when they are folded away.
 */
export const PLAN_EVENT = "nestly:plan";
export type PlanTarget = "budget" | "fixed" | "event" | "setaside";

export function requestPlan(target: PlanTarget) {
  window.dispatchEvent(new CustomEvent(PLAN_EVENT, { detail: target }));
}

/**
 * `ready` is false while the card does not yet know what the person may do:
 * a request that comes in meanwhile waits and runs once it is known.
 */
export function usePlanRequest(target: PlanTarget, handler: () => void, ready = true) {
  const latest = useRef(handler);
  const waiting = useRef(false);
  const isReady = useRef(ready);
  useEffect(() => {
    latest.current = handler;
    isReady.current = ready;
  });
  useEffect(() => {
    const onRequest = (event: Event) => {
      if ((event as CustomEvent<PlanTarget>).detail !== target) return;
      if (isReady.current) latest.current();
      else waiting.current = true;
    };
    window.addEventListener(PLAN_EVENT, onRequest);
    return () => window.removeEventListener(PLAN_EVENT, onRequest);
  }, [target]);
  useEffect(() => {
    if (!ready || !waiting.current) return;
    waiting.current = false;
    const timer = window.setTimeout(() => latest.current(), 0);
    return () => window.clearTimeout(timer);
  }, [ready]);
}
