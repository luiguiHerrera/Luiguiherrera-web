"use client";
import { riskReferenceText } from '@/lib/dashboard/indicator-history';


import { DashboardChartCursor } from './DashboardChartCursor';

import { useId, useState } from "react";
import type { CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { DashboardModuleHeading, dashboardModuleEyebrowClassName } from "@/components/dashboard/DashboardPrimitives";
import { translateDashboardText } from "@/lib/dashboard/translate-dashboard-copy";
import { hasVixObservation, vixTrendLabel } from "@/lib/dashboard/vix-presentation";
import type { VixDashboardData, VixHistoryPoint } from "@/lib/dashboard/types";

type VixModuleProps = { data: VixDashboardData | null };
type Locale = "es" | "en";

function formatNumber(value: number | null, locale: Locale, digits = 2) {
  return value === null || !Number.isFinite(value) ? locale === "en" ? "Unavailable" : "No disponible" : new Intl.NumberFormat(locale, {minimumFractionDigits: digits, maximumFractionDigits: digits}).format(value);
}

function formatChange(value: number | null, locale: Locale) {
  if (value === null || !Number.isFinite(value)) return locale === "en" ? "Unavailable" : "No disponible";
  return `${value > 0 ? "+" : ""}${formatNumber(value, locale, 1)} pp`;
}

function formatSessionDate(value: string, locale: Locale) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}

function formatObservationUpdate(value: string | null, fallback: string, locale: Locale) {
  if (!value) return locale === "en" ? translateDashboardText(fallback) : fallback;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return locale === "en" ? translateDashboardText(fallback) : fallback;
  const formatted = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-ES", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(date);
  return locale === "en" ? `Latest available close: ${formatted}` : `Último cierre disponible: ${formatted}`;
}

function chartPoints(history: VixHistoryPoint[]) {
  if (history.length < 2) return [];
  const values = history.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = Math.max((max - min) * 0.12, 0.25);
  const domainMin = min - padding;
  const range = Math.max(max + padding - domainMin, 0.01);
  return history.map((point, index) => ({
    point,
    x: 4 + (index / (history.length - 1)) * 92,
    y: 82 - ((point.value - domainMin) / range) * 70,
  }));
}

function VixLineChart({ history, locale }: { history: VixHistoryPoint[]; locale: Locale }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const points = chartPoints(history);
  const path = points.map(({ x, y }, index) => `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const active = activeIndex === null ? null : points[activeIndex];
  const values = history.map((point) => point.value);
  const min = values.length ? Math.min(...values) : null;
  const max = values.length ? Math.max(...values) : null;
  const latest = history.at(-1) ?? null;
  const middle = history.length ? history[Math.floor((history.length - 1) / 2)] : null;

  // Visual position within the displayed range; not a new market signal.
  const position = latest && min !== null && max !== null && max > min
    ? (latest.value - min) / (max - min)
    : null;
  const tone = position === null ? "neutral" : position >= 0.75 ? "high" : position <= 0.25 ? "low" : "neutral";

  return (
    <div className="min-w-0 bg-panelSoft px-3 py-4 sm:px-5 md:px-6 md:py-5" data-vix-spot-chart data-tone={tone}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#795c2d]">{locale === "en" ? "Recent evolution" : "Evolución reciente"}</p>
          <p className="mt-1.5 text-sm font-semibold text-ink">{locale === "en" ? `Last ${history.length} valid sessions` : `Últimas ${history.length} sesiones válidas`}</p>
        </div>
        <div className="text-right text-xs leading-5 text-muted">
          <span className="block">{locale === "en" ? "Latest close" : "Último cierre"} <strong className="font-semibold tabular-nums text-ink">{formatNumber(latest?.value ?? null, locale)}</strong></span>
          <span className="block">{locale === "en" ? "Range" : "Rango"} {formatNumber(min, locale)}–{formatNumber(max, locale)}</span>
        </div>
      </div>

      {points.length ? (
        <>
          <div className="relative mt-3 h-44 sm:h-[204px] md:h-[232px]">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
              <line x1="4" x2="96" y1="82" y2="82" stroke="#d8d1c8" strokeWidth="0.7" vectorEffect="non-scaling-stroke" />
              <line x1="4" x2="96" y1="47" y2="47" stroke="#eee9e3" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
              <line x1="4" x2="96" y1="12" y2="12" stroke="#eee9e3" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
              <path d={path} fill="none" stroke="#6f8f7b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              <DashboardChartCursor x={active?.x} date={active?.point.date} y1={12} y2={82} />
            </svg>
            {points.map(({ point, x, y }, index) => (
              <button
                key={point.date}
                type="button"
                aria-label={`${formatSessionDate(point.date, locale)} · VIX ${formatNumber(point.value, locale, 2)}`}
                className={`absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#47604f] outline-none transition-transform focus-visible:ring-2 focus-visible:ring-brass focus-visible:ring-offset-2 ${activeIndex === index ? "scale-125 bg-[#47604f]" : "bg-panel hover:scale-110"}`}
                style={{ left: `${x}%`, top: `${y}%` }}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
              />
            ))}
            {active ? (
              <div
                role="tooltip"
                className={`pointer-events-none absolute z-10 w-36 border border-line bg-panel px-3 py-2 text-xs shadow-lg ${active.x < 14 ? "left-0" : active.x > 86 ? "right-0" : "-translate-x-1/2"} ${active.y < 40 ? "top-[calc(var(--point-y)+1rem)]" : "bottom-[calc(100%-var(--point-y)+1rem)]"}`}
                style={{ ...(active.x >= 14 && active.x <= 86 ? { left: `${active.x}%` } : {}), "--point-y": `${active.y}%` } as CSSProperties}
              >
                <p className="font-semibold text-ink">{formatSessionDate(active.point.date, locale)}</p>
                <p className="mt-1 tabular-nums text-muted">VIX <strong className="text-ink">{formatNumber(active.point.value, locale, 2)}</strong></p>
              </div>
            ) : null}
          </div>
          <div className="mt-1 flex justify-between text-[10px] font-medium text-muted sm:text-xs">
            <span>{formatSessionDate(history[0].date, locale)}</span>
            <span>{middle ? formatSessionDate(middle.date, locale) : ""}</span>
            <span>{latest ? formatSessionDate(latest.date, locale) : ""}</span>
          </div>
        </>
      ) : (
        <p className="mt-8 flex h-36 items-center justify-center text-center text-sm text-muted">{locale === "en" ? "Recent history is temporarily unavailable." : "El historial reciente no está disponible temporalmente."}</p>
      )}
    </div>
  );
}

export function VixModule({ data }: VixModuleProps) {
  const locale: Locale = usePathname().startsWith("/en") ? "en" : "es";
  const t = (value: string | null | undefined) => locale === "en" ? translateDashboardText(value) : value ?? "";
  const [contextOpen, setContextOpen] = useState(false);
  const contextId = useId();
  const spot = data?.spot;
  const available = hasVixObservation(spot);
  const unavailable = locale === "en" ? "Unavailable" : "No disponible";
  const status = !available
    ? locale === "en" ? "Temporarily unavailable" : "Datos temporalmente no disponibles"
    : spot.dataStatus === "automated"
      ? locale === "en" ? "Automated data" : "Datos automatizados"
      : locale === "en" ? "Delayed data" : "Datos con retraso";
  const percentile = !available ? unavailable : spot.vixPercentile === null
    ? t(spot.vixPercentileLabel)
    : Number.isFinite(spot.vixPercentile) ? `${t(spot.vixPercentileLabel)} · p${Math.round(spot.vixPercentile)}` : unavailable;
  const metrics = [
    [locale === "en" ? "VIX · last close" : "VIX · último cierre", formatNumber(available ? spot.latestVix : null, locale, 2)],
    [locale === "en" ? "Classification" : "Clasificación", available ? t(spot.vixCompositeLabel) : unavailable],
    ["Momentum", vixTrendLabel(spot, locale)],
    [locale === "en" ? "Percentile · Full source series" : "Percentil · Serie completa de la fuente", percentile],
  ];
  const detailMetrics = [
    [locale === "en" ? "1D change" : "Cambio 1D", formatChange(available ? spot.change1d : null, locale)],
    [locale === "en" ? "5D change" : "Cambio 5D", formatChange(available ? spot.change5d : null, locale)],
    [locale === "en" ? "21D change" : "Cambio 21D", formatChange(available ? spot.change21d : null, locale)],
    [locale === "en" ? "Trend" : "Tendencia", vixTrendLabel(spot, locale)],
  ];

  return (
    <section className="border border-line bg-panel px-4 py-5 shadow-[0_14px_32px_rgba(51,45,39,0.05)] sm:px-5 md:px-7 md:py-6" data-vix-spot-module>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={dashboardModuleEyebrowClassName}>{locale === "en" ? "VIX close level" : "Nivel de cierre VIX"}</p>
        <span className="inline-flex items-center gap-2 text-[11px] font-normal text-muted/80" data-vix-spot-status>
          <span className={`h-1 w-1 rounded-full ${available && spot.dataStatus === "automated" ? "bg-[#6f8f7b]/70" : "bg-brass/70"}`} aria-hidden="true" />
          {status}
        </span>
      </div>

      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-3xl">
          <DashboardModuleHeading headingLevel="h3">{locale === "en" ? "Volatility pressure" : "Presión de volatilidad"}</DashboardModuleHeading>
          <p className="mt-3 text-sm leading-6 text-muted md:text-base">{available ? t(spot.vixCompositeSubtext) : unavailable}</p>
        </div>

      </div>

      <div className="mt-5 grid grid-cols-2 border-y border-line sm:grid-cols-4" data-vix-spot-metrics>
        {metrics.map(([label, value], index) => (
          <div key={label} className={`px-3 py-3 sm:px-4 ${index === 0 ? "pl-0 sm:pl-0" : ""} ${index === 1 || index === 3 ? "border-l border-line" : ""} ${index >= 2 ? "border-t border-line sm:border-t-0" : ""} ${index === 2 ? "sm:border-l sm:border-line" : ""}`}>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted sm:text-[11px]">{label}</p>
            <p className="mt-1.5 text-sm font-semibold tabular-nums text-ink sm:text-base">{value}</p>
          </div>
        ))}
      </div>

        <div className="mt-5" data-vix-spot-analysis data-vix-spot-analytical-detail>
          <div className="grid gap-5 xl:grid-cols-[0.42fr_0.58fr] xl:items-start">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#795c2d]">{locale === "en" ? "Analytical detail" : "Detalle analítico"}</p>
              <p className="mt-3 text-sm leading-6 text-muted">{available ? t(spot.vixDescription) : unavailable} {available ? locale === "en" ? "The reading combines the absolute level, historical percentile, and recent momentum." : "La lectura combina nivel absoluto, percentil histórico y momentum reciente." : ""}</p>
              <div className="mt-4 grid grid-cols-2 border-y border-line">
                {detailMetrics.map(([label, value], index) => (
                  <div key={label} className={`px-3 py-3 ${index % 2 === 1 ? "border-l border-line" : "pl-0"} ${index >= 2 ? "border-t border-line" : ""}`}>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted sm:text-[11px]">{label}</p>
                    <p className="mt-1.5 text-sm font-semibold tabular-nums text-ink">{value}</p>
                  </div>
                ))}
              </div>
            </div>
            {available && spot.historicalReference ? <div className="text-xs leading-5 text-muted" data-vix-history-reference><p>{riskReferenceText(spot.historicalReference,locale,1,"pp")}</p><p>{spot.historicalReference.start}–{spot.historicalReference.end} · n={spot.historicalReference.observations}{spot.historicalReference.comparisonDate ? ` · Δ20: ${spot.historicalReference.comparisonDate}–${spot.historicalReference.cutoff}` : ""}</p><p>{locale==='en' ? 'Reference: up to five calendar years of prior VIX closes, minimum 252. The empirical percentile includes ties and excludes the current close. For VIX, Δ20 compares the close 20 published observations earlier, using its own dates rather than the NYSE calendar; missing observations are never zero. This descriptive rank is not a probability of a market decline. The existing composite reading retains its full-source percentile.' : 'Referencia: hasta cinco años naturales de cierres previos del VIX, mínimo 252. El percentil empírico incluye empates y excluye el cierre actual. En VIX, Δ20 compara el cierre de 20 observaciones publicadas antes, con sus propias fechas en lugar del calendario NYSE; los datos ausentes nunca son ceros. Este rango descriptivo no es una probabilidad de caída. La lectura compuesta existente conserva su percentil de la serie completa.'}</p></div> : null}
            <VixLineChart history={available ? spot.history : []} locale={locale} />
          </div>

        </div>

      <div data-context-toggle>
<button
          type="button"
          aria-expanded={contextOpen}
          aria-controls={contextId}
          onClick={() => setContextOpen((open) => !open)}
          className="inline-flex shrink-0 items-center gap-1.5 self-start bg-transparent px-1 py-1 text-xs font-medium text-muted/80 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass focus-visible:ring-offset-2"
          data-vix-spot-context-trigger
        >
          {contextOpen ? locale === "en" ? "Hide context" : "Ocultar contexto" : locale === "en" ? "Show context" : "Mostrar contexto"}
          <span aria-hidden="true">{contextOpen ? "↑" : "↓"}</span>
        </button>
      </div>

      {contextOpen ? (
        <div id={contextId} className="mt-5" data-vix-spot-context>
          <div className="mt-4 grid gap-3 border-t border-line pt-4 text-sm leading-6 text-muted lg:grid-cols-2">
            <div className="bg-panelSoft/35 px-4 py-3"><h4 className="text-sm font-semibold text-ink">{locale === "en" ? "Prudent interpretation" : "Interpretación prudente"}</h4><p className="mt-1.5">{available ? t(spot.interpretation.how) : unavailable}</p></div>
            <div className="bg-panelSoft/35 px-4 py-3"><h4 className="text-sm font-semibold text-ink">{locale === "en" ? "What it does not mean" : "Qué NO significa"}</h4><p className="mt-1.5">{t(spot?.interpretation.whatItDoesNotMean)}</p></div>
          </div>

          <div className="mt-3 flex flex-wrap gap-x-8 gap-y-3 border-t border-line pt-3 text-xs text-muted">
            <div><span className="font-semibold uppercase tracking-[0.12em] text-[#795c2d]">{locale === "en" ? "Source" : "Fuente"}</span><a href={spot?.sourceUrl} className="ml-2 font-medium text-ink underline-offset-4 hover:underline" target="_blank" rel="noreferrer">{spot?.sourceName}</a></div>
            <div><span className="font-semibold uppercase tracking-[0.12em] text-[#795c2d]">{locale === "en" ? "Updated" : "Actualización"}</span><span className="ml-2 font-medium text-ink">{available ? formatObservationUpdate(spot.lastObservationDate, spot.lastUpdated, locale) : unavailable}</span></div>
            <div><span className="font-semibold uppercase tracking-[0.12em] text-[#795c2d]">{locale === "en" ? "Frequency" : "Frecuencia"}</span><span className="ml-2 font-medium text-ink">{t(spot?.updateFrequency)}</span></div>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted">{t(spot?.reliabilityNote)}</p>
          <p className="mt-3 text-xs leading-5 text-muted">{locale === "en" ? "VIX is quoted in index points and represents annualized implied volatility over approximately 30 days. It is distinct from the monthly VX futures curve." : "El VIX se expresa en puntos del índice y representa volatilidad implícita anualizada a aproximadamente 30 días. Es distinto de la curva de futuros mensuales VX."}</p>
        </div>
      ) : null}
    </section>
  );
}

