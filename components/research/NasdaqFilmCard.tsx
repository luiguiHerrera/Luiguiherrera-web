"use client";

import { useEffect, useRef } from "react";
import styles from "./ResearchIndex.module.css";

export function NasdaqFilmCard({ locale }: { locale: "es" | "en" }) {
  const film = useRef<HTMLVideoElement>(null);
  const title = locale === "es"
    ? "Seis jornadas · Resultados agregados por acción y lado"
    : "Six trading days · Aggregate results by stock and side";

  useEffect(() => {
    const video = film.current;
    const link = video?.closest("a");
    if (!video || !link || !window.IntersectionObserver) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let enabled = !motion.matches;
    const update = () => {
      if (!visible || document.hidden || !enabled) video.pause();
      else if (!video.ended) void video.play().catch(() => {});
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.4;
      update();
    }, { threshold: [0, 0.4] });
    const preference = () => { enabled = !motion.matches; update(); };
    const toggle = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      event.preventDefault();
      enabled = video.paused;
      if (video.ended) video.currentTime = 0;
      update();
    };
    observer.observe(video);
    link.addEventListener("keydown", toggle);
    document.addEventListener("visibilitychange", update);
    motion.addEventListener("change", preference);
    return () => {
      observer.disconnect();
      link.removeEventListener("keydown", toggle);
      document.removeEventListener("visibilitychange", update);
      motion.removeEventListener("change", preference);
      video.pause();
    };
  }, []);

  return (
    <figure id="nasdaq" className={styles.figure} data-study-figure="nasdaq-film">
      <video ref={film} muted playsInline preload="none" width={1440} height={810}
        className={styles.nasdaqFilm} poster="/media/nasdaq/seis-jornadas.jpg"
        src="/media/nasdaq/seis-jornadas-a5dceff2.mp4" aria-label={title} />
      <figcaption>{title}</figcaption>
    </figure>
  );
}
