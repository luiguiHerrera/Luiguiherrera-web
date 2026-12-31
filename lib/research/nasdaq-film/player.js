// Inlined by the static article renderer. The MP4 link also works without JavaScript.
(() => {
  const surface = document.querySelector("#film button");
  const poster = surface.querySelector("img");
  const canvas = surface.querySelector("canvas");
  const fallback = document.querySelector("#film .film-file");
  const context = canvas.getContext("2d");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const frames = [];
  let decoder;
  let index = 0;
  let elapsed = 0;
  let started = null;
  let visible = false;
  let playing = !motion.matches;
  let ended = false;
  let failed = false;
  let raf = 0;

  function fallbackPlayer() {
    failed = true;
    cancelAnimationFrame(raf);
    if (decoder && decoder.state !== "closed") decoder.close();
    frames.splice(0).forEach(frame => frame.close());
    canvas.hidden = true;
    poster.hidden = false;
    surface.disabled = true;
    fallback.hidden = false;
  }

  if (!context || !window.VideoDecoder || !window.IntersectionObserver) {
    fallbackPlayer();
    return;
  }
  const [codec, config, samples] = JSON.parse(document.getElementById("film-packets").textContent);
  const bytes = text => Uint8Array.from(atob(text), character => character.charCodeAt(0));
  const duration = 9500;

  function sync() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (started !== null) elapsed = Math.min(duration, performance.now() - started);
    started = null;
    surface.setAttribute("aria-pressed", String(playing && !ended));
    if (visible && !document.hidden && playing && !ended && !failed) raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    try {
      while (index < samples.length && frames.length + decoder.decodeQueueSize < 10) {
        const [timestamp, key, data] = samples[index++];
        decoder.decode(new EncodedVideoChunk({ timestamp, type: key ? "key" : "delta", data: bytes(data) }));
        if (index === samples.length) decoder.flush().catch(fallbackPlayer);
      }
      if (started === null && frames.length) started = now - elapsed;
      if (started !== null) elapsed = now - started;
      while (frames.length && frames[0].timestamp <= elapsed * 1000) {
        const frame = frames.shift();
        context.drawImage(frame, 0, 0);
        frame.close();
        canvas.hidden = false;
        poster.hidden = true;
      }
      if (elapsed >= duration && index === samples.length && frames.length === 0) {
        ended = true;
        playing = false;
        sync();
      } else {
        raf = requestAnimationFrame(tick);
      }
    } catch { fallbackPlayer(); }
  }

  try {
    decoder = new VideoDecoder({ output: frame => frames.push(frame), error: fallbackPlayer });
    decoder.configure({ codec, description: bytes(config), codedWidth: 1440, codedHeight: 810 });
    surface.addEventListener("click", () => {
      if (ended) { index = 0; elapsed = 0; ended = false; }
      playing = !playing;
      sync();
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.35;
      sync();
    }, { threshold: [0, 0.35] }).observe(surface);
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", () => { playing = !motion.matches; sync(); });
    fallback.hidden = true;
    sync();
  } catch { fallbackPlayer(); }
})();
