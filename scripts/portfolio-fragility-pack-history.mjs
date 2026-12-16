import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { parseHistoryCsv } from "../lib/portfolio-fragility/demo-data.ts";
import { HISTORY_BUNDLE_FORMAT } from "../lib/portfolio-fragility/history-bundle.ts";

const [source, output] = process.argv.slice(2);
assert.ok(source && output, "Usage: node scripts/portfolio-fragility-pack-history.mjs <validated local CSV> <pack.json>");
const csv = await readFile(source, "utf8");
parseHistoryCsv(csv);
await writeFile(output, JSON.stringify({format:HISTORY_BUNDLE_FORMAT,csv}) + "\n", {flag:"wx"});
