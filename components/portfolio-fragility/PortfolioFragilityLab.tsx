"use client";

import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { HISTORICAL_REPLAY_WINDOWS, isIsoDate, unavailable, type Unavailable, type ReplayWindowId } from "@/lib/portfolio-fragility/engine";
import { analyzePortfolioForDisplay, experimentResult, historyEvidence, largestPositions, replayForDisplay, scenarioResult } from "@/lib/portfolio-fragility/analysis-view";
import { buildDemoHistory, HistoryImportError, MAX_HISTORY_BYTES } from "@/lib/portfolio-fragility/demo-data";
import { createFormatters, type Locale } from "@/lib/portfolio-fragility/format";
import { activeHistory, hasUnanalyzedChanges, initialSession, scenarioMultipliers, scenarioValues, sessionReducer } from "@/lib/portfolio-fragility/session";
import { type PortfolioDraft, type PortfolioPreview } from "@/lib/portfolio-fragility/holdings-input";
import { absoluteUrl, getSeoRoute } from "@/lib/seo/site";
import { p0Copy, type P0Copy } from "./copy";
import { CANDIDATE_SHA256, CONFORMANCE_SHA256, type ExportContext } from "@/lib/portfolio-fragility/export-csv";
import { OBSERVED_METRICS_VERSION } from "@/lib/portfolio-fragility/observed-metrics";
import { ExportScope, visualText } from "./LabVisuals";
import { Behaviour, Comparisons, Composition, DirectStressVisual, Evidence, Matrix, ObservedPath, PairedWeights, ReviewTable, RiskBreakdown } from "./LabModules";
import type { HistoryObservation } from "@/lib/portfolio-fragility/engine";
import type { PublicSeriesSource, SeriesIdentities } from "@/lib/portfolio-fragility/history-admission";
import type { EntryMode } from "@/lib/portfolio-fragility/intake";
import { evidenceAtCutoff, matchingRows, readHistoricalFile, unambiguousLinks, incompatibleNativeSource } from "@/lib/portfolio-fragility/history-admission";
import { addNominalCash } from "@/lib/portfolio-fragility/nominal-cash";
import { PublicHistoryPack } from "./PublicHistoryPack";
import type { HistoryDataset } from "@/lib/portfolio-fragility/session";
import { historicalCurrencyIssue, publicListingMatch, publicVintageEligible } from "@/lib/portfolio-fragility/history-admission";
import { offerPortfolioHorizon, replayWithNominalCash } from "@/lib/portfolio-fragility/history-scope";
import { historySourceOptions, mergeHistorySources, mixedHistoryNature, registryCoverage, registryPositionMatch, removeHistorySource, selectHistorySource } from "@/lib/portfolio-fragility/history-registry";
import { HistoryRegistryPanel } from "./HistoryRegistryPanel";
import { HistorySeriesImport } from "./HistorySeriesImport";
import { collectLocalSeries, SeriesInputError, type SeriesEntry } from "@/lib/portfolio-fragility/history-series";
import { nominalSelection, positionIdentity } from "./HistoryMapping";
import { entryLabels, PortfolioIntake, type IntakeSource } from "./PortfolioIntake";
import { SourceReceipt } from "./SourceReceipt";
import { AccountPerformance } from "./AccountPerformance";
import type { AccountEvidence } from "@/lib/portfolio-fragility/account-performance";
import styles from "./LabVisuals.module.css";

const modules = [
  ["first-insight", "capital"], ["history-import", "behavior"], ["risk", "risk"], ["stress", "stress"],
  ["what-if", "experiment"], ["replay", "replay"],
] as const;
type Module = (typeof modules)[number][0] | "premortem";
function value<T>(metric?: { status: "OK"; value: T } | Unavailable | null) {
  return metric?.status === "OK" ? metric.value : null;
}

const card = "min-w-0 rounded-md border border-line bg-white/85 p-4";
const button = "inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-petrol bg-petrol px-4 py-2 text-sm font-semibold text-white hover:bg-panel hover:text-petrol focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol disabled:cursor-not-allowed disabled:opacity-45";
const field = "min-h-11 min-w-0 w-full rounded border border-line bg-white px-3 py-2 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-petrol";
const details = "mt-3 text-sm leading-6 text-muted [&_summary]:min-h-11 [&_summary]:cursor-pointer [&_summary]:py-2 [&_summary]:font-semibold";

function automaticLinks(origin:IntakeSource | null, assets:readonly string[], rows:readonly HistoryObservation[], series:SeriesIdentities) {
  if (!origin) return new Map<string,string>();
  return unambiguousLinks(assets.map(asset=>[asset,origin.instruments?.find(i=>i.asset===asset)?.identity ?? positionIdentity(asset,origin.identities)]), rows,series);
}

function compactOrigin(origin: IntakeSource | null) {
  if (!origin) return undefined;
  const {rows, ...record}=origin;
  const counts:Record<string,number>={};
  for (const row of rows ?? []) counts[row.status]=(counts[row.status]??0)+1;
  return {...record,row_counts:counts};
}

function Section({ id, title, children, hidden, deferred, exportContext,locale }: {
  id: string; title: string; locale: Locale; children: React.ReactNode; hidden?: boolean; deferred?: boolean; exportContext?: ExportContext;
}) {
  return <section id={id} hidden={hidden} aria-labelledby={`${id}-title`} className="min-w-0 scroll-mt-24 border-t border-line py-8"><h2 id={`${id}-title`} tabIndex={-1} className={styles.sectionHeading + " scroll-mt-24 text-3xl text-ink focus:outline-petrol lg:scroll-mt-36"}>{title}</h2><div className="mt-5 space-y-4">{!deferred && <ExportScope.Provider value={exportContext ?? null}>{children}
    {(exportContext?.historyOrigin==="PUBLIC_PROVIDER" || exportContext?.historyOrigin==="PUBLIC_AND_USER_LOCAL") && <ProviderAttribution context={exportContext} locale={locale}/>}
    {exportContext?.seriesEvidence != null && <details className={details} data-pfl-series-evidence><summary>{locale==="es"?"Corte y procedencia de las series":"Cutoff and series provenance"}</summary>
      <p>{locale==="es"?"Fecha efectiva":"Effective date"} · {exportContext.analysisDate}</p>
      {(exportContext.historyOrigin==="USER_DECLARED_LOCAL_SERIES" || exportContext.historyOrigin==="PUBLIC_AND_USER_LOCAL") && <p>{locale==="es"?"El archivo local conserva las declaraciones de quien lo aporta. La huella identifica sus bytes. Una adquisición posterior puede incorporar revisiones.":"Local files retain the contributor’s declarations. The digest identifies the file bytes. A later acquisition may include revisions."}</p>}
      <pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(exportContext.seriesEvidence,null,2)}</pre>
    </details>}</ExportScope.Provider>}</div></section>;
}
function ProviderAttribution({context,locale}:{context:ExportContext;locale:Locale}) {
  const evidence=context.seriesEvidence as {public_source?:PublicSeriesSource;public_listings?:string[]};
  const source=evidence.public_source;
  if (!source) return null;
  return <p className="text-sm" data-pfl-provider-credit>{locale==="es"?"Índices de retorno total de ":"Total-return indices by "}{source.publisher} · {source.edition}
    {" · "}<a href={source.license} rel="noreferrer" className="underline">{locale==="es"?"Licencia":"License"}</a>
    {evidence.public_listings?.map(id=><span key={id}>{" · "}<a className="underline" rel="noreferrer" href={"https://etfiq.com/funds/"+id.toLowerCase()}>{id}</a></span>)}</p>;
}
function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className={card}><p className="text-xs font-semibold text-muted">{label}</p><p className="mt-2 break-words text-2xl font-semibold text-ink">{value}</p>{detail && <p className="mt-2 text-sm leading-6 text-muted">{detail}</p>}</div>;
}
function reasonCopy(reason: Unavailable | null | undefined, t: P0Copy, supplied: boolean) {
  if (reason?.observed.source_issue === "MIXED_SYNTHETIC_AND_MARKET") return t.mixedHistory;
  if (reason?.observed.source_issue === "INCOMPATIBLE_RETURN_CONVENTION") return t.returnConvention;
  if (reason?.observed.source_issue === "LOCAL_ACQUISITION_AFTER_CUTOFF") return t.localVintage;
  if (reason?.observed.source_issue === "AMBIGUOUS_SPOT_OR_LISTED_PRODUCT") return t.spotIdentity;
  if (reason?.observed.source_issue === "VINTAGE_AFTER_CUTOFF") return t.publicVintage;
  if (reason?.observed.source_issue === "NATIVE_ADJUSTED_LEVEL") return t.price;
  if (reason?.observed.frequency_issue === "UNEXPECTED_SESSION") return t.unexpectedSession + " " + t.annualizationUnavailable;
  if (reason?.observed.frequency_issue === "MISSING_SESSION") return t.missingSession + " " + t.annualizationUnavailable;
  if (reason?.observed.frequency_issue) return t.annualizationUnavailable;
  if (reason?.observed.inception_metadata_conflict) return t.invalidCsv.inception;
  if (reason?.reason_code === "MISSING_EPISODE_COVERAGE" && "first_complete_case_date" in reason.observed) return t.replayBoundary;
  switch (reason?.reason_code) {
    case "MISSING_EPISODE_COVERAGE": return supplied ? t.missing : t.noHistory;
    case "INVALID_INPUT": return t.invalidHistory;
    case "FX_UNAVAILABLE": return t.fx;
    case "UNADJUSTED_PRICE": case "UNAVAILABLE_PRICE_ONLY": return t.price;
    case "INSUFFICIENT_OBSERVATIONS": return t.insufficient;
    case "INSUFFICIENT_HOLDINGS": return t.few;
    case "DEGENERATE_CORRELATION": case "ZERO_PORTFOLIO_VOLATILITY": return t.degenerate;
    case "GAPPED_SERIES": return t.gapReplay;
    case "ASSET_NOT_EXIST": return t.inception;
    case "INVALID_COUNTERFACTUAL": return t.invalidExperiment;
    default: return t.noHistory;
  }
}
function Limitation({ reason, t, supplied }: { reason?: Unavailable | null; t: P0Copy; supplied: boolean }) {
  const unknownInception = reason?.observed.unknown_inception_asset_ids;
  return <div className="rounded border border-brass/40 bg-[#f8f3e9] p-4 text-sm leading-6 text-muted"><p>{reasonCopy(reason, t, supplied)}</p>
    {Array.isArray(unknownInception) && unknownInception.length > 0 && <p>{t.unknownInception} · {unknownInception.join(" · ")}</p>}
    {reason && <details className={details}><summary>{t.technical}</summary><p className="break-words font-mono text-xs">{reason.reason_code}</p><p className="break-words">{reason.affected_asset_ids.join(" · ")}</p>{Array.isArray(reason.observed.missing_dates) && <p>{reason.observed.missing_dates.join(", ")}</p>}</details>}</div>;
}

function Normalization({ preview, t, f }: { preview: PortfolioPreview; t: P0Copy; f: ReturnType<typeof createFormatters> }) {
  return <div className="rounded border border-petrol/20 bg-[#eef5f2] p-4 text-sm leading-6 text-ink">
    <p><strong>{t.entered}: {f.precise(preview.enteredTotal)}{preview.draft.unit === "percentages" ? " %" : ""}</strong> · {t.unit}: {t[preview.draft.unit]}</p>
    <p className="mt-1">{preview.rescaled ? t.rescale : preview.draft.unit === "percentages" ? t.unitConversion : preview.draft.unit === "relative" ? t.relativeRule : t.noRescale}</p>
    {preview.draft.unit === "relative" && preview.rescaled && <p>{t.relativeRule}</p>}
    {preview.engineNormalization && <p>{t.normalizationRecorded}</p>}
    <p className="mt-1"><strong>{t.finalTotal}: {f.precisePct(preview.normalizedTotal)}</strong></p>
  </div>;
}

function focusTarget(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: "start", behavior: "instant" });
}

export function PortfolioFragilityLab({ locale: initialLocale }: { locale: Locale }) {
  const pathname = usePathname();
  const locale: Locale = pathname === "/fragilidad-de-portafolio" ? "es" : pathname === "/en/portfolio-fragility" ? "en" : initialLocale;
  const t = p0Copy[locale]; const v = visualText[locale]; const f = useMemo(() => createFormatters(locale), [locale]);
  const [state, dispatch] = useReducer(sessionReducer, initialLocale, initialSession);
  const readToken = useRef(0);
  const fileReader = useRef<FileReader | null>(null);
  const [module, setModule] = useState<Module>("first-insight");
  const [visited, setVisited] = useState<ReadonlySet<Module>>(() => new Set(["first-insight"]));
  const [notes, setNotes] = useState(["", "", "", ""]);
  const [entryMode, setEntryMode] = useState<EntryMode | null>(null);
  const [intakeVisited, setIntakeVisited] = useState<ReadonlySet<"broker" | "manual">>(() => new Set());
  const [intakeRevision, setIntakeRevision] = useState(0);
  const [intakeDirty, setIntakeDirty] = useState(false);
  const [snapshotPending,setSnapshotPending]=useState(false);
  const [reviewedPerformance, setReviewedPerformance] = useState<AccountEvidence | null>(null);
  const [performance, setPerformance] = useState<AccountEvidence | null>(null);
  const [reviewedOrigin, setReviewedOrigin] = useState<IntakeSource | null>(null);
  const [portfolioOrigin, setPortfolioOrigin] = useState<IntakeSource | null>(null);
  const [cutoff,setCutoff] = useState("");
  const [weightsCurrency,setWeightsCurrency]=useState("");
  const [seriesFormRevision,setSeriesFormRevision]=useState(0);
  const [links,setLinks] = useState<ReadonlyMap<string,string>>(()=>new Map());
  const [draftLinks,setDraftLinks] = useState<ReadonlyMap<string,string>>(()=>new Map());
  const linksConfirmed = links.size > 0 && links.size === draftLinks.size && [...links].every(([id,key])=>draftLinks.get(id)===key);
  const [windowChoice,setWindowChoice]=useState<string|null>(null);
  const weightsDraft = useRef<PortfolioDraft>(state.draft);
  const nextFocus = useRef<string | null>(null);

  // Move focus when the new panel is committed, before the next interaction can begin.
  useLayoutEffect(() => {
    const target = nextFocus.current;
    if (!target) return;
    nextFocus.current = null;
    const element = target === "pfl-preview-title"
      ? document.getElementById("pfl-input-errors") ?? document.getElementById(target)
      : document.getElementById(target);
    focusTarget(element);
    if (target === "pfl-portfolio" && !element) focusTarget(document.getElementById("pfl-entry-modes"));
  });

  // These two pages have different root layouts. Switch this same bilingual tool in place,
  // using Next's native History API integration. Only a static route is written, never user data.
  useEffect(() => {
    const paths = ["/en/portfolio-fragility", "/fragilidad-de-portafolio"];
    const switchLanguage = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || !paths.includes(location.pathname) || !paths.includes(url.pathname) || url.pathname === location.pathname) return;
      event.preventDefault(); event.stopImmediatePropagation(); window.history.pushState(null, "", url.pathname);
    };
    document.addEventListener("click", switchLanguage, true);
    return () => document.removeEventListener("click", switchLanguage, true);
  }, []);
  useEffect(() => {
    if (pathname !== "/fragilidad-de-portafolio" && pathname !== "/en/portfolio-fragility") return;
    const page = getSeoRoute(pathname);
    if (!page) return;
    // Native history keeps the portfolio in memory; it does not refresh Next's page metadata.
    document.documentElement.lang = locale;
    document.title = page.title;
    document.head.querySelector('link[rel="canonical"]')?.setAttribute("href", absoluteUrl(pathname));
    const socialTitle = page.socialTitle ?? page.title;
    const socialDescription = page.socialDescription ?? page.description;
    const values: Record<string, string> = {
      description: page.description,
      "og:title": socialTitle,
      "og:description": socialDescription,
      "og:url": absoluteUrl(pathname),
      "og:locale": locale === "es" ? "es_ES" : "en_US",
      "og:locale:alternate": locale === "es" ? "en_US" : "es_ES",
      "twitter:title": socialTitle,
      "twitter:description": socialDescription,
    };
    for (const [key, value] of Object.entries(values)) {
      const attribute = key.startsWith("og:") ? "property" : "name";
      document.head.querySelector(`meta[${attribute}="${key}"]`)?.setAttribute("content", value);
    }
  }, [locale, pathname]);

  const rawHistory = useMemo(() => activeHistory(state), [state.historyKind, state.importedHistory, state.demoHistory, state.portfolioSource]); // eslint-disable-line react-hooks/exhaustive-deps
  const allIds=useMemo(()=>state.committed?.holdings.filter(row=>row.rawWeight>0).map(row=>row.assetId) ?? [],[state.committed]);
  const dataset = state.historyKind === "local" ? state.importedHistory : null;
  const entries = useMemo(()=>historySourceOptions(dataset), [dataset]);
  const activeBySeries = useMemo(()=>new Map(entries.filter(item=>item.active).map(item=>[item.asset,item])), [entries]);
  const sourceKeys = useMemo(()=>[...activeBySeries.keys()], [activeBySeries]);
  const receipt = dataset?.receipt;
  const pack = entries.find(item=>item.publicSource)?.publicSource;
  const reportingCurrency=portfolioOrigin?.reporting_currency || (state.portfolioSource==="demo" ? "" : weightsCurrency);
  const linkedCurrencies=new Set([...links.values()].map(key=>activeBySeries.get(key)?.rows[0].currency).filter((c):c is string=>!!c));
  const positionCurrency=reportingCurrency || (linkedCurrencies.size===1?[...linkedCurrencies][0]:"");
  const positions = useMemo(()=>new Map(allIds.map(asset=>[asset, portfolioOrigin?.instruments?.find(i=>i.asset===asset)?.identity ??
    positionIdentity(asset,portfolioOrigin?.identities ?? [])])),[allIds,portfolioOrigin]);
  const selectable = useMemo(()=>{
    const result = new Map<string,Set<string>>();
    for (const [asset,position] of positions) {
      result.set(asset,new Set([...activeBySeries].filter(([,entry])=>registryPositionMatch(asset,position,entry)).map(([key])=>key)));
    }
    return result;
  },[positions,activeBySeries]);
  const matches = useMemo(()=>new Map([...links].filter(([asset,key])=>selectable.get(asset)?.has(key))),[links,selectable]);
  const selectedEntries = useMemo(()=>[...new Set(matches.values())].map(key=>activeBySeries.get(key)!),[matches,activeBySeries]);
  const publicSource = selectedEntries.find(entry=>entry.publicSource)?.publicSource;
  const hasPrivate = selectedEntries.some(entry=>!entry.publicSource || !!entry.identity.fx);
  const today=new Date().toISOString().slice(0,10);
  const maxCutoff=portfolioOrigin?.date && portfolioOrigin.date<today ? portfolioOrigin.date : today;
  const analysisDate=cutoff>maxCutoff ? maxCutoff : cutoff;
  const packVintageBlocked = !!pack && !publicVintageEligible(pack,analysisDate);
  const blockedVintage = selectedEntries.some(entry=>entry.publicSource && !publicVintageEligible(entry.publicSource,analysisDate));
  const localVintages = useMemo(()=>{
    const local=selectedEntries.filter(entry=>!entry.publicSource || !!entry.identity.fx);
    return {blocked:new Map(local.filter(entry=>entry.acquiredDate && entry.acquiredDate>analysisDate).map(entry=>[entry.asset,entry.acquiredDate!])),
      unknown:local.filter(entry=>!entry.acquiredDate).map(entry=>entry.asset)};
  },[selectedEntries,analysisDate]);
  const selectedHistory = useMemo(()=>evidenceAtCutoff(dataset ? rawHistory.filter(row=>selectedEntries.some(e=>e.asset===row.assetId)) : rawHistory,analysisDate),
    [rawHistory,selectedEntries,dataset,analysisDate]);
  const admission = useMemo(()=>{
    const failures = new Map<string,Unavailable>();
    for (const [asset,key] of matches) {
      const entry=activeBySeries.get(key)!;
      const row=entry.rows[0];
      if (entry.publicSource && !publicVintageEligible(entry.publicSource,analysisDate)) {
        failures.set(asset,unavailable("INVALID_INPUT","Public edition acquired after cutoff.",[asset],{},{source_issue:"VINTAGE_AFTER_CUTOFF"}));
      } else if (localVintages.blocked.has(key)) {
        failures.set(asset,unavailable("INVALID_INPUT","Source acquired after cutoff.",[asset],{},{source_issue:"LOCAL_ACQUISITION_AFTER_CUTOFF"}));
      } else {
        const listing=entry.publicSource && !entry.identity.quote_currency ? {...entry.identity,quote_currency:row.currency} : entry.identity;
        const fx=historicalCurrencyIssue(positions.get(asset),{...row,assetId:asset},listing,reportingCurrency);
        const issue=incompatibleNativeSource({...row,assetId:asset},positions.get(asset),entry.identity,key);
        if (row.returnBasis!=="TOTAL_RETURN") failures.set(asset,unavailable(row.returnBasis==="UNADJUSTED_PRICE"?"UNADJUSTED_PRICE":"UNAVAILABLE_PRICE_ONLY","Total return levels are required.",[asset]));
        else if (fx) failures.set(asset,unavailable("FX_UNAVAILABLE","Historical currency evidence is incomplete.",[asset],{},{source_issue:fx}));
        else if (issue) failures.set(asset,unavailable(issue==="NATIVE_ADJUSTED_LEVEL"?"UNAVAILABLE_PRICE_ONLY":"INVALID_INPUT",
          "Source cannot be admitted.",[asset],{},issue==="UNQUALIFIED_SPOT_GRID"?{frequency_issue:issue}:{source_issue:issue}));
      }
    }
    return failures;
  },[matches,activeBySeries,positions,analysisDate,localVintages,reportingCurrency]);
  const mappedHistory=useMemo(()=>{
    if (!dataset) return selectedHistory.eligible;
    const valid=new Map([...matches].filter(([asset])=>!admission.has(asset)));
    const mapped=matchingRows(selectedHistory.eligible,valid);
    const cash="CASH."+positionCurrency;
    if (links.get(cash)!==nominalSelection) return mapped;
    return addNominalCash(mapped,allIds.filter(id=>id!==cash),cash,positionCurrency,true);
  },[selectedHistory,dataset,matches,admission,positionCurrency,links,allIds]);
  const nominalCash="CASH."+positionCurrency;
  const nominal=links.get(nominalCash)===nominalSelection;
  const offeredWindow=useMemo(()=>dataset ? offerPortfolioHorizon(mappedHistory,allIds,nominal ? positionCurrency : undefined) : null,
    [dataset,mappedHistory,allIds,nominal,positionCurrency]);
  const windowKey=useMemo(()=>JSON.stringify([analysisDate,reportingCurrency,allIds,[...links].map(([asset,key])=>[asset,key,activeBySeries.get(key)?.id,activeBySeries.get(key)?.sha256])]),
    [analysisDate,reportingCurrency,allIds,links,activeBySeries]);
  const usingWindow=!!offeredWindow && !offeredWindow.mismatchedInside && windowChoice===windowKey;
  const history=usingWindow ? offeredWindow.rows : mappedHistory;
  const outputNature = useMemo(()=>{
    const ids=new Set(mappedHistory.map(row=>row.assetId));
    const inputEntries=[...matches].filter(([asset])=>ids.has(asset)).map(([,key])=>activeBySeries.get(key)!);
    return {synthetic:inputEntries.some(item=>item.synthetic),market:inputEntries.some(item=>!item.synthetic)};
  },[matches,activeBySeries,mappedHistory]);
  const reportingIssue = useMemo(()=>{
    const issue=admission.values().next().value;
    if (issue) return issue;
    if (dataset && ((outputNature.synthetic && outputNature.market) || mixedHistoryNature(history))) return unavailable("INVALID_INPUT","Synthetic and market histories cannot be combined.",allIds,{},{source_issue:"MIXED_SYNTHETIC_AND_MARKET"});
    return null;
  },[admission,dataset,history,allIds,outputNature]);
  const analysis = useMemo(() => {
    if (!state.committed) return null;
    const result = analyzePortfolioForDisplay(state.committed.holdings, reportingIssue ? [] : history);
    return reportingIssue && result.status === "OK" ? {...result,history:reportingIssue} : result;
  }, [state.committed, history, reportingIssue]);
  const n = analysis?.status === "OK" && analysis.normalization.status === "OK" ? analysis.normalization : null;
  const capital = analysis?.status === "OK" && analysis.concentration.status === "OK" ? analysis.concentration : null;
  const h = analysis?.status === "OK" ? analysis.history : null;
  const group = h?.status === "OK" && h.clustering.status === "OK" ? h.clustering : null;
  const covariance = h?.status === "OK" && h.covariance.status === "OK" ? h.covariance : null;
  const metrics = h?.status === "OK" && "volatility" in h.metrics ? h.metrics : null;
  const pairs = h?.status === "OK" && h.pairs.status === "OK" ? h.pairs : null;
  const drawdown = h?.status === "OK" && h.recovery.status === "OK" ? h.recovery : undefined;
  const volatility = value(metrics?.volatility);
  const ratio = value(metrics?.diversification);
  const evidence = useMemo(() => historyEvidence(analysis, history), [analysis, history]);
  const synthetic = outputNature.synthetic || state.portfolioSource === "demo" || !!portfolioOrigin?.synthetic || state.historyKind === "demo" || !!evidence?.synthetic || history.some((r) => /synthetic|sint[eé]tic/i.test(r.source + " " + r.provenance));
  const largest = n ? largestPositions(n.asset_ids, n.normalized_weights) : null;
  const stress = useMemo(() => n ? scenarioResult(n.asset_ids, n.normalized_weights, state.scenario, h) : null, [n, state.scenario, h]);
  const appliedExperiment = state.appliedExperiment;
  const experiment = useMemo(() => appliedExperiment
    ? experimentResult(analysis, appliedExperiment.operation, appliedExperiment.selected, appliedExperiment.target, state.scenario) : null,
  [analysis, appliedExperiment, state.scenario]);
  const pendingExperiment = !!appliedExperiment && (appliedExperiment.selected !== state.experiment.selected ||
    appliedExperiment.target !== state.experiment.target || appliedExperiment.operation !== state.experiment.operation);
  const replay = useMemo(() => {
    if (!state.committed || !state.requestedEpisode) return null;
    const window=HISTORICAL_REPLAY_WINDOWS[state.requestedEpisode];
    if (window.end>analysisDate) return unavailable("MISSING_EPISODE_COVERAGE","Replay ends after the effective analysis date.",allIds,window,{analysis_date:analysisDate});
    const rows=nominal ? replayWithNominalCash(mappedHistory,allIds,window,positionCurrency) : mappedHistory;
    return reportingIssue ?? replayForDisplay(state.committed.holdings,rows,state.requestedEpisode);
  },[state.committed,mappedHistory,state.requestedEpisode,reportingIssue,analysisDate,allIds,nominal,positionCurrency]);
  const historyFailure = h?.status === "UNAVAILABLE" ? h : h?.status === "OK" && h.clustering.status === "UNAVAILABLE" ? h.clustering : null;
  const scenarioValid = !!n && !!scenarioValues(state.scenarioDraft, n.asset_ids) && !!scenarioMultipliers(state.scenarioDraft, n.asset_ids);
  const pendingScenario = state.scenario.applied && (JSON.stringify(state.scenario.shocks) !== JSON.stringify(state.scenarioDraft.shocks) || JSON.stringify(state.scenario.positionMultipliers ?? {}) !== JSON.stringify(state.scenarioDraft.positionMultipliers ?? {}) || state.scenario.multiplier !== state.scenarioDraft.multiplier || state.scenario.lambda !== state.scenarioDraft.lambda);
  const coverage = useMemo(()=>{
    const rows=usingWindow && nominal && !mappedHistory.some(row=>row.assetId===nominalCash)
      ? [...mappedHistory,...history.filter(row=>row.assetId===nominalCash)] : mappedHistory;
    return registryCoverage(n?.asset_ids.map((asset,i)=>({asset,weight:n.normalized_weights[i]})) ?? [],rows.filter(r=>r.returnBasis==="TOTAL_RETURN"),h);
  },[n,mappedHistory,history,h,usingWindow,nominal,nominalCash]);
  const activeIds = new Set(n?.asset_ids ?? []); const loadedIds = [...new Set(history.map((r) => r.assetId))];
  const missingIds = [...activeIds].filter((id) => !loadedIds.includes(id)); const inactiveIds = loadedIds.filter((id) => !activeIds.has(id));
  const metadata = useMemo(() => {
    const series = new Map<string, typeof history[number]>();
    const coverage = new Map<string, { first:string; last:string; count:number }>();
    for (const row of history) {
      const current=coverage.get(row.assetId);
      if (current) { current.last=row.date; current.count++; }
      else { series.set(row.assetId,row); coverage.set(row.assetId,{first:row.date,last:row.date,count:1}); }
    }
    return [...series.values()].map(row => ({
      asset: row.assetId, currency: row.currency, return_basis: row.returnBasis, frequency: row.frequency ?? null,
      calendar: row.calendar ?? null, source: row.source, provenance: row.provenance,
      covered:coverage.get(row.assetId), source_series:dataset ? links.get(row.assetId) ?? null : row.assetId,
      reported_identity:receipt?.identities[links.get(row.assetId) ?? row.assetId] ?? null,
    }));
  }, [history,dataset,links,receipt]);
  const context = useMemo(() => {
    const composition = n?.asset_ids.map((asset, i) => ({ asset, weight: n.normalized_weights[i] }));
    const portfolioNature = state.portfolioSource === "demo" || portfolioOrigin?.synthetic ? "SYNTHETIC" : portfolioOrigin ? "USER_LOCAL" : "WEIGHTS_ONLY";
    const nature = synthetic ? "SYNTHETIC" : publicSource && hasPrivate ? "PUBLIC_AND_USER_LOCAL" : publicSource ? "PUBLIC_PROVIDER" : metadata.length ? "USER_LOCAL" : portfolioNature;
    const shocks = n && state.scenario.applied ? scenarioValues(state.scenario, n.asset_ids) : null;
    const multipliers = n && state.scenario.applied ? scenarioMultipliers(state.scenario, n.asset_ids) : null;
    const appliedStress = n && shocks && multipliers ? {
      shocks: Object.fromEntries(n.asset_ids.map((id, i) => [id, shocks[i]])),
      volatility_multipliers: Object.fromEntries(n.asset_ids.map((id, i) => [id, multipliers[i]])),
      convergence: state.scenario.lambda,
    } : undefined;
    const historyOrigin=state.historyKind==="demo" ? "SYNTHETIC_FIXTURE" : publicSource && hasPrivate ? "PUBLIC_AND_USER_LOCAL" : publicSource ? "PUBLIC_PROVIDER" : selectedEntries.length ? "USER_DECLARED_LOCAL_SERIES" : "NONE";
    const publicListings=publicSource ? selectedEntries.filter(entry=>entry.publicSource).map(entry=>entry.asset) : undefined;
    const documents=new Map<string,NonNullable<NonNullable<HistoryDataset["receipt"]>["inputs"]>[number]>();
    for (const entry of selectedEntries) for(const input of entry.inputs) {
      const key=JSON.stringify([input.sha256,input.fx?.sha256,input.providerId,input.importedUtc]);
      const retained=documents.get(key);
      if (retained) retained.assets.push(entry.asset);
      else documents.set(key,{...input,assets:[entry.asset]});
    }
    const sourceInputs=[...documents.values()];
    const digests=new Set(selectedEntries.flatMap(entry=>[entry.sha256,...entry.inputs.flatMap(input=>input.fx?.sha256 ? [input.fx.sha256] : [])]));
    const seriesEvidence={source_kind:historyOrigin,public_source:publicSource,public_listings:publicListings,
      attribution:publicListings?.map(id=>({publisher:publicSource!.publisher,edition:publicSource!.edition,url:"https://etfiq.com/funds/"+id.toLowerCase()})),
      local_import_utc:selectedEntries.map(entry=>entry.importedUtc).sort().at(-1) ?? null,
      local_vintage_excluded:Object.fromEntries(localVintages.blocked),local_acquisition_unknown:localVintages.unknown,
      local_file_sha256:digests.size===1?[...digests][0]:null,source_inputs:sourceInputs,latest_available:selectedHistory.latestAvailable,excluded_after_cutoff:selectedHistory.excluded,
      confirmed_links:Object.fromEntries(links),series:metadata, position_sources:[...matches].map(([asset,key])=>{
        const entry=activeBySeries.get(key)!;
        return {position:asset,series:key,provider:entry.source,identity:entry.identity,authorization:entry.license,
          sha256:entry.sha256,imported_utc:entry.importedUtc,acquired:entry.acquiredDate,
          denomination:entry.rows[0].currency,reporting_currency:reportingCurrency || evidence?.currency,
          return_basis:entry.rows[0].returnBasis,frequency:entry.rows[0].frequency,calendar:entry.rows[0].calendar,limitations:entry.limitations,
          admission_issue:admission.get(asset)?.reason_code??null};
      }),capital_coverage:coverage,selected_history_window:usingWindow ? {start:offeredWindow?.start,end:offeredWindow?.end,removed_boundary_valuations:offeredWindow?.excludedByAsset,scope:"BEHAVIOUR_RISK_AND_HYPOTHETICAL_PATH"} : null};
    const shared: Omit<ExportContext, "module"> = {
      analysisDate,historyOrigin,seriesEvidence,
      nature, portfolioNature, composition, valuation: compactOrigin(portfolioOrigin),
      currency: reportingCurrency || evidence?.currency, basis: evidence?.basis,
      frequency: [...new Set(metadata.map(row => row.frequency))],
      calendar: [...new Set(metadata.map(row => row.calendar))],
      provenance: metadata,
      estimation: evidence?.count ? { start: evidence.start, end: evidence.end, returns_used: evidence.count, annualization: 252,
        candidate_returns: evidence.candidateCount, excluded_returns: evidence.excludedCount, intervals: evidence.sample } : undefined,
      trajectory: evidence ? { start: evidence.pathStart, end: evidence.pathEnd, valuations: evidence.pathCount } : undefined,
      limitations: [...(portfolioNature==="SYNTHETIC" ? [publicSource?"SYNTHETIC_PORTFOLIO_WITH_PUBLIC_HISTORY":"SYNTHETIC_PORTFOLIO"] : []),
        ...(outputNature.synthetic || state.historyKind==="demo" ? ["SYNTHETIC_HISTORY"] : []),
        ...(selectedEntries.some(entry=>entry.identity.fx?.synthetic) ? ["SYNTHETIC_HISTORICAL_FX"] : []),
        ...(h?.status === "UNAVAILABLE" ? [h.reason_code] : h?.status === "OK" && h.covariance.status === "UNAVAILABLE" ? [h.covariance.reason_code] : []),
        ...(evidence?.lowSample ? ["LOW_SAMPLE"] : []),
        ...(portfolioOrigin?.limitations ?? []), ...(portfolioOrigin?.scope==="PARTIAL" ? ["PARTIAL_INCLUDED_CAPITAL_ONLY"] : []),
        ...(blockedVintage?["PUBLIC_EDITION_AFTER_ANALYSIS_CUTOFF"]:[]),
        ...(localVintages.blocked.size?["LOCAL_SOURCE_ACQUISITION_AFTER_CUTOFF"]:[]),
        ...(localVintages.unknown.length?["LOCAL_SOURCE_ACQUISITION_DATE_UNDECLARED"]:[]),
        ...(hasPrivate ? ["LOCAL_SERIES_AND_IDENTITIES_USER_DECLARED","FILE_DIGEST_IS_NOT_SOURCE_AUTHENTICATION"] : [])],
    };
    const reviewNature=reviewedOrigin?.synthetic ? "SYNTHETIC" : reviewedOrigin ? "USER_LOCAL" : "WEIGHTS_ONLY";
    const alternateWeights = experiment?.changed.status === "OK" ? experiment.changed.normalized_weights : null;
    return {
      review: { module: "NORMALIZATION", analysisDate:reviewedOrigin?.date, limitations:reviewedOrigin?.limitations, nature:reviewNature, portfolioNature:reviewNature, valuation: compactOrigin(reviewedOrigin), currency: reviewedOrigin?.reporting_currency, composition: state.preview?.rows.map(row => ({ asset: row.assetId, weight: row.normalized })) },
      capital: { module: "COMPOSITION", analysisDate:portfolioOrigin?.date ?? analysisDate, limitations:portfolioOrigin?.limitations, nature: portfolioNature, portfolioNature, composition, valuation: compactOrigin(portfolioOrigin), currency: reportingCurrency || undefined },
      history: { ...shared, module: "HISTORY" },
      risk: { ...shared, module: "RISK" },
      stress: { ...shared, module: "STRESS", hypothetical: true, stress: appliedStress },
      experiment: { ...shared, module: "EXPERIMENT", hypothetical: true, stress: appliedStress, experiment: appliedExperiment ? {
        ...appliedExperiment, target_weight: appliedExperiment.operation === "change" ? appliedExperiment.target / 100 : 0,
        result: alternateWeights ? n?.asset_ids.map((asset,i) => ({asset,weight: alternateWeights[i]})) : undefined,
      } : undefined },
      replay: { ...shared, module: "REPLAY", estimation: undefined, trajectory: undefined,
        currency: replay?.status === "OK" ? replay.reporting_currency as string : shared.currency,
        basis: replay?.status === "OK" ? replay.return_basis as string : shared.basis,
        replay: replay?.status === "OK" ? { episode: replay.replay_window_id, requested: replay.requested_window,
          effective: replay.aligned_window, valuations: replay.observation_count } : undefined,
        limitations: replay?.status === "OK" ? [...shared.limitations as string[], ...replay.limitations as string[]] : shared.limitations },
    } satisfies Record<string, ExportContext>;
  }, [n, state.portfolioSource, state.preview, state.scenario, metadata, synthetic, outputNature.synthetic, evidence, h, appliedExperiment, experiment, replay, reviewedOrigin, portfolioOrigin, analysisDate, state.historyKind, publicSource, hasPrivate, blockedVintage, localVintages, selectedHistory, selectedEntries, matches, activeBySeries, admission, coverage, links, usingWindow, offeredWindow, reportingCurrency]);
  const badge = synthetic ? <p className="rounded border border-brass/40 bg-[#fbf5e8] p-3 text-xs font-bold text-ink">{publicSource && !hasPrivate && !outputNature.synthetic ? (locale==="es"?"Composición sintética · históricos de ETFIQ":"Synthetic holdings · ETFIQ history") : t.synthetic}</p> : null;

  function preview() {
    setReviewedOrigin(null);
    nextFocus.current = "pfl-preview-title";
    dispatch({ type: "preview" });
  }
  function invalidateRead() {
    const token = ++readToken.current;
    if (fileReader.current?.readyState === FileReader.LOADING) fileReader.current.abort();
    fileReader.current = null;
    return token;
  }
  function jump(next: Module) {
    const id = `${next}-title`;
    if (!visited.has(next)) setVisited(current => new Set([...current, next]));
    const heading = next === module ? document.getElementById(id) : null;
    if (heading) {
      focusTarget(heading);
      return;
    }
    nextFocus.current = id;
    setModule(next);
  }
  function commit() {
    if (!state.preview) return;
    invalidateRead();
    setSnapshotPending(false);
    setPortfolioOrigin(reviewedOrigin);
    setCutoff(reviewedOrigin?.date ?? new Date().toISOString().slice(0,10));
    const ids=state.preview.holdings.filter(row=>row.rawWeight>0).map(row=>row.assetId);
    const initial=automaticLinks(reviewedOrigin,ids,state.importedHistory?.rows??[],state.importedHistory?.receipt?.identities??{});
    const stored=historySourceOptions(state.importedHistory);
    for(const entry of stored) if(entry.active && !reviewedOrigin && !entry.publicSource && ids.includes(entry.asset)) initial.set(entry.asset,entry.asset);
    const confirmed=new Map([...initial].filter(([,key])=>!stored.find(item=>item.active && item.asset===key)?.publicSource));
    if (state.portfolioSource!=="demo" && reviewedOrigin===portfolioOrigin) {
      for (const [asset,key] of links) if (ids.includes(asset) && ![...confirmed].some(([other,value])=>other!==asset && value===key)) {
        initial.set(asset,key);confirmed.set(asset,key);
      }
    }
    setDraftLinks(initial);setLinks(confirmed);
    setPerformance(reviewedOrigin ? reviewedPerformance : null);
    dispatch({ type: "commit" });
    jump(reviewedOrigin ? "history-import" : "first-insight");
  }
  function chooseEntry(next: EntryMode) {
    if (next === entryMode) return;
    if (entryMode === "weights") weightsDraft.current = state.draft;
    setEntryMode(next);
    setSnapshotPending(!!state.committed);
    setReviewedOrigin(null);
    if (next === "weights") dispatch({type:"draft",draft:weightsDraft.current});
    else { setIntakeVisited(seen => new Set([...seen,next]));dispatch({type:"clear-preview"}); }
  }
  function reviewSnapshot(preview: PortfolioPreview, source: IntakeSource, evidence: AccountEvidence | null) {
    setReviewedPerformance(evidence);
    setReviewedOrigin(source);
    nextFocus.current = "pfl-preview-title";
    dispatch({type:"preview-snapshot",preview});
  }
  function endSession() {
    const editedDraft = state.draft.text.trim() && state.draft.text !== initialSession(locale).draft.text;
    if ((editedDraft || state.committed || state.preview || state.loading || state.importedHistory || notes.some(Boolean) || intakeDirty) &&
      !window.confirm(t.confirmEnd)) return;
    invalidateRead();
    nextFocus.current = "pfl-portfolio";
    dispatch({ type: "end-session", locale });
    setNotes(["", "", "", ""]);setWindowChoice(null);setWeightsCurrency("");
    setIntakeRevision(current=>current+1);
    setIntakeDirty(false);setSnapshotPending(false);
    setReviewedOrigin(null);
    setPortfolioOrigin(null);
    setEntryMode(null);setCutoff("");setLinks(new Map());setDraftLinks(new Map());
    setPerformance(null);setReviewedPerformance(null);
    setIntakeVisited(new Set());
    weightsDraft.current = initialSession(locale,true).draft;
    setModule("first-insight");
    setVisited(new Set(["first-insight"]));
  }
  async function loadPublicPack(loader:()=>Promise<HistoryDataset>) {
    if (!state.committed || state.portfolioSource==="demo") return;
    const request=invalidateRead();
    dispatch({type:"import-start",request});
    try {
      const dataset=await loader();
      if (request!==readToken.current) return;
      if (!dataset.receipt?.publicSource || !dataset.rows.length) throw new Error("Missing provider provenance");
      const merged=mergeHistorySources(state.importedHistory,dataset);
      const suggestions=automaticLinks(portfolioOrigin,allIds,dataset.rows,dataset.receipt.identities);
      setDraftLinks(previous=>{
        const next=new Map(previous);
        for(const [asset,key] of suggestions) if(!next.has(asset) && ![...next.values()].includes(key)) next.set(asset,key);
        return next;
      });
      dispatch({type:"import-success",request,dataset:merged});
    } catch (error) {
      if (request!==readToken.current) return;
      dispatch({type:"cancel-import"});
      throw error;
    }
  }
  async function addSourceSeries(entry:SeriesEntry,input:File | string) {
    if (state.portfolioSource==="demo" || !allIds.includes(entry.asset) || !state.committed) throw new SeriesInputError("identity");
    if (typeof input!=="string" && input.size>MAX_HISTORY_BYTES) throw new SeriesInputError("limit");
    const request=invalidateRead();
    dispatch({type:"import-start",request});
    try {
      const bytes=typeof input==="string" ? new TextEncoder().encode(input).buffer : await input.arrayBuffer();
      if (request!==readToken.current) return false;
      const identity=portfolioOrigin?.instruments?.find(i=>i.asset===entry.asset)?.identity ?? positionIdentity(entry.asset,portfolioOrigin?.identities ?? []);
      const incoming=await collectLocalSeries(null,bytes,typeof input==="string"?"PASTED_UTF8":"FILE",entry,identity,new Date().toISOString(),
        locale==="es"?"Series locales por instrumento":"Local series by instrument");
      if (request!==readToken.current) return false;
      const merged=mergeHistorySources(state.importedHistory,incoming);
      if (historySourceOptions(merged).length===entries.length) throw new SeriesInputError("duplicate");
      // A checked local declaration can bind a new source. A conflicting source remains available
      // for inspection until the user chooses the version and confirms its correspondence.
      const key=entry.publicNative?.series ?? entry.asset;
      if (!activeBySeries.has(key) && !links.has(entry.asset) && ![...links.values()].includes(key)) {
        const bind=(previous:ReadonlyMap<string,string>)=>new Map(previous).set(entry.asset,key);
        setLinks(bind); setDraftLinks(bind);
      }
      dispatch({type:"import-success",request,dataset:merged});
      return true;
    } catch (error) {
      if (request!==readToken.current) return false;
      dispatch({type:"cancel-import"});
      throw error;
    }
  }
  async function upload(file?: File) {
    if (!file) return;
    const request = invalidateRead();
    dispatch({ type: "import-start", request });
    try {
      if (file.size > MAX_HISTORY_BYTES) throw new HistoryImportError("CSV exceeds the file size limit.", { code: "limit" });
      const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        fileReader.current = reader;
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = reader.onabort = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
      });
      if (request !== readToken.current) return;
      const contents = new TextDecoder("utf-8",{fatal:true}).decode(bytes);
      const {rows,identities}=readHistoricalFile(contents,/\.json$/i.test(file.name));
      const digest=await crypto.subtle.digest("SHA-256",bytes);
      if (request!==readToken.current) return;
      const sha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
      const importedUtc=new Date().toISOString();
      const incoming:HistoryDataset={rows,kind:"local",name:file.name,
        receipt:{identities,importedUtc,sha256,inputs:[{sha256,bytes:bytes.byteLength,input:"FILE",importedUtc,synthetic:/synthetic|sint[eé]tic/i.test(file.name),assets:[...new Set(rows.map(r=>r.assetId))]}]}};
      const merged=mergeHistorySources(state.importedHistory,incoming);
      const initial=automaticLinks(portfolioOrigin,allIds,rows,identities);
      if (!portfolioOrigin) for(const key of incoming.receipt!.inputs![0].assets) if(allIds.includes(key)) initial.set(key,key);
      const addNew=(current:ReadonlyMap<string,string>)=>{
        const next=new Map(current);
        for(const [asset,key] of initial) if(!activeBySeries.has(key) && !next.has(asset) && ![...next.values()].includes(key)) next.set(asset,key);
        return next;
      };
      if (state.portfolioSource!=="demo") {setDraftLinks(addNew);setLinks(addNew);}
      dispatch({type:"import-success",request,dataset:merged});
    } catch (error) {
      if (request === readToken.current) dispatch({ type: "import-failure", request, issue: error instanceof HistoryImportError ? error.issue : { code: "read" } });
    } finally {
      if (request === readToken.current) fileReader.current = null;
    }
  }
  function clearLinksFor(key:string) {
    const omit=(current:ReadonlyMap<string,string>)=>new Map([...current].filter(([,series])=>series!==key));
    setLinks(omit); setDraftLinks(omit);
  }
  function changeSource(key:string,id:string|null,remove=false) {
    if (!dataset) return;
    const previous=activeBySeries.get(key);
    const updated=remove && id ? removeHistorySource(dataset,key,id) : selectHistorySource(dataset,key,id);
    const replacement=historySourceOptions(updated).find(entry=>entry.active && entry.asset===key);
    if (previous?.id!==replacement?.id) {
      // Changing provider requires a fresh identity check. A compatible source can be confirmed
      // with the existing raw-key selection; until then it cannot supply metrics.
      setLinks(current=>new Map([...current].filter(([,series])=>series!==key)));
      if (!replacement) clearLinksFor(key);
    }
    const request=invalidateRead();
    if (!updated) {setLinks(new Map());setDraftLinks(new Map());dispatch({type:"clear-history"});return;}
    dispatch({type:"import-start",request});dispatch({type:"import-success",request,dataset:updated});
  }
  function editMatch(asset:string,key:string) {
    setDraftLinks(current=>{const next=new Map(current); if(key)next.set(asset,key);else next.delete(asset);return next;});
    setLinks(current=>{const next=new Map(current);next.delete(asset);return next;});
  }
  function confirmMatches() {
    if (new Set(draftLinks.values()).size!==draftLinks.size) return;
    const eligible=[...draftLinks].filter(([asset,key])=>selectable.get(asset)?.has(key) || (key===nominalSelection && asset==="CASH."+positionCurrency));
    setLinks(new Map(eligible));
  }
  function nativeSourceFor(asset:string) {
    const key=matches.get(asset);
    if (!key) return;
    const item=entries.find(candidate=>candidate.asset===key && candidate.publicSource && !candidate.identity.fx);
    if(!item?.publicSource || !publicListingMatch(asset,positions.get(asset),key,item.identity,item.rows[0].currency)) return;
    return {series:key,dataset:{rows:item.rows,kind:"local" as const,name:item.source,byteLength:item.bytes,limitationsByAsset:{[key]:[...item.limitations]},receipt:{importedUtc:item.importedUtc,sha256:item.sha256,
      identities:{[key]:item.identity},publicSource:item.publicSource}}};
  }
  const sourceLabel = (value: string) => value === "User-supplied local CSV" ? t.sourceUnknown : value;

  return <div className={styles.shell + " mx-auto min-w-0 max-w-[86rem] break-words px-4 py-8 text-ink md:px-6"} data-pfl-locale={locale}>
    <header className={styles.hero}>
      <div className={styles.heroBackdrop} aria-hidden="true">
        <picture><source media="(max-width: 640px)" type="image/avif" srcSet="/images/pfl/lab-hero-mobile.avif" />
          <Image src="/images/pfl/lab-hero.webp" alt="" fill unoptimized loading="eager" fetchPriority="high" />
        </picture>
      </div>
      <p className="text-xs font-semibold tracking-wide text-brass">{t.eyebrow}</p><h1 className="mt-3">{t.title}</h1><p className="mt-4 max-w-3xl leading-7 text-muted">{t.subtitle}</p>
    </header>
    <section aria-label={t.inputTitle} className="mt-5 border-y border-line py-5">
      <h2 className="text-xl font-semibold" id="pfl-entry-modes" tabIndex={-1}>{entryLabels[locale].origin}</h2>
      <div className="my-4 flex flex-wrap gap-2" role="group" aria-labelledby="pfl-entry-modes">
        {(["broker","manual","weights"] as const).map(mode => <button key={mode} type="button" data-pfl-entry-mode={mode}
          aria-pressed={entryMode===mode} className={entryMode===mode ? button : button + " bg-white !text-petrol"} onClick={() => chooseEntry(mode)}>
          {entryLabels[locale][mode]}
        </button>)}
      </div>
      {Array.from(intakeVisited, mode => <div key={mode + intakeRevision} hidden={entryMode!==mode}><PortfolioIntake mode={mode} active={entryMode===mode} locale={locale} onReview={reviewSnapshot}
        onDirty={() => setIntakeDirty(true)} onEdit={() => {setSnapshotPending(true);setReviewedOrigin(null);dispatch({type:"clear-preview"});}} /></div>)}
      {entryMode==="weights" && <div className="space-y-4"><h3 className="text-lg font-semibold">{t.inputTitle}</h3><div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">{t.format}<select id="pfl-number-format" aria-label={t.format} className={field + " mt-2"} value={state.draft.numberFormat} onChange={(e) => dispatch({ type: "draft", draft: { ...state.draft, numberFormat: e.target.value as "dot" | "comma" } })}><option value="dot">{t.dot}</option><option value="comma">{t.comma}</option></select></label>
        <label className="text-sm font-semibold">{t.unit}<select id="pfl-weight-unit" aria-label={t.unit} className={field + " mt-2"} value={state.draft.unit} onChange={(e) => dispatch({ type: "draft", draft: { ...state.draft, unit: e.target.value as "percentages" | "fractions" | "relative" } })}>{(["percentages", "fractions", "relative"] as const).map((unit) => <option value={unit} key={unit}>{t[unit]}</option>)}</select></label>
      </div><label className="block text-sm font-semibold" htmlFor="pfl-portfolio">{t.input}</label><textarea id="pfl-portfolio" aria-describedby="pfl-input-hint" className={field + " min-h-32 font-mono"} value={state.draft.text} onChange={(e) => dispatch({ type: "draft", draft: { ...state.draft, text: e.target.value } })} /><p id="pfl-input-hint" className="text-sm leading-6 text-muted">{t.hint}</p>
        {!!state.issues.length && <div id="pfl-input-errors" role="alert" tabIndex={-1} className="rounded border border-red-300 bg-white p-4 text-sm text-red-800"><strong>{t.errors}</strong><ul className="mt-2 list-disc space-y-2 pl-5">{state.issues.map((issue, i) => <li key={i}>{issue.line ? `${t.line} ${issue.line}: ` : ""}{issue.code === "row" ? t.rowError : issue.code === "number" ? t.numberError : issue.code === "duplicate" ? t.duplicateError : issue.code === "empty" ? t.emptyError : issue.code === "limit" ? t.limitHoldings : t.rangeError}{issue.token ? ` (${issue.token})` : ""}</li>)}</ul></div>}
        <button className={button} type="button" onClick={preview}>{t.preview}</button>
      </div>}
      <div className="mt-3 flex flex-wrap gap-3">
        <button className={button + " bg-white !text-petrol"} type="button" onClick={() => {
          const demo=buildDemoHistory();setSnapshotPending(false);invalidateRead();setLinks(new Map());setDraftLinks(new Map());setCutoff(demo.at(-1)!.date);setReviewedOrigin(null);setPortfolioOrigin(null);setPerformance(null);setReviewedPerformance(null);dispatch({ type: "demo", history: demo });jump("first-insight");
        }}>{t.demo}</button>
        <button className="min-h-11 px-2 text-sm text-muted underline" type="button" onClick={endSession}>{t.endSession}</button>
      </div>
      <p className="mt-5 text-xs leading-6 text-muted">{t.privacy}</p>
    </section>

    <div className="sr-only" role="status" aria-live="polite">{state.preview && state.preview !== state.committed ? t.previewAnnouncement : state.committed ? t.readyAnnouncement : ""}</div>
    {state.preview && <Section locale={locale} id="pfl-preview" title={t.previewTitle} exportContext={context.review}>
      {reviewedOrigin && reviewedOrigin.origin.includes("WITH_USER_INPUT") && <p className="text-sm font-semibold">{locale==="es"?"El extracto incluye correcciones o información añadida por ti.":"The statement includes your amendments or additional information."}</p>}
      {reviewedOrigin?.scope==="PARTIAL" && <p className="font-semibold">{locale==="es"?"Revisión parcial · pesos sobre el capital incluido":"Partial review · weights use included capital"}</p>}
      <ReviewTable preview={state.preview} locale={locale} f={f} />
      {reviewedOrigin ? <p className="text-sm">{entryLabels[locale].value} · {f.visible(state.preview.enteredTotal)} {reviewedOrigin.reporting_currency} · {reviewedOrigin.date}</p>
        : <Normalization preview={state.preview} t={t} f={f} />}
    </Section>}
    <button type="button" className={button + " my-5 w-full sm:w-auto"} disabled={!state.preview} onClick={commit}>{t.analyze}</button>
    {(hasUnanalyzedChanges(state) || (state.committed && snapshotPending)) && <p role="status" className="mb-5 rounded border border-brass/30 bg-[#fbf5e8] p-4 text-sm">{state.portfolioSource === "demo" ? t.demoPending : t.pending}</p>}

    {state.committed && n && capital && largest && <>
      {portfolioOrigin && portfolioOrigin.origin.includes("WITH_USER_INPUT") && <p className="mt-2 text-sm" data-pfl-amended>{locale==="es"?"Composición con datos del extracto y ajustes del usuario.":"Holdings include statement data and user adjustments."}</p>}
      {portfolioOrigin?.scope==="PARTIAL" && <p data-pfl-partial-scope role="status" className="rounded border border-brass bg-panel p-3 font-semibold">{locale==="es"?"Análisis parcial · todos los pesos se calculan sobre el capital incluido":"Partial analysis · all weights use the included capital"} · {f.visible(portfolioOrigin.includedCapital)} {portfolioOrigin.reporting_currency}</p>}
      <nav className={styles.nav} aria-label={locale === "es" ? "Módulos del laboratorio" : "Laboratory modules"}>
        {modules.map(([id,label]) => <button type="button" key={id} data-pfl-module={id} aria-current={module === id ? "location" : undefined} onClick={() => jump(id)}>{v[label]}</button>)}
        <button type="button" data-pfl-module="premortem" aria-current={module === "premortem" ? "location" : undefined} onClick={() => jump("premortem")}>{t.premortem}</button>
        {synthetic && <span className={styles.synthetic + " self-center px-2 text-xs font-semibold"}>{v.synthetic}</span>}
      </nav>
      <Section locale={locale} id="first-insight" exportContext={context.capital} deferred={!visited.has("first-insight")} title={t.first} hidden={module !== "first-insight"}>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{state.portfolioSource === "demo" ? t.demoPortfolio : t.personal}</p>{badge}
        <div className="grid gap-3 sm:grid-cols-3">
          <Metric label={t.largest} value={largest.ids.join(" / ") + " · " + f.visiblePct(largest.weight)} />
          <Metric label={t.effective} value={f.visible(capital.effective_holdings)} />
          <Metric label={t.hhi} value={f.ratio(capital.hhi)} />
        </div>
        <Composition ids={n.asset_ids} weights={n.normalized_weights} effective={capital.effective_holdings} hhi={capital.hhi} locale={locale} f={f} />
        <details className={details}><summary>{t.technical}</summary><p>{t.hhiExplanation}</p><p>{t.effectiveExplanation}</p><p>{t.capitalEvidence}</p>
          {capital.top_n_concentration && Object.entries(capital.top_n_concentration).map(([count,share]) => <p key={count}>Top {count} · {f.precisePct(share)}</p>)}
        </details>
      </Section>

      <Section locale={locale} id="history-import" exportContext={context.history} deferred={!visited.has("history-import")} title={t.history} hidden={module !== "history-import"}>
        <div className="space-y-1 text-sm">
          <p>{locale==="es" ? "Riesgo · composición confirmada, estimada con históricos compatibles." : "Risk · confirmed holdings, estimated from eligible historical data."}</p>
          <p>{locale==="es" ? "Trayectoria histórica · simulación con cantidades constantes." : "Historical path · hypothetical simulation with fixed quantities."}</p>
          <p hidden={!!performance && performance.end<=analysisDate}>{locale==="es" ? "Rendimiento real · requiere una serie de valoraciones y flujos del portafolio." : "Actual performance · requires portfolio valuations and cash-flow records."}</p>
        </div>
        <div className="rounded border border-line p-3 text-sm" data-pfl-cutoff>
          <label className="block font-semibold" htmlFor="pfl-analysis-date">{locale==="es"?"Fecha efectiva del análisis":"Effective analysis date"}</label>
          <input type="date" id="pfl-analysis-date" className="my-1 min-h-11 rounded border border-line p-2" value={analysisDate} max={maxCutoff} onChange={event=>{
            const date=event.currentTarget.value;
            if (isIsoDate(date) && date<=maxCutoff) setCutoff(date);
          }} />
          {!portfolioOrigin && state.portfolioSource!=="demo" && <label className="mt-2 block">{locale==="es"?"Moneda de valoración del portafolio hipotético":"Hypothetical portfolio valuation currency"}
            <select className="ml-2 min-h-11 rounded border border-line bg-white px-2" id="pfl-reporting-currency" value={weightsCurrency} onChange={event=>setWeightsCurrency(event.currentTarget.value)}>
              <option value="">{locale==="es"?"Moneda común de las series":"Common series currency"}</option>
              {Intl.supportedValuesOf("currency").map(code=><option key={code}>{code}</option>)}
            </select></label>}
          {portfolioOrigin && <p>{locale==="es"?"Valoración de la composición":"Holdings valuation"} · {portfolioOrigin.date}</p>}
          {portfolioOrigin && analysisDate<portfolioOrigin.date && <p>{locale==="es"?"Estimación retrospectiva con la composición valorada posteriormente.":"Retrospective estimate using holdings valued at a later date."}</p>}
          {selectedHistory.latestAvailable && <p>{locale==="es"?"Última observación del archivo":"Latest file observation"} · {selectedHistory.latestAvailable} · {locale==="es"?"Observaciones posteriores excluidas":"Later observations excluded"} · {selectedHistory.excluded}</p>}
        </div>
        {performance && portfolioOrigin && performance.end<=analysisDate && <AccountPerformance key={JSON.stringify([performance, portfolioOrigin])} evidence={performance} lineage={compactOrigin(portfolioOrigin)} origin={portfolioOrigin.origin} synthetic={!!portfolioOrigin.synthetic} locale={locale} />}
        {state.portfolioSource!=="demo" && <PublicHistoryPack locale={locale} previousName={state.importedHistory?.name} onLoad={loadPublicPack}/>}
        {pack && <p className="text-sm" data-pfl-public-vintage={packVintageBlocked?"blocked":"eligible"}>{packVintageBlocked ?
          (locale==="es"?"El paquete se adquirió después del corte. Puedes inspeccionar su procedencia. Los cálculos históricos requieren un corte igual o posterior a la adquisición.":"The pack was acquired after the cutoff. Its provenance is available for inspection. Historical calculations require a cutoff on or after acquisition.") :
          (locale==="es"?"Paquete público cargado. Confirma la cotización de cada posición.":"Public pack loaded. Confirm each holding’s listing.")} · {pack.acquiredUtc}</p>}
        {localVintages.blocked.size>0 && <p className="text-sm font-semibold" data-pfl-local-vintage="blocked">{t.localVintage} ·
          {" "}{[...localVintages.blocked].map(([asset,date])=>asset+" ("+date+")").join(", ")}</p>}
        {localVintages.unknown.length>0 && <p className="text-sm" data-pfl-local-vintage="undeclared">{locale==="es"?"Fecha de adquisición no declarada. Las fechas de observación permiten una reconstrucción retrospectiva. Se desconoce la edición que estaba disponible en el corte.":"Acquisition date undeclared. Observation dates support retrospective reconstruction. The edition available at the cutoff is unknown."} · {localVintages.unknown.join(", ")}</p>}
        {pack && pack.edition<analysisDate &&
          <p className="text-sm font-semibold" data-pfl-public-last>{locale==="es"?"Última valoración del paquete":"Last valuation in the pack"} · {pack.edition}
            {" · "}{locale==="es"?"Fecha del análisis":"Analysis date"} · {analysisDate}</p>}
        {state.portfolioSource!=="demo" && <HistoryRegistryPanel locale={locale} coverage={coverage} entries={entries} positions={positions}
          links={links} drafts={draftLinks} confirmed={linksConfirmed} selectable={selectable} issues={admission} currency={positionCurrency}
          onMatch={editMatch} onConfirm={confirmMatches} onSource={changeSource} f={f}/>}
        {offeredWindow && !offeredWindow.mismatchedInside && <label className="flex min-h-11 items-start gap-2 rounded border border-line p-3 text-sm">
          <input type="checkbox" className="mt-1" data-pfl-common-window checked={usingWindow} onChange={event=>setWindowChoice(event.currentTarget.checked ? windowKey : null)}/>
          <span>{locale==="es"?"Usar el intervalo común para comportamiento, riesgo y trayectoria":"Use the common interval for behaviour, risk and path"} · {offeredWindow.start} → {offeredWindow.end}<br/>
          {locale==="es"?"Valoraciones fuera de los límites":"Valuations outside the boundaries"} · {offeredWindow.boundaryRows}. {locale==="es"?"Se conservan los huecos interiores. El replay mantiene su ventana original.":"Internal gaps are retained. Replay keeps its original window."}</span></label>}
        {state.portfolioSource!=="demo" && <HistorySeriesImport key={"guided-history-"+seriesFormRevision+"-"+reportingCurrency} locale={locale}
          holdings={allIds.map(asset=>{
            const matched=activeBySeries.get(matches.get(asset)??"");
            return {asset,identity:positions.get(asset),quoteCurrency:matched?.identity.quote_currency || (matched?.publicSource ? matched.rows[0].currency : undefined)};
          })}
          linked={loadedIds} supplied={sourceKeys} analysisDate={analysisDate} reportingCurrency={reportingCurrency} onImport={addSourceSeries} nativeSourceFor={nativeSourceFor}/>}
        <label htmlFor="pfl-history" className="block text-sm font-semibold">{t.addHistory}</label><input className="block min-h-11 w-full min-w-0 text-sm file:mr-2 file:min-h-11 file:rounded file:border-0 file:bg-petrol file:px-3 file:text-white" id="pfl-history" type="file" accept=".csv,.json,text/csv,application/json" aria-describedby="pfl-history-help" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} /><p id="pfl-history-help" className="text-sm leading-6 text-muted">
          {locale==="es" ? "Abre un paquete local PFL listo para usar o importa un CSV avanzado." : "Open a ready-to-use local PFL history pack or import an advanced CSV."} {t.historyHint}
        </p><p className="text-sm leading-6">{t.historyLimit}</p><p className="text-sm leading-6">{t.calendarHelp}</p><p className="text-sm leading-6">{t.inputLimits}</p><div role="status" className="text-sm leading-6">{state.loading ? t.loading : state.historyNotice ? t[state.historyNotice] : ""}</div>{state.loading && <button className={button} type="button" onClick={() => { invalidateRead(); dispatch({ type: "cancel-import" }); }}>{t.cancelImport}</button>}{state.importError && <div role="alert" className="rounded border border-red-300 p-3 text-sm text-red-800"><p>{t.importRejected}</p><p>{state.importError.row ? `${t.line} ${state.importError.row} · ` : ""}{state.importError.field ? `${state.importError.field} · ` : ""}{t.invalidCsv[state.importError.code]}</p></div>}
        {state.historyKind === "local" && state.importedHistory && <p className="text-sm">{t.imported}: {state.importedHistory.name}</p>}{state.portfolioSource === "demo" && state.importedHistory && state.historyNotice !== "storedPersonal" && <p className="text-sm">{t.storedPersonal}</p>}
        {(!!rawHistory.length || !!entries.length) && <div className={card + " space-y-2 text-sm"}><p>{t.activeSeries}: {loadedIds.filter((id) => activeIds.has(id)).join(" · ") || t.noMissing}</p><p>{t.missingSeries}: {missingIds.join(" · ") || t.noMissing}</p>{!!inactiveIds.length && <p>{t.inactiveSeries}: {inactiveIds.join(" · ")}</p>}<button className={button + " mt-2"} type="button" onClick={() => { invalidateRead(); setSeriesFormRevision(revision=>revision+1);setLinks(new Map());setDraftLinks(new Map());setWindowChoice(null);dispatch({ type: "clear-history" }); }}>{t.clear}</button></div>}
        <SourceReceipt key={"source-receipt-"+intakeRevision} locale={locale} analysisDate={analysisDate} identities={portfolioOrigin?.identities} />
        {historyFailure && <Limitation reason={historyFailure} t={t} supplied={!!history.length} />}
        <Evidence ids={n.asset_ids} history={history} qualified={!!covariance} synthetic={synthetic} sample={evidence?.sample ?? []} locale={locale} f={f} />
        <Behaviour ids={n.asset_ids} weights={n.normalized_weights} sigma={covariance?.volatility_annual} count={covariance?.observation_count} clusters={group?.clusters} locale={locale} f={f} />
        {badge}
        {pairs && <Matrix ids={n.asset_ids} matrix={pairs.matrix} title={v.correlation} filename="pfl-correlation" locale={locale} f={f} />}
        {evidence && <details className={details}><summary>{t.provenance}</summary>
          <p data-pfl-sample-counts>{locale === "es" ? "Valoraciones / retornos candidatos / utilizados / excluidos por huecos" : "Valuations / candidate returns / used returns / excluded across gaps"} · {evidence.pathCount} / {evidence.candidateCount} / {evidence.count} / {evidence.excludedCount ?? "—"}</p>
          <p>{t.sample} · {evidence.count ? `${evidence.start} → ${evidence.end} · ${v.annualized}` : t.unavailable}</p>
          <p>{t.basis} · {evidence.currency} · {t.totalReturn}</p><p>{t.source} · {evidence.sources.map(sourceLabel).join(" · ")}</p>
          {evidence.provenance.map(source => <p key={source}>{source}</p>)}
          {evidence.gaps.length > 0 && <p>{t.gaps} · {evidence.gaps.join(", ")}</p>}
          {evidence.lowSample && <p>{t.lowSample}</p>}
        </details>}
      </Section>
      {h?.status === "OK" && <Section locale={locale} id="observed-path" exportContext={context.history} deferred={!visited.has("history-import")} title={t.pathTitle} hidden={module !== "history-import"}>
        <p className="text-sm leading-6">{t.pathModel}</p>
        {h.path.status === "OK" ? <>
          <p className="text-sm">{t.pathWindow} · {evidence?.pathStart} → {evidence?.pathEnd} · {evidence?.pathCount} {v.valuations}</p>
          <ObservedPath key={state.historyKind + ":" + h.dates.join("|")} dates={h.dates} wealth={h.path.wealth as number[]} drawdown={drawdown} locale={locale} f={f} synthetic={synthetic} />
          {!drawdown && <p className="text-sm">{t.drawdown} · {t.unavailable} ({v.valuations}: 3)</p>}
        </> : <Limitation reason={h.path} t={t} supplied={!!history.length} />}
      </Section>}
      <Section locale={locale} id="risk" exportContext={context.risk} deferred={!visited.has("risk")} title={t.riskTitle} hidden={module !== "risk"}>{badge}<p className="text-sm leading-6">{t.riskModel}</p>
        {covariance ? <RiskBreakdown locale={locale} f={f} ids={n.asset_ids} weights={n.normalized_weights} sigma={covariance.volatility_annual}
          marginal={value(metrics?.marginal) ?? undefined} component={value(metrics?.component) ?? undefined}
          contribution={value(metrics?.percentage) ?? undefined} vol={volatility} ratio={ratio}
          window={evidence && evidence.count ? `${evidence.start} → ${evidence.end} · ${evidence.count} ${t.availableReturns}` : undefined} />
          : <Limitation t={t} supplied={!!history.length} reason={h?.status === "UNAVAILABLE" ? h : h?.status === "OK" && h.covariance.status === "UNAVAILABLE" ? h.covariance : null} />}
        <details className={details}><summary>{t.technical}</summary><p>{t.riskExplanation}</p><p>{t.pathModel}</p></details>
      </Section>

      <Section locale={locale} id="stress" exportContext={context.stress} deferred={!visited.has("stress")} title={t.stress} hidden={module !== "stress"}><p className="font-semibold text-brass">{t.hypothetical}</p>{badge}<p className="text-sm">{t.neutral}</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{n.asset_ids.map((id) => <label className="text-sm" key={id}>{id} · {t.shock}<input data-shock={id} className={field + " mt-2"} type="text" inputMode="decimal" value={state.scenarioDraft.shocks[id] ?? "0"} onChange={(e) => dispatch({ type: "scenario-draft", scenario: { ...state.scenarioDraft, shocks: { ...state.scenarioDraft.shocks, [id]: e.target.value } } })} /></label>)}</div><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{t.volMultiplier}: {f.multiplier(state.scenarioDraft.multiplier)}<input className="block min-h-11 w-full accent-petrol" type="range" min="0" max="3" step="0.05" value={state.scenarioDraft.multiplier} onChange={(e) => dispatch({ type: "scenario-draft", scenario: { ...state.scenarioDraft, multiplier: Number(e.target.value) } })} /></label><label className="text-sm">{t.convergence}: {f.pct(state.scenarioDraft.lambda)}<input className="block min-h-11 w-full accent-petrol" type="range" min="0" max="1" step="0.05" value={state.scenarioDraft.lambda} onChange={(e) => dispatch({ type: "scenario-draft", scenario: { ...state.scenarioDraft, lambda: Number(e.target.value) } })} /></label></div>
        <details className={details}><summary>{locale === "es" ? "Multiplicadores por activo" : "Per-asset multipliers"}</summary>
          <p>{locale === "es" ? "Si dejas el campo vacío, se aplica el multiplicador común. Escribe un valor entre 0 y 3 con punto decimal." : "Leave blank to use the common multiplier. Enter a value between 0 and 3 with a decimal point."}</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{n.asset_ids.map(id => <label className="text-sm" key={id}>{id} ×
            <input className={field} inputMode="decimal" value={state.scenarioDraft.positionMultipliers?.[id] ?? ""}
              placeholder={String(state.scenarioDraft.multiplier)} onChange={event => dispatch({ type: "scenario-draft", scenario:{ ...state.scenarioDraft, positionMultipliers:{ ...state.scenarioDraft.positionMultipliers, [id]: event.target.value } } })} />
          </label>)}</div>
        </details>{!scenarioValid && <p role="alert" className="text-sm text-red-800">{t.stressInvalid}</p>}<button className={button} disabled={!scenarioValid} onClick={() => dispatch({ type: "apply-scenario" })}>{t.applyStress}</button>{pendingScenario && <p role="status" className="text-sm">{t.stressPending}</p>}
        {!state.scenario.applied ? <p className="text-sm">{t.noStress}</p> : <>
          <p className="text-sm"><strong>{t.appliedAssumptions}:</strong> {t.volMultiplier} {f.multiplier(state.scenario.multiplier)} · {t.convergence} {f.pct(state.scenario.lambda)}{state.scenario.positionMultipliers && Object.entries(state.scenario.positionMultipliers).filter(([,multiplier]) => multiplier !== "").map(([id,multiplier]) => ` · ${id} ${f.multiplier(Number(multiplier))}`)}</p>
          {stress?.direct?.status === "OK" && <><h3 className="font-semibold">{t.directTitle}</h3><DirectStressVisual locale={locale} f={f}
            ids={n.asset_ids} weights={n.normalized_weights} shocks={scenarioValues(state.scenario,n.asset_ids) ?? []}
            contributions={stress.direct.asset_contributions} capital={stress.direct.stressed_portfolio_value_per_unit} scenarioReturn={stress.direct.portfolio_stress_return} /></>}
          {stress?.covariance?.status === "OK" ? <>
            <Comparisons locale={locale} f={f} name="pfl-volatility-stress" title={t.covarianceTitle} items={[
              {label:v.annualized,before:volatility == null ? null : 100*volatility,after:100*stress.covariance.stressed_portfolio_volatility,unit:"%"},
              {label:v.ratio,before:ratio,after:value(stress.covariance.metrics.diversification),unit:"×"},
            ]} />
            {pairs && <div className={styles.comparison}>
              <Matrix ids={n.asset_ids} matrix={pairs.matrix} title={v.correlation} filename="pfl-stress-original" locale={locale} f={f} />
              <Matrix ids={n.asset_ids} matrix={stress.covariance.stressed_correlation} title={v.stressedCorrelation} filename="pfl-stress-correlation" locale={locale} f={f} />
            </div>}
            <details className={details}><summary>{t.technical}</summary><p>{t.correlationWhy}</p><p>{t.correlationFormula}</p></details>
          </> : <Limitation t={t} supplied={!!history.length} reason={stress?.covariance?.status === "UNAVAILABLE" ? stress.covariance : h?.status === "OK" && h.covariance.status === "UNAVAILABLE" ? h.covariance : h?.status === "UNAVAILABLE" ? h : null} />}
          <p className="text-sm leading-6">{t.separateStress}</p>
        </>}
      </Section>

      <Section locale={locale} id="what-if" exportContext={context.experiment} deferred={!visited.has("what-if")} title={t.whatIf} hidden={module !== "what-if"}><p className="font-semibold text-brass">{t.experiment}</p>{badge}<p className="text-sm leading-6">{t.experimentHelp}</p><div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">{t.action}<select className={field + " mt-2"} value={state.experiment.operation} onChange={(e) => dispatch({ type: "experiment", experiment: { ...state.experiment, operation: e.target.value as "remove" | "change" } })}><option value="change">{t.setWeight}</option><option value="remove">{t.remove}</option></select></label><label className="text-sm">{t.asset}<select className={field + " mt-2"} value={state.experiment.selected} onChange={(e) => dispatch({ type: "experiment", experiment: { ...state.experiment, selected: e.target.value } })}>{n.asset_ids.map((id) => <option key={id}>{id}</option>)}</select></label>{state.experiment.operation === "change" && <label className="text-sm">{t.target}: {f.pct(state.experiment.target / 100)}<input className="min-h-11 w-full accent-petrol" type="range" min="0" max="100" step="any" value={state.experiment.target} onChange={(e) => dispatch({ type: "experiment", experiment: { ...state.experiment, target: Number(e.target.value) } })} /></label>}</div><p className="text-sm leading-6">{t.redistribution}</p>
        <div className="flex flex-wrap gap-3"><button type="button" className={button} onClick={() => dispatch({ type: "apply-experiment" })}>{t.applyExperiment}</button><button type="button" className={button + " bg-white !text-petrol"} onClick={() => dispatch({ type: "reset-experiment" })}>{t.resetExperiment}</button></div>
        {pendingExperiment && <p role="status" className="text-sm">{t.experimentPending}</p>}
        {experiment?.changed.status === "OK" && experiment.concentration?.status === "OK" ? <>
          <PairedWeights title={t.resulting} metric={v.weight} ids={n.asset_ids} before={n.normalized_weights} after={experiment.changed.normalized_weights} locale={locale} f={f} />
          <Comparisons locale={locale} f={f} name="pfl-experiment-comparison" title={v.experiment} experimental items={[
            {label:"HHI",before:capital.hhi,after:experiment.concentration.hhi,unit:""},
            {label:v.effective,before:capital.effective_holdings,after:experiment.concentration.effective_holdings,unit:""},
            {label:v.annualized,before:volatility == null ? null : volatility*100,after:value(experiment.riskMetrics?.volatility) == null ? null : value(experiment.riskMetrics?.volatility)!*100,unit:"%"},
            {label:v.ratio,before:ratio,after:value(experiment.riskMetrics?.diversification),unit:"×"},
            {label:t.stressReturn,before:state.scenario.applied && stress?.direct?.status === "OK" ? 100*stress.direct.portfolio_stress_return : null,
              after:state.scenario.applied && experiment.stress?.direct?.status === "OK" ? 100*experiment.stress.direct.portfolio_stress_return : null,unit:"%"},
            ...(state.scenario.applied && stress?.covariance?.status === "OK" && experiment.stress?.covariance?.status === "OK" ? [{
              label:t.covarianceTitle, before:100*stress.covariance.stressed_portfolio_volatility, after:100*experiment.stress.covariance.stressed_portfolio_volatility,unit:"%" as const,
            }] : []),
          ]} />
          {metrics?.percentage.status === "OK" && experiment.riskMetrics?.percentage.status === "OK" &&
            <PairedWeights title="PCR (%)" metric="PCR (%)" ids={n.asset_ids} before={metrics.percentage.value} after={experiment.riskMetrics.percentage.value} locale={locale} f={f} contributions />}
          <p className="text-sm" data-pfl-group-status>
            {locale === "es" ? "Grupos de comportamiento · Original" : "Behaviour groups · Original"}: {group?.cluster_count ?? t.unavailable}
            {" · "}{v.target}: {experiment.groups?.status === "OK" ? experiment.groups.cluster_count : t.unavailable}
          </p>
          {experiment.groups?.status === "OK" && <Behaviour ids={experiment.groups.clusters.flatMap(cluster => cluster.asset_ids)}
            weights={[]} clusters={experiment.groups.clusters} groupsOnly locale={locale} f={f} />}
          <p className="text-sm leading-6 text-muted">{t.fixedSample}</p>
        </> : experiment ? <Limitation t={t} supplied={!!history.length} reason={experiment.changed.status === "UNAVAILABLE" ? experiment.changed : null} /> : <p className="text-sm">{t.experimentIdle}</p>}
      </Section>

      <Section locale={locale} id="replay" exportContext={context.replay} deferred={!visited.has("replay")} title={t.replay} hidden={module !== "replay"}>{badge}<p className="text-sm leading-6">{t.replaySemantics}</p><label className="block text-sm">{t.episode}<select className={field + " mt-2"} value={state.episode} onChange={(e) => dispatch({ type: "episode", episode: e.target.value as ReplayWindowId | "" })}><option value="">{t.selectEpisode}</option>{Object.entries(HISTORICAL_REPLAY_WINDOWS).map(([id, window]) => <option value={id} key={id}>{t.windows[id as ReplayWindowId]} · {window.start} → {window.end}</option>)}</select></label><button className={button} disabled={!state.episode} onClick={() => dispatch({ type: "run-replay" })}>{t.runReplay}</button>{!replay ? <p className="text-sm">{t.replayNotRequested}</p> : replay.status === "OK" ? <>
        <ObservedPath key={state.requestedEpisode || "replay"} dates={replay.dates as string[]} wealth={replay.wealth as number[]}
          drawdown={replay.recovery.status === "OK" ? replay.recovery : undefined} locale={locale} f={f} synthetic={synthetic}
          replay={{episode: state.requestedEpisode ? t.windows[state.requestedEpisode] : "", requested:Object.values(replay.requested_window as {start:string;end:string}).join(" → "), effective:(replay.date_range as string[]).join(" → "), total:replay.total_return as number}} />
        <div className={card + " space-y-2 text-sm"}>
          <p>{t.requestedWindow} · {state.requestedEpisode && `${HISTORICAL_REPLAY_WINDOWS[state.requestedEpisode].start} → ${HISTORICAL_REPLAY_WINDOWS[state.requestedEpisode].end}`}</p>
          <p>{t.alignedWindow} · {(replay.date_range as string[]).join(" → ")}</p>
          <p>{t.basis} · {String(replay.reporting_currency)} · {t.totalReturn}</p>
          <p>{t.activeSeries} · {(replay.asset_ids as string[]).join(" · ")}</p>
          {Array.isArray(replay.unknown_inception_asset_ids) && replay.unknown_inception_asset_ids.length > 0 && <p>{t.unknownInception} · {replay.unknown_inception_asset_ids.join(" · ")}</p>}
          <details className={details}><summary>{t.provenance}</summary>{Object.entries(replay.provenance as Record<string, string>).map(([id, value]) => <p key={id}>{id} · {value}</p>)}</details>
          <p>{t.pathModel}</p>
        </div></> : <Limitation reason={replay} t={t} supplied={!!history.length} />}</Section>
      <Section locale={locale} id="premortem" title={t.premortem} hidden={module !== "premortem"}><div className="grid gap-4 sm:grid-cols-2">{[t.premise, t.concentrationQuestion, t.lossQuestion, t.evidenceQuestion].map((prompt, i) => <label className={card + " text-sm font-semibold"} key={i}>{prompt}<textarea className={field + " mt-3 min-h-24 font-normal"} value={notes[i]} onChange={(event) => {
        const next = event.currentTarget.value;
        setNotes(current => current.map((note, index) => index === i ? next : note));
      }} /></label>)}</div><p className="text-xs text-muted">{t.localNotes}</p></Section>
    </>}
    <footer className="border-t border-line py-6 text-xs text-muted"><p>{t.methodology}</p><p className="mt-2 break-words">{v.methodology} · {OBSERVED_METRICS_VERSION}</p><p className="mt-2 break-all">SHA-256 · {CANDIDATE_SHA256}</p><p className="mt-2 break-all">{t.digest}: {CONFORMANCE_SHA256}</p><a className="inline-flex min-h-11 min-w-11 items-center underline" href={locale === "en" ? "/fragilidad-de-portafolio" : "/en/portfolio-fragility"}>{locale === "en" ? "Español" : "English"}</a></footer>
  </div>;
}
