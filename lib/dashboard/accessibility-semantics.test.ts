import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

test("dashboard chapter children use an explicit h3 module heading without changing title classes", () => {
  const primitive = source("components/dashboard/DashboardPrimitives.tsx");
  const page = source("app/(es)/dashboard/page.tsx");
  const childModules = [
    "components/dashboard/VixModule.tsx",
    "components/dashboard/QuantRiskPanel.tsx",
    "components/dashboard/VixTermStructureModule.tsx",
    "components/dashboard/GldFlowPressureModule.tsx",
    "components/dashboard/BtcEtfFlowsModule.tsx",
  ];

  assert.match(primitive, /headingLevel: "h2" \| "h3"/);
  assert.match(primitive, /<Heading className=\{dashboardModuleTitleClassName\}>/);
  const overview = source("components/dashboard/DashboardSectionOverview.tsx");
  assert.match(overview, /<h2 id=\{id\}>\{title\}<\/h2>/);
  for (const id of ["market-participation-section", "vix-volatility-section", "capital-flows-section"]) {
    assert.ok(page.includes(`aria-labelledby="${id}"`), `missing section label: ${id}`);
    assert.ok(page.includes(`<DashboardSectionOverview id="${id}"`), `missing labelled heading: ${id}`);
  }

  for (const path of childModules) {
    assert.match(source(path), /<DashboardModuleHeading headingLevel="h3">/);
  }
});

test("standalone dashboard modules retain top-level h2 headings", () => {
  assert.match(source("components/dashboard/IntegratedRegimeModule.tsx"), /<h2 className=\{dashboardModuleTitleClassName\}>/);
  assert.match(source("components/dashboard/DashboardReadingGuide.tsx"), /<h2 id=/);
});
