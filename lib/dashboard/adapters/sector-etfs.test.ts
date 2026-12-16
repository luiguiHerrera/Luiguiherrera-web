import { sessionDates } from "../../research/mcclellan-core.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createDailySectorCache, loadSectorEtfsData } from "./sector-etfs.ts";
import { SECTOR_ETFS, parseAlphaVantagePrices, type AlphaVantageDailyResponse } from "./sector-data-core.ts";

function providerPayload(symbol: string) {
  return {
    "Meta Data": { "2. Symbol": symbol },
    "Time Series (Daily)": Object.fromEntries(sessionDates("2026-03-01", "2026-08-28").slice(-100).reverse().map((date: string, index: number) => {
      return [date, { "4. close": String(200 + SECTOR_ETFS.findIndex((etf) => etf.symbol === symbol) * 5 - index * 0.4) }];
    })),
  };
}

test("one real provider response per governed symbol produces full coverage", async () => {
  const requested: string[] = [];
  const result = await loadSectorEtfsData({
    apiKey: "test-key",
    now: Date.UTC(2026, 7, 31),
    sleep: async () => {},
    fetcher: async (input, init) => {
      assert.equal(init?.cache, "no-store");
      assert.equal(init?.next, undefined);
      const symbol = new URL(String(input)).searchParams.get("symbol") ?? "";
      requested.push(symbol);
      return new Response(JSON.stringify(providerPayload(symbol)), { status: 200 });
    },
  });
  assert.deepEqual(requested, SECTOR_ETFS.map((etf) => etf.symbol));
  assert.equal(result.rotation?.sectors.length, 11);
  assert.equal(result.module.dataStatus, "automated");
});

test("provider failure returns unavailable and never returns a synthetic ranking", async () => {
  const result = await loadSectorEtfsData({
    apiKey: "test-key",
    sleep: async () => {},
    fetcher: async () => new Response(JSON.stringify({ Information: "rate limit" }), { status: 200 }),
  });
  assert.equal(result.rotation, null);
  assert.equal(result.module.dataStatus, "unavailable");
  assert.equal(result.module.observedData.length, 0);
});

test("daily cache shares one canonical snapshot within the refresh window", async () => {
  let calls = 0;
  let clock = 1000;
  const getSnapshot = createDailySectorCache(async () => {
    calls += 1;
    return loadSectorEtfsData({ apiKey: "", now: clock });
  }, () => clock);
  await Promise.all([getSnapshot(), getSnapshot(), getSnapshot()]);
  assert.equal(calls, 1);
  await getSnapshot();
  assert.equal(calls, 1);
  clock += 24 * 60 * 60 * 1000 + 1;
  await getSnapshot();
  assert.equal(calls, 2);
});

test("failed sector loads coalesce in flight and retry after recovery", async () => {
  let calls = 0;
  const read = createDailySectorCache(async () => {
    calls++;
    if (calls === 1) throw new Error("temporary provider failure");
    return loadSectorEtfsData({ apiKey: "" });
  }, () => 1000);
  const first = read(), concurrent = read();
  assert.equal(first, concurrent);
  await assert.rejects(first, /temporary provider failure/);
  await assert.rejects(concurrent, /temporary provider failure/);
  await read();
  assert.equal(calls, 2);
});

test("a failed older generation cannot evict the newer sector cache", async () => {
  let clock = 0, calls = 0;
  let rejectFirst!: (reason: Error) => void;
  const read = createDailySectorCache(() => {
    calls++;
    return calls === 1 ? new Promise((_, reject) => { rejectFirst = reject; }) : loadSectorEtfsData({ apiKey: "" });
  }, () => clock);
  const first = read();
  const rejected = assert.rejects(first, /older failure/);
  clock += 86_400_001;
  const newer = await read();
  rejectFirst(new Error("older failure"));
  await rejected;
  assert.equal(await read(), newer);
  assert.equal(calls, 2);
});

test("production adapter contains no synthetic sector-history generator", () => {
  const adapter = readFileSync(new URL("./sector-etfs.ts", import.meta.url), "utf8");
  const core = readFileSync(new URL("./sector-data-core.ts", import.meta.url), "utf8");
  const manual = readFileSync(new URL("../manual-data.ts", import.meta.url), "utf8");
  for (const source of [adapter, core, manual]) {
    assert.doesNotMatch(source, /demo252d|Math\.sin\(day \/ 9\)|XLU \+1\.2%/);
  }
});

test("binds symbol, price field and each closed session before admitting a sector basket", async () => {
  for (const defect of ["wrong symbol", "gap", "late", "intraday", "unexpected adjusted field"]) {
    const now = Date.parse("2026-08-31T14:30:00Z");
    const result = await loadSectorEtfsData({ apiKey:"test", now, sleep:async () => {}, fetcher:async input => {
      const symbol = new URL(String(input)).searchParams.get("symbol")!;
      const body = providerPayload(symbol);
      if (symbol === "XLK") {
        if (defect === "wrong symbol") body["Meta Data"]["2. Symbol"] = "XLF";
        if (defect === "gap") delete body["Time Series (Daily)"]["2026-08-26"];
        if (defect === "late") delete body["Time Series (Daily)"]["2026-08-28"];
        if (defect === "intraday") body["Time Series (Daily)"]["2026-08-31"] = {"4. close":"1500"};
        if (defect === "unexpected adjusted field") Object.assign(body["Time Series (Daily)"]["2026-08-28"], {"5. adjusted close":"1500"});
      }
      return Response.json(body);
    }});
    if (defect === "intraday" || defect === "unexpected adjusted field") {
      const xlk = result.rotation?.sectors.find(s => s.etfTicker === "XLK");
      assert.equal(xlk?.lastUpdated, "2026-08-28"); assert.equal(xlk?.latestClose, 200);
    } else assert.equal(result.rotation, null, defect);
  }
});

test("malformed calendar dates and null close rows do not throw or masquerade as shorter usable history", async () => {
  for (const [date, value] of [["2026-99-31", {"4. close":"25.0"}], ["2026-02-30", {"4. close":"25.0"}], ["2026-08-28", null]]) {
    const rows = { [String(date)]: value };
    assert.deepEqual(parseAlphaVantagePrices({"Time Series (Daily)": rows} as AlphaVantageDailyResponse), []);
    const result = await loadSectorEtfsData({ apiKey:"test", now:Date.UTC(2026,7,31), sleep:async () => {}, fetcher:async () => {
      const body = providerPayload("XLK");
      Object.assign(body["Time Series (Daily)"], rows);
      return Response.json(body);
    }});
    assert.equal(result.module.dataStatus, "unavailable");
    assert.equal(result.rotation, null);
  }
  const badFirst = await loadSectorEtfsData({ apiKey:"test", now:Date.UTC(2026,7,31), sleep:async () => {}, fetcher:async () => {
    const body = providerPayload("XLK");
    const oldest = Object.keys(body["Time Series (Daily)"]).sort()[0];
    Object.assign(body["Time Series (Daily)"][oldest], {"4. close":null});
    return Response.json(body);
  }});
  assert.equal(badFirst.module.dataStatus,"unavailable");
});

test("diagnostic source distinguishes classified transport errors from defects and Next control signals", async () => {
  const reset = new TypeError("fetch failed", {cause: {code: "ECONNRESET"}});
  const options = {apiKey: "test-key", now: Date.UTC(2026, 7, 31), sleep: async () => {}};
  const unavailable = await loadSectorEtfsData({...options, fetcher: async () => {throw reset;}});
  assert.equal(unavailable.rotation, null);
  assert.equal(unavailable.module.dataStatus, "unavailable");
  for (const error of [
    new TypeError("bad argument"),
    new TypeError("fetch failed", {cause: {code: "UNKNOWN_TEST_ERROR"}}),
    Object.assign(new Error("redirect"), {digest: "NEXT_REDIRECT;replace;/offline;307;"}),
    Object.assign(new Error("timeout"), {name: "TimeoutError", digest: "DYNAMIC_SERVER_USAGE"}),
  ]) {
    await assert.rejects(loadSectorEtfsData({...options, fetcher: async () => {throw error;}}), actual => actual === error);
  }
});
