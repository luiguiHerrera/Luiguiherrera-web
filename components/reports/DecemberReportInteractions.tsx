"use client";

import { useEffect, useRef } from "react";

export function DecemberReportInteractions() {
  const tooltip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bubble = tooltip.current;
    const root = bubble?.closest<HTMLElement>(".december-report");
    if (!bubble || !root) return;
    const events = new AbortController();
    const options = { signal: events.signal };
    const hide = () => { bubble.hidden = true; };
    function tip(target: EventTarget | null) {
      return target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null;
    }
    function show(node: HTMLElement, x: number, y: number) {
      if (!bubble) return;
      bubble.textContent = node.dataset.tip ?? "";
      bubble.hidden = false;
      const rect = bubble.getBoundingClientRect();
      bubble.style.left = Math.max(8, Math.min(x + 12, window.innerWidth - rect.width - 8)) + "px";
      bubble.style.top = Math.max(8, Math.min(y + 12, window.innerHeight - rect.height - 8)) + "px";
    }
    function pointer(event: PointerEvent) {
      const node = tip(event.target);
      if (node) show(node, event.clientX, event.clientY);
      else hide();
    }
    function reveal(hash: string) {
      const target = document.getElementById(hash.slice(1));
      if (!target || !root?.contains(target)) return;
      let box = target.closest("details");
      let opened = false;
      while (box) {
        if (!box.open) { box.open = true; opened = true; }
        box = box.parentElement?.closest("details") ?? null;
      }
      if (opened) target.scrollIntoView();
    }
    root.addEventListener("pointermove", pointer, options);
    root.addEventListener("pointerdown", pointer, options);
    root.addEventListener("pointerleave", hide, options);
    root.addEventListener("focusin", event => {
      const node = tip(event.target);
      if (node) {
        const rect = node.getBoundingClientRect();
        show(node, rect.left + rect.width / 2, rect.top);
      }
    }, options);
    root.addEventListener("focusout", hide, options);
    document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); }, options);
    root.addEventListener("click", event => {
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      if (link) reveal(link.hash);
    }, options);
    window.addEventListener("hashchange", () => reveal(window.location.hash), options);
    reveal(window.location.hash);
    const links = root.querySelectorAll<HTMLAnchorElement>(".rail a");
    const observer = new IntersectionObserver(entries => {
      const visible = entries.find(entry => entry.isIntersecting);
      if (visible) links.forEach(link => link.classList.toggle("active", link.hash === "#" + visible.target.id));
    }, { rootMargin: "-10% 0px -65% 0px" });
    root.querySelectorAll(".chapter").forEach(chapter => observer.observe(chapter));
    return () => { events.abort(); observer.disconnect(); };
  }, []);

  return <div className="chart-tooltip" role="tooltip" ref={tooltip} hidden />;
}
