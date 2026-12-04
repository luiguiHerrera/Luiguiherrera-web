import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { getQuestionsForMode } from "../../lib/diagnostic/questions.ts";
import { scoreDiagnostic } from "../../lib/diagnostic/scoring.ts";
import { diagnosticSummaryText } from "../../lib/diagnostic/summary.ts";

// WEB-05 chose the first available option at every step of the adaptive quick diagnostic.
const [, , locale, path] = process.argv;
assert.ok(["es", "en"].includes(locale) && path, "Expected <es|en> <downloaded TXT>");
const answers = {};
for (let index = 0; ; index++) {
  const question = getQuestionsForMode("quick", answers)[index];
  if (!question) break;
  const first = question.options[0].id;
  answers[question.id] = question.multi ? [first] : first;
}
const expected = Buffer.from(diagnosticSummaryText(scoreDiagnostic(answers, "quick", locale), locale), "utf8");
const downloaded = readFileSync(path);
assert.ok(downloaded.equals(expected), "Downloaded bytes differ from the synthetic reference");
console.log(JSON.stringify({
  locale, answers: Object.keys(answers).length, bytes: downloaded.length,
  sha256: createHash("sha256").update(downloaded).digest("hex"),
}));
