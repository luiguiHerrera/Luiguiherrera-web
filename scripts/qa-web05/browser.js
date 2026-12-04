/* Browser-side observation, served only by the loopback test runner. */
(async () => {
  if (
    location.hostname !== "127.0.0.1" ||
    !new URL(location.href).searchParams.has("web05")
  )
    return;
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const p = location.pathname;
  const phase = new URL(location.href).searchParams.get("web05");
  const privacy = phase === "privacy";
  const financialPaths = [
    "/diagnostico", "/en/diagnostic", "/presupuesto", "/en/budget", "/deudas", "/en/debt",
    "/simuladordedecisiones", "/en/financial-decision-simulator",
    "/fragilidad-de-portafolio", "/en/portfolio-fragility",
  ];
  const paths = privacy ? financialPaths : [
    "/", "/en", "/dashboard", "/en/dashboard", "/analisiscuantitativo", "/en/quantitative-analysis",
    ...financialPaths, "/analisisyperpectivas", "/en/reports", "/recursos", "/en/resources",
    "/investigacion/el-fantasma-de-una-anomalia", "/en/research/the-ghost-of-an-anomaly",
  ];
  const brokerFixture = "__WEB05_BROKER_FIXTURE__";
  const engine = /Firefox\//.test(navigator.userAgent)
    ? "Firefox"
    : /(Chrome|Chromium)\//.test(navigator.userAgent)
      ? "Chromium"
      : "WebKit";
  const rec = {
    p,
    phase,
    engine,
    width: innerWidth,
    utc: new Date().toISOString(),
    errors: 0,
    violations: [],
    external: 0,
    marked: 0,
    stored: 0,
    consoleMarked: 0,
  };
  const marked = (x) => /WEB05QA7317|731748/.test(String(x));
  let interacting = false;
  const beforeCookies = document.cookie;
  const beforeStorage = JSON.stringify([localStorage, sessionStorage]);
  if (privacy) Object.assign(rec, { interactionRequests: 0, storageWrites: 0 });
  const audit = (url, body, method = "GET", headers) => {
    const u = new URL(url, location.href);
    if (privacy && interacting) {
      rec.interactionRequests++;
      const h = new Headers(headers);
      const navigation = h.get("rsc") === "1" || u.pathname.endsWith(".rsc");
      const queryKeys = [...u.searchParams.keys()];
      const diagnostic = ["/diagnostico", "/en/diagnostic"].includes(u.pathname);
      const navigationQuery = [...u.searchParams].every(([key, value]) =>
        (key === "_rsc" && /^[a-z0-9_-]{1,32}$/i.test(value)) ||
        (diagnostic && key === "web05" && value === "privacy") ||
        (diagnostic && key === "mode" && ["quick", "complete"].includes(value)),
      );
      const kind = navigation && u.origin === location.origin && method === "GET" && !body
        && navigationQuery ? "nextNavigation" : "other";
      if (kind === "nextNavigation") {
        rec.navigationPaths ??= [];
        if (!rec.navigationPaths.includes(u.pathname)) rec.navigationPaths.push(u.pathname);
        if (u.searchParams.has("mode")) rec.navigationMode = u.searchParams.get("mode");
      }
      rec[kind] = (rec[kind] || 0) + 1;
      if (kind === "other") {
        rec.otherShapes ??= [];
        const shape = [method, u.pathname, queryKeys.join(","), Boolean(body)].join(" ");
        if (!rec.otherShapes.includes(shape) && rec.otherShapes.length < 6) rec.otherShapes.push(shape);
      }
    }
    if (
      u.origin !== location.origin &&
      !["data:", "blob:"].includes(u.protocol)
    )
      rec.external++;
    if (marked(u.href) || marked(body)) rec.marked++;
  };
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    audit(
      typeof input === "object" && input.url ? input.url : input,
      init?.body ?? input?.body, init?.method ?? input?.method ?? "GET",
      init?.headers ?? input?.headers,
    );
    return send(input, init);
  };
  const open = XMLHttpRequest.prototype.open,
    transmit = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    audit(url, null, method);
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if (marked(body)) rec.marked++;
    return transmit.call(this, body);
  };
  if (navigator.sendBeacon) {
    const b = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (u, v) => {
      audit(u, v, "POST");
      return b(u, v);
    };
  }
  rec.idbCalls = 0;
  if (window.indexedDB) {
    const factory = Object.getPrototypeOf(indexedDB);
    const original = factory.open;
    factory.open = function (...args) {
      rec.idbCalls++;
      return original.apply(this, args);
    };
  }
  const sw = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (privacy && interacting) rec.storageWrites++;
    if (marked(v) || marked(k)) rec.stored++;
    return sw.call(this, k, v);
  };
  for (const k of ["log", "info", "warn", "error"]) {
    const raw = console[k];
    console[k] = function (...args) {
      if (args.some(marked)) rec.consoleMarked++;
      return raw.apply(console, args);
    };
  }
  addEventListener("securitypolicyviolation", (e) =>
    rec.violations.push(e.effectiveDirective),
  );
  addEventListener("error", (e) => {
    if (e.message) {
      rec.errors++;
      rec.errorType = String(e.message).slice(0, 160);
      rec.scriptPath = e.filename?.startsWith(location.origin)
        ? new URL(e.filename).pathname
        : "other";
      rec.stackNames = String(e.error?.stack || "")
        .split("\n")
        .slice(0, 3)
        .map((row) =>
          row
            .split("@")[0]
            .replace(/[^a-zA-Z0-9._-]/g, "")
            .slice(0, 60),
        );
      rec.scriptSource = String(e.filename || "").startsWith(location.origin)
        ? "first-party"
        : String(e.filename || "")
            .split(":")[0]
            .replace(/[^a-zA-Z-]/g, "")
            .slice(0, 35) || "unspecified";
    }
  });
  await new Promise((r) => window.addEventListener("load", r, { once: true }));
  await delay(220);
  const q = (s) => document.querySelector(s),
    ck = (v, msg) => {
      if (!v) throw Error(msg);
      return v;
    };
  try {
    rec.width = innerWidth;
    rec.height = innerHeight;
    rec.initialMarker = marked(document.body.innerText);
    rec.lang = document.documentElement.lang;
    rec.title = !!q("h1");
    rec.svg = document.querySelectorAll("main svg").length;
    rec.tables = document.querySelectorAll("main table").length;
    const edit = (el, value) => {
      ck(el, "field");
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    interacting = true;
    if (p.endsWith("dashboard")) {
      const sec = ck(
        q('details[data-dashboard-section="price-participation"]'),
        "price",
      );
      sec.open = true;
      rec.windows = [];
      for (const n of [5, 20, 60]) {
        const e = ck(sec.querySelector('input[value="' + n + '"]'), "radio");
        e.click();
        await delay(40);
        if (e.checked) rec.windows.push(n);
      }
    }
    if (/diagnostico|diagnostic$/.test(p)) {
      const a = ck(q("main button[aria-pressed]"), "mode");
      a.click();
      await delay(75);
      const start = [...document.querySelectorAll("main button")].find((x) =>
        /empezar|comenzar|iniciar|start|begin/i.test(x.innerText),
      );
      ck(start, "start").click();
      await delay(70);
      let n = 0;
      for (; n < (engine === "WebKit" ? 2 : 38); n++) {
        const opt = q("[data-option-id]");
        if (!opt) break;
        opt.click();
        await delay(30);
        const nav = [
          ...document.querySelectorAll("[data-diagnostic-question] button"),
        ].at(-1);
        if (!nav || nav.disabled) break;
        nav.click();
        await delay(35);
      }
      rec.answers = n;
      rec.result = !!q("[data-diagnostic-result]");
    }
    if (/presupuesto|budget$|deudas|debt$/.test(p)) {
      const el =
        q('main input[inputmode="decimal"]') ||
        q("main input[type=number]") ||
        q("main input[type=text]");
      edit(el, "731748");
      rec.entered = el.value.replace(/[^0-9]/g, "").includes("731748");
    }
    if (/simuladordedecisiones|financial-decision-simulator/.test(p)) {
      const s = ck(q("main select"), "select");
      s.selectedIndex = s.options.length - 1;
      s.dispatchEvent(new Event("change", { bubbles: true }));
      await delay(40);
      const range = ck(q("main input[type=range]"), "range");
      const min = Number(range.min || 0),
        max = Number(range.max || 100);
      const v = String(min + Math.floor((max - min) / 2));
      edit(range, v);
      rec.range = range.value === v;
      if (privacy) {
        ck(q("[data-decision]"), "decision").click();
        await delay(50);
        rec.decision = !!q("[data-selected-result]");
      }
    }
    if (/fragilidad-de-portafolio|portfolio-fragility/.test(p)) {
      if (privacy) {
        ck(q("[data-pfl-entry-mode=manual]"), "manual").click();
        await delay(80);
        const asset = ck(q("[data-pfl-simple-row] [data-field=asset]"), "manual asset");
        edit(asset, "WEB05QA7317");
        await delay(50);
        rec.manual = asset.value === "WEB05QA7317";
      }
      ck(q("[data-pfl-entry-mode=broker]"), "broker").click();
      await delay(70);
      const e = ck(q("#pfl-broker-file"), "file"),
        dt = new DataTransfer();
      dt.items.add(
        new File([brokerFixture], "WEB05QA7317.csv", { type: "text/csv" }),
      );
      e.files = dt.files;
      e.dispatchEvent(new Event("change", { bubbles: true }));
      await delay(120);
      rec.fileRead = document.body.textContent.includes("WEB05QA7317");
    }
    if (/anomal/.test(p)) {
      const sel = document.querySelector('select[id$="tables"]');
      if (sel && sel.options.length > 1) {
        sel.selectedIndex = 1;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        await delay(200);
        const file = document.querySelector('a[id$="csv"]');
        if (file) {
          const response = await send(file.href);
          rec.csv =
            response.status === 200 &&
            (await response.text()).split("\n").length > 1;
        }
        rec.tableRendered = !!document.querySelector('[id$="grid"] table');
      }
    }
    if (rec.result) {
      const b = [...document.querySelectorAll("button")].find((x) =>
        /descargar|download/i.test(x.innerText),
      );
      if (b) {
        const native = URL.createObjectURL;
        URL.createObjectURL = function (blob) {
          rec.exportBlob = blob.size > 0 && blob.type.startsWith("text/plain");
          return native.call(URL, blob);
        };
        const linkClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (this.download && this.href.startsWith("blob:")) return;
          return linkClick.call(this);
        };
        b.click();
        HTMLAnchorElement.prototype.click = linkClick;
        URL.createObjectURL = native;
      }
    }
    if (/recursos|resources|anomal/.test(p)) {
      const a = ck(q('a[href$="qtomdecay-0.4.0.zip"]'), "zip");
      const bytes = await (await send(a.href)).arrayBuffer();
      rec.zip = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
    }
    const item = q("main details > summary");
    if (item) {
      const parent = item.parentElement,
        old = parent.open;
      item.click();
      await delay(35);
      rec.details = old !== parent.open;
    }
    rec.persisted =
      [localStorage, sessionStorage].some((s) =>
        Object.keys(s).some((k) => marked(k) || marked(s.getItem(k))),
      ) || marked(document.cookie);
    if (privacy) {
      await delay(300);
      rec.cookiesChanged = document.cookie !== beforeCookies;
      rec.storageChanged = JSON.stringify([localStorage, sessionStorage]) !== beforeStorage;
    }
    rec.externalResources = performance
      .getEntriesByType("resource")
      .filter(
        (e) =>
          e.name.startsWith("http") &&
          new URL(e.name).origin !== location.origin,
      ).length;
  } catch (e) {
    rec.issue = e.message;
  }
  await send("/__qa/result", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(rec),
  });
  let index = paths.indexOf(p) + 1,
    nextPhase = phase;
  if (index === paths.length) {
    if (phase === "wide" || privacy) {
      location.replace("/__qa/done");
      return;
    }
    index = 0;
    nextPhase = "wide";
    window.resizeTo(1350, 900);
    await delay(180);
  }
  location.replace(paths[index] + "?web05=" + nextPhase);
})();
