export function mountReader(edition, lang) {
  const events = new AbortController();
  const { signal } = events;
  const byId = (id) => edition.querySelector("#" + CSS.escape(id));
  const { rolling, adjacent } = JSON.parse(byId("chart-series").textContent);
  const keys = ["yahoo", "french-matched"];
  const names = ["yahoo_sp500", "french_us_market"];
  const colors = ["#006b70", "#995121"];
  let pager = 0;
  let tableRows = [];
  let requestedTable = "";
  const txt = (es, en) => (lang === "es" ? es : en);
  const sources = () => ["S&P 500", txt("Mercado de French", "French US Market")];
  const fm = (v, n = 2) =>
    Number(v)
      .toLocaleString(lang === "es" ? "es-ES" : "en-GB", {
        minimumFractionDigits: n,
        maximumFractionDigits: n,
      })
      .replace("-", "−");
  const day = (s) =>
    new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(s + "T12:00:00Z"));
  function make(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function svgTag(tag, attrs = {}, text) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function dateX(d) {
    return Date.parse(d + "T00:00:00Z");
  }
  function draw() {
    const target = byId("plot"),
      w = Math.max(270, Math.round(target.clientWidth) || 760),
      h = w < 480 ? 225 : 255,
      left = w < 480 ? 30 : 37,
      right = w - 15,
      top = 27,
      bottom = h - 30;
    const svg = svgTag("svg", {
      viewBox: "0 0 " + w + " " + h,
      role: "img",
      "aria-label": txt(
        "Prima diaria móvil en puntos básicos e intervalos puntuales del 95 %",
        "Rolling daily premium in basis points and pointwise 95% intervals",
      ),
    });
    const mode = byId("source").value,
      visible = mode === "both" ? [0, 1] : [+mode],
      band = byId("bands").checked,
      idx = +byId("year").value;
    const all = rolling.flat();
    const step = 5;
    const lo =
      step *
      Math.floor(
        Math.min(0, ...all.map((r) => Number(r.ci95_lo) * 10000)) / step,
      );
    const hi =
      step *
      Math.ceil(Math.max(0, ...all.map((r) => Number(r.ci95_hi) * 10000)) / step);
    const d0 = dateX(rolling[0][0].window_end),
      d1 = Math.max(...rolling.map((rows) => dateX(rows.at(-1).window_end)));
    const x = (d) => left + ((dateX(d) - d0) / (d1 - d0)) * (right - left),
      y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
    const line = (x1, y1, x2, y2, stroke, w = 1, dash = "") =>
      svg.append(
        svgTag("line", {
          x1,
          y1,
          x2,
          y2,
          stroke,
          "stroke-width": w,
          "stroke-dasharray": dash,
        }),
      );
    const label = (x, y, s, anchor = "middle") =>
      svg.append(
        svgTag(
          "text",
          {
            x,
            y,
            fill: "#425a66",
            "text-anchor": anchor,
            "font-size": w < 480 ? 11 : 12,
            "font-family": "system-ui",
          },
          s,
        ),
      );
    for (let k = lo; k <= hi; k += step) {
      if (k !== lo && k !== hi && k % 10 !== 0) continue;
      line(
        left,
        y(k),
        right,
        y(k),
        k === 0 ? "#687c80" : "#cbdad7",
        k === 0 ? 1.2 : 0.8,
      );
      label(left - 5, y(k) + 4, k, "end");
    }
    const years =
      w < 490
        ? [1960, 1980, 2000, 2026]
        : [1960, 1970, 1980, 1990, 2000, 2010, 2020, 2026];
    years.forEach((v, i) => {
      const xx = i === years.length - 1 ? right : x(v + "-12-31");
      label(
        xx,
        bottom + 20,
        v,
        i === 0 ? "start" : i === years.length - 1 ? "end" : "middle",
      );
    });
    const coords = (s, k) =>
      rolling[s].map((r) => [x(r.window_end), y(+r[k] * 10000)]);
    const path = (points) =>
      points
        .map(([a, b], i) => (i ? "L" : "M") + a.toFixed(2) + " " + b.toFixed(2))
        .join(" ");
    if (band)
      for (const s of visible) {
        const pts = coords(s, "ci95_hi").concat(coords(s, "ci95_lo").reverse());
        svg.append(
          svgTag("path", {
            d: path(pts) + " Z",
            fill: colors[s],
            opacity: 0.095,
          }),
        );
      }
    // The print issue identifies the month. Centre the marker within October.
    const publicationX = (x("1988-10-01") + x("1988-11-01")) / 2;
    const publication = svgTag("line", {
      id: "publication-marker",
      x1: publicationX,
      x2: publicationX,
      y1: top - 3,
      y2: bottom,
      stroke: "#586674",
      "stroke-width": 1,
    });
    svg.append(publication);
    label(publicationX, top - 8, txt("Oct. 1988", "Oct 1988"));
    const cursorX = x(rolling[visible[0]][idx].window_end);
    line(cursorX, top, cursorX, bottom, "#899e9d", 1, "3 4");
    for (const s of visible) {
      svg.append(
        svgTag("path", {
          d: path(coords(s, "tom_premium_daily")),
          fill: "none",
          stroke: colors[s],
          "stroke-width": s === 0 ? 2.5 : 2,
          "stroke-dasharray": s === 0 ? "" : "6 3",
          "stroke-linejoin": "round",
        }),
      );
      const r = rolling[s][idx];
      svg.append(
        svgTag("circle", {
          cx: x(r.window_end),
          cy: y(r.tom_premium_daily * 10000),
          r: 3.8,
          fill: colors[s],
          stroke: "white",
          "stroke-width": 1,
        }),
      );
    }
    target.replaceChildren(svg);
    const read = byId("readout");
    read.replaceChildren();
    for (const s of visible) {
      const r = rolling[s][idx],
        p = make("div");
      p.append(
        make("b", sources()[s] + " · "),
        make("span", day(r.window_end)),
        make(
          "span",
          fm(+r.tom_premium_daily * 10000) + " " + txt("pb/día", "bp/day"),
        ),
        make(
          "span",
          txt("IC 95 %", "95% CI") +
            " [" +
            fm(+r.ci95_lo * 10000) +
            "; " +
            fm(+r.ci95_hi * 10000) +
            "]",
        ),
      );
      read.append(p);
    }
    function inspect(e) {
      const rect = svg.getBoundingClientRect();
      const pos = ((e.clientX - rect.left) * w) / rect.width;
      const rows = rolling[visible[0]];
      let best = 0;
      rows.forEach((r, i) => {
        if (
          Math.abs(x(r.window_end) - pos) <
          Math.abs(x(rows[best].window_end) - pos)
        )
          best = i;
      });
      if (+byId("year").value !== best) {
        byId("year").value = best;
        draw();
      }
    }
    target.onpointermove = (e) => {
      if (e.pointerType === "mouse") inspect(e);
    };
    target.onpointerdown = inspect;
  }
  function drawForest() {
    const el = byId("forest");
    if (!el) return;
    const title = make(
      "strong",
      txt(
        "Cambio de prima e intervalo al 95 %",
        "Change in premium and 95% interval",
      ),
    );
    const w = Math.max(248, el.clientWidth || 660),
      h = 159,
      l = w < 410 ? 55 : 78,
      r = w - 18,
      top = 12,
      bot = 129;
    const dates = ["1987", "2001", "2017", "2024"];
    const series = adjacent.map((rows) =>
      rows.map((row) => {
        const mean = Number(row.change_b_minus_a) * 10000;
        const margin = Number(row.change_hac_se) * 10000 * 1.95996398454;
        return { mean, low: mean - margin, high: mean + margin };
      }),
    );
    const limit =
      Math.ceil(
        Math.max(...series.flat().map((v) => Math.max(-v.low, v.high))) / 10,
      ) * 10;
    const x = (value) => l + ((value + limit) / (2 * limit)) * (r - l);
    const svg = svgTag("svg", {
      viewBox: "0 0 " + w + " " + h,
      role: "group",
      "aria-label": title.textContent,
    });
    for (const value of [-limit, 0, limit]) {
      svg.append(
        svgTag("line", {
          x1: x(value),
          x2: x(value),
          y1: top,
          y2: bot,
          stroke: value === 0 ? "#61777a" : "#d7e3e1",
        }),
        svgTag(
          "text",
          {
            x: x(value),
            y: 148,
            "text-anchor": "middle",
            "font-size": 12,
            fill: "#425a66",
          },
          value,
        ),
      );
    }
    const tooltip = make("div", undefined, "forest-tooltip");
    tooltip.hidden = true;
    tooltip.setAttribute("aria-hidden", "true");
    const units = txt("pb/día", "bp/day");
    const interval = txt("IC 95 %", "95% CI");
    let active = null;
    const hide = () => {
      tooltip.hidden = true;
      active = null;
    };
    dates.forEach((date, i) => {
      const yy = top + i * 29 + 12;
      const group = svgTag("g", {
        class: "forest-row",
        tabindex: "0",
        role: "group",
      });
      group.append(
        svgTag("rect", {
          class: "forest-hit",
          x: 1,
          y: yy - 14,
          width: w - 2,
          height: 28,
          fill: "transparent",
          "pointer-events": "all",
        }),
        svgTag(
          "text",
          { x: 0, y: yy + 4, "font-size": 12, fill: "#425a66" },
          date,
        ),
      );
      const values = series.map((rows, j) => {
        const { mean, low, high } = rows[i],
          y = yy + (j ? 4 : -4);
        group.append(
          svgTag("line", {
            x1: x(low),
            x2: x(high),
            y1: y,
            y2: y,
            stroke: colors[j],
            "stroke-width": 2,
            "stroke-dasharray": j ? "5 2" : "",
          }),
          svgTag("circle", { cx: x(mean), cy: y, r: 3.5, fill: colors[j] }),
        );
        return (
          sources()[j] +
          " · " +
          fm(mean) +
          " " +
          units +
          " · " +
          interval +
          " [" +
          fm(low) +
          "; " +
          fm(high) +
          "]"
        );
      });
      group.setAttribute("aria-label", [date, ...values].join(". "));
      const show = () => {
        active = group;
        tooltip.replaceChildren(
          make("b", date),
          ...values.map((value) => make("span", value)),
        );
        tooltip.hidden = false;
        const box = group.getBoundingClientRect();
        const origin = el.getBoundingClientRect().top;
        const height = tooltip.getBoundingClientRect().height;
        tooltip.style.top =
          (i < 2 ? box.bottom - origin + 2 : box.top - origin - height - 2) +
          "px";
      };
      group.addEventListener("pointerenter", show);
      group.addEventListener("focus", show);
      group.addEventListener("click", show);
      for (const event of ["pointerleave", "blur"]) {
        group.addEventListener(event, () => {
          if (active === group) hide();
        });
      }
      svg.append(group);
    });
    el.onkeydown = (event) => {
      if (event.key === "Escape") hide();
    };
    const caption = make(
      "figcaption",
      txt(
        "Cambio en pb/día entre periodos adyacentes. S&P 500 en verde continuo y mercado de French en ocre discontinuo. Intervalos normales basados en el error HAC de cada interacción.",
        "Changes in bp/day across adjacent regimes. Solid teal is S&P 500; dashed ochre is French. Normal intervals use the HAC standard error of each interaction.",
      ),
    );
    el.replaceChildren(title, svg, tooltip, caption);
  }
  const tabNames = {
    publication_regime_summary: ["Prima por periodo", "Premium by regime"],
    publication_adjacent_tests: [
      "Cambios entre periodos",
      "Adjacent regime tests",
    ],
    rolling_premium: ["Ventanas de diez años", "Rolling ten-year windows"],
    break_tests: ["Cortes históricos fijos", "Fixed historical cutoffs"],
    exploratory_breakpoint_grid: [
      "Búsqueda de ruptura",
      "Exploratory break-date grid",
    ],
    settlement_regime_summary: ["Prima por liquidación", "Premium by settlement"],
    settlement_adjacent_tests: [
      "Cambios de liquidación",
      "Settlement transitions",
    ],
    settlement_timing_summary: [
      "Sesiones de presión y rebote",
      "Timing of pressure and rebound",
    ],
    pressure_reversal_by_settlement: [
      "Presión y reversión",
      "Pressure and reversal",
    ],
    calendar_concentration: [
      "Concentración del calendario",
      "Calendar concentration",
    ],
    calendar_pairwise_tests: [
      "Contrastes entre tipos de mes",
      "Calendar pairwise tests",
    ],
    relative_day_map: ["Sesiones relativas al cierre", "Returns by event day"],
    event_months: ["Eventos mensuales", "Monthly events"],
  };
  function renderTable() {
    if (!tableRows.length) return;
    const k = byId("tables").value,
      [fields, ...rows] = tableRows,
      size = 12;
    pager = Math.min(pager, Math.ceil(rows.length / size) - 1);
    const wrap = make("div", undefined, "scrolltab");
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "region");
    wrap.setAttribute("aria-label", tabNames[k][lang === "en" ? 1 : 0]);
    const table = make("table"),
      thead = make("thead"),
      hr = make("tr");
    fields.forEach((f) => {
      const th = make("th", f);
      th.scope = "col";
      hr.append(th);
    });
    thead.append(hr);
    table.append(thead);
    const body = make("tbody");
    rows.slice(pager * size, (pager + 1) * size).forEach((row) => {
      const tr = make("tr");
      row.forEach((v, i) => {
        const cell = make(i ? "td" : "th", v);
        if (!i) cell.scope = "row";
        tr.append(cell);
      });
      body.append(tr);
    });
    table.append(body);
    wrap.append(table);
    byId("grid").replaceChildren(wrap);
    byId("counts").textContent =
      pager * size +
      1 +
      "–" +
      Math.min((pager + 1) * size, rows.length) +
      " / " +
      rows.length;
    byId("prev").disabled = pager === 0;
    byId("next").disabled = (pager + 1) * size >= rows.length;
  }

  // All released CSVs have unquoted fields. Their exact bytes are also the download target.
  async function loadTable() {
    const source = Number(byId("table-src").value);
    const key = byId("tables").value;
    const url = "/research/tom-decay/data/" + keys[source] + "/" + key + ".csv";
    byId("csv").href = url;
    byId("csv").download = names[source] + "-" + key + ".csv";
    if (url === requestedTable) {
      renderTable();
      return;
    }
    requestedTable = url;
    pager = 0;
    tableRows = [];
    byId("grid").replaceChildren();
    byId("counts").textContent = "…";
    byId("next").disabled = byId("prev").disabled = true;
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw Error();
      const csv = await response.text();
      if (signal.aborted || url !== requestedTable) return;
      tableRows = csv
        .trimEnd()
        .split(/\r?\n/)
        .map((line) => line.split(","));
      renderTable();
    } catch {
      if (signal.aborted || url !== requestedTable) return;
      requestedTable = "";
      byId("counts").textContent = txt(
        "No se pudo cargar la tabla.",
        "The table could not be loaded.",
      );
    }
  }
  function init() {
    byId("tables").replaceChildren();
    byId("year").max = rolling[0].length - 1;
    for (const k of Object.keys(tabNames)) {
      const opt = make("option", tabNames[k][lang === "en" ? 1 : 0]);
      opt.value = k;
      byId("tables").append(opt);
    }
    const adjacent = edition.querySelector("#regimenes .detail-body");
    const fig = make("figure", undefined, "forest");
    fig.id = "forest";
    adjacent.insertBefore(fig, adjacent.querySelector(".scrolltab"));
    byId("source").onchange = draw;
    byId("bands").onchange = draw;
    byId("year").oninput = draw;
    byId("explorer").addEventListener("toggle", () => {
      if (byId("explorer").open) loadTable();
    }, { signal });
    byId("tables").onchange = byId("table-src").onchange = loadTable;
    byId("prev").onclick = () => {
      pager--;
      renderTable();
    };
    byId("next").onclick = () => {
      pager++;
      renderTable();
    };
    const all = [...edition.querySelectorAll("details.technical")];
    const update = () => {
      byId("all-details").textContent = all.every((d) => d.open)
        ? txt(
            "Cerrar todos los apartados técnicos",
            "Collapse all technical sections",
          )
        : txt(
            "Abrir todos los apartados técnicos",
            "Expand all technical sections",
          );
    };
    all.forEach((d) =>
      d.addEventListener("toggle", () => {
        update();
        if (d.open && d.contains(fig)) drawForest();
      }, { signal }),
    );
    byId("all-details").onclick = () => {
      const open = !all.every((d) => d.open);
      all.forEach((d) => (d.open = open));
      update();
    };
    function revealReference(hash, focus) {
      if (!hash.startsWith("#ref-")) return;
      const entry = byId(hash.slice(1));
      if (!entry) return;
      entry.closest("details").open = true;
      if (focus) entry.focus({ preventScroll: true });
    }
    edition.querySelectorAll("a.citation").forEach((link) =>
      link.addEventListener("click", (event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        if (location.hash !== link.hash) history.pushState(null, "", link.hash);
        revealReference(link.hash, true);
        byId(link.hash.slice(1)).scrollIntoView({ block: "start" });
      }, { signal }),
    );
    window.addEventListener("hashchange", () => revealReference(location.hash, true), { signal });
    revealReference(location.hash, false);
    edition.querySelectorAll("[data-table]").forEach(
      (b) =>
        (b.onclick = () => {
          byId("tables").value = b.dataset.table;
          byId("table-src").value = byId("source").value === "1" ? "1" : "0";
          pager = 0;
          byId("explorer").open = true;
          loadTable();
          byId("explorer").scrollIntoView();
          byId("tables").focus({ preventScroll: true });
        }),
    );

    edition.querySelectorAll("[data-code]").forEach((link) =>
      link.addEventListener("click", async (event) => {
        if (
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        )
          return;
        event.preventDefault();
        const dialog = byId("code-dialog");
        const name = link.dataset.code;
        byId("code-title").textContent = name;
        byId("get-code").href = link.href;
        byId("get-code").download = name;
        byId("code-body").textContent = "…";
        dialog.showModal();
        try {
          const response = await fetch(link.href, { signal });
          if (!response.ok) throw Error();
          const source = await response.text();
          if (!signal.aborted && byId("code-title").textContent === name)
            byId("code-body").textContent = source;
        } catch {
          if (!signal.aborted && byId("code-title").textContent === name)
            byId("code-body").textContent = txt(
              "No se pudo cargar el archivo.",
              "The file could not be loaded.",
            );
        }
      }, { signal }),
    );
    if (window.ResizeObserver) {
      const resizeObserver = new ResizeObserver(() => {
        draw();
        if (fig.closest("details").open) drawForest();
      });
      resizeObserver.observe(byId("plot").parentElement);
      const headerObserver = new ResizeObserver(([entry]) => {
        edition.style.setProperty("--site-header-height", entry.target.offsetHeight + "px");
      });
      // The shared header can finish hydrating after the static article mounts.
      const watchHeader = () => {
        const bar = document.querySelector("body > header");
        if (bar) {
          headerObserver.observe(bar);
          insertionObserver.disconnect();
        }
      };
      const insertionObserver = new MutationObserver(watchHeader);
      insertionObserver.observe(document.body, { childList: true });
      watchHeader();
      signal.addEventListener("abort", () => {
        insertionObserver.disconnect();
        headerObserver.disconnect();
        resizeObserver.disconnect();
      }, { once: true });
    }
    if (window.IntersectionObserver) {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting) {
              edition.querySelectorAll(".section-nav a").forEach((a) => {
                if (a.hash === "#" + entry.target.id)
                  a.setAttribute("aria-current", "location");
                else a.removeAttribute("aria-current");
              });
            }
        },
        { rootMargin: "-8% 0px -65% 0px" },
      );
      signal.addEventListener("abort", () => observer.disconnect(), { once: true });
      edition
        .querySelectorAll("#portada section")
        .forEach((s) => observer.observe(s));
    }
    draw();
    if (byId("explorer").open) loadTable();
    return () => {
      events.abort();
      fig.remove();
    };
  }
  return init();
}
