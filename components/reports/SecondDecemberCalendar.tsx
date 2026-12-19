"use client";

import { useEffect } from "react";

export function SecondDecemberCalendar() {
  useEffect(() => {
    /* calendar */
    const calendar = document.querySelector(".december-report .sessions");
    const events = new AbortController();
    calendar?.addEventListener("click", event => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest("button");
      if (!button) return;
      const current = calendar.querySelector('[aria-expanded="true"]');
      current?.setAttribute("aria-expanded", "false");
      if (button.matches(".close-day")) {
        (current as HTMLElement)?.focus();
      } else if (button !== current && button.matches(".cal-day")) {
        button.setAttribute("aria-expanded", "true");
      }
    }, { signal: events.signal });
    /* calendar */
    return () => events.abort();
  }, []);
  return null;
}
