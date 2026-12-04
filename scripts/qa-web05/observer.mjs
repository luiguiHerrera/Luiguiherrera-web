// Local test infrastructure. Both ends are bound to IPv4 loopback.
import http from "node:http";
import { appendFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const [upstreamPort, observerPort, outputFile] = process.argv.slice(2);
const validPort = (value) =>
  /^\d+$/.test(value || "") && +value > 0 && +value < 65536;
if (
  !validPort(upstreamPort) ||
  !validPort(observerPort) ||
  upstreamPort === observerPort ||
  !outputFile
) {
  throw Error(
    "Usage: node scripts/qa-web05/observer.mjs <preview-port> <observer-port> <receipt.jsonl>",
  );
}
const origin = "http://127.0.0.1:" + observerPort;
const output = resolve(outputFile);
const sample = await readFile(
  new URL("../../public/pfl/IBKR-SYNTHETIC.csv", import.meta.url),
  "utf8",
);
const driver = await readFile(new URL("./browser.js", import.meta.url), "utf8");
const fixture = JSON.stringify(
  sample.replaceAll("SYNTHETIC-DEMO", "SYNTHETIC-WEB05QA7317"),
);
const source = driver.replace(
  /["']__WEB05_BROKER_FIXTURE__["']/,
  () => fixture,
);
const marker = /WEB05QA7317|731748/;

const server = http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== new URL(origin).host) {
      res.writeHead(400).end();
      return;
    }
    const url = new URL(req.url, origin);
    if (url.origin !== origin) {
      res.writeHead(400).end();
      return;
    }
    if (url.pathname === "/__qa/start") {
      res
        .writeHead(200, { "content-type": "text/html;charset=utf-8" })
        .end(
          "<title>WEB-05</title><h1>Prueba local WEB-05</h1>" +
            "<button onclick=\"window.open('/?web05=small','web05qa','popup,width=390,height=844')\">Iniciar prueba local</button>",
        );
      return;
    }
    if (url.pathname === "/__qa/driver.js") {
      res
        .writeHead(200, { "content-type": "application/javascript" })
        .end(source);
      return;
    }
    if (url.pathname === "/__qa/done") {
      res.end("WEB-05 · Pruebas locales terminadas");
      return;
    }
    if (
      url.pathname === "/__qa/result" &&
      req.method === "POST" &&
      req.headers.origin === origin
    ) {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 10_000) {
          res.writeHead(413).end();
          return;
        }
      }
      const receipt = JSON.parse(body);
      if (!["Chromium", "Firefox", "WebKit"].includes(receipt.engine)) {
        res.writeHead(400).end();
        return;
      }
      await appendFile(output, JSON.stringify(receipt) + "\n");
      res.writeHead(204).end();
      return;
    }
    const marked =
      marker.test(req.url) || marker.test(JSON.stringify(req.headers));
    if (marked || !["GET", "HEAD"].includes(req.method)) {
      // Only indicators are retained, even for an unexpected request.
      await appendFile(
        output,
        JSON.stringify({
          unexpectedRequest: true,
          marked,
          method: req.method,
        }) + "\n",
      );
      res.writeHead(405).end();
      return;
    }
    if (
      url.pathname.startsWith("/api/cron/") ||
      url.pathname.startsWith("/api/operations/")
    ) {
      res.writeHead(403).end();
      return;
    }
    const instrument = url.searchParams.has("web05");
    url.searchParams.delete("web05");
    const headers = {
      accept: req.headers.accept || "*/*",
      "accept-encoding": "identity",
    };
    // Preserve Next's routing contract for legitimate page and segment prefetches.
    for (const key of ["rsc", "next-url", "next-router-prefetch", "next-router-state-tree", "next-router-segment-prefetch"]) {
      if (req.headers[key]) headers[key] = req.headers[key];
    }
    const upstream = http.request(
      {
        hostname: "127.0.0.1",
        port: upstreamPort,
        method: req.method,
        path: url.pathname + url.search,
        headers,
      },
      (response) => {
        if (
          !instrument ||
          !String(response.headers["content-type"]).includes("text/html")
        ) {
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
          return;
        }
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          const headers = { ...response.headers, "cache-control": "no-store" };
          delete headers["content-length"];
          delete headers.etag;
          delete headers["transfer-encoding"];
          const html = Buffer.concat(chunks).toString("utf8");
          res
            .writeHead(response.statusCode, headers)
            .end(
              html.replace(
                "<head>",
                '<head><script src="/__qa/driver.js"></script>',
              ),
            );
        });
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    upstream.end();
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
server.listen(Number(observerPort), "127.0.0.1", () =>
  console.log(origin + "/__qa/start"),
);
