import { useState } from "react";
import { loadPublicHistory, PUBLIC_PACK_EDITION, PUBLIC_PACK_AVAILABLE, PUBLIC_PACK_REVIEW, PUBLIC_PACK_URL } from "@/lib/portfolio-fragility/public-history";
import type { Locale } from "@/lib/portfolio-fragility/format";
import type { HistoryDataset } from "@/lib/portfolio-fragility/session";

const labels = {
  es: { title:"Históricos de ETF en USD", load:"Usar el paquete público de ETF", pending:"Cargando el paquete…",
    window:"Paquete candidato de retorno total al cierre de mercado, del 2 de enero de 2024 al 30 de noviembre de 2026. 731 valoraciones por instrumento.",
    ready:"Disponibles para análisis", review:"En revisión", check:"Uno de los 28 cierres de QQQ contrastados por ETFIQ difiere del emisor. Puedes inspeccionar la serie. Para SPY se comprobaron por separado los 730 retornos con las distribuciones del emisor.",
    last:"Última edición", vintage:"Esta edición se obtuvo el 1 de diciembre. Los análisis con un corte anterior necesitan una edición disponible en esa fecha.",
    privacy:"Se descarga el mismo archivo desde esta web para todas las carteras. Al usarlo se reemplaza el histórico activo y se revisa la correspondencia de instrumentos.",
    license:"Licencia y atribución", error:"El paquete no se pudo cargar o verificar. Puedes reintentarlo o importar una serie local."},
  en: { title:"US dollar ETF histories", load:"Use the public ETF pack", pending:"Loading the pack…",
    window:"Candidate dataset of market-close total return from January 2, 2024 through November 30, 2026. 731 valuations per instrument.",
    ready:"Available for analysis", review:"Under review", check:"One of the 28 QQQ closes checked by ETFIQ differs from the issuer. Its series is available for inspection. All 730 SPY returns were checked separately with issuer distributions.",
    last:"Latest edition", vintage:"This edition was acquired on December 1. Earlier analysis dates require a vintage available by that date.",
    privacy:"Every portfolio downloads the same file from this website. Loading it replaces the active history and opens instrument matching.",
    license:"Licence and attribution", error:"The pack could not be loaded or verified. Retry or import a local series."},
} as const;
export function PublicHistoryPack({ locale, onLoad, previousName }: {
  locale: Locale; previousName?: string; onLoad: (loader: () => Promise<HistoryDataset>) => Promise<void>;
}) {
  const t = labels[locale];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function load() {
    setFailed(false);
    setBusy(true);
    try { await onLoad(loadPublicHistory); } catch { setFailed(true); } finally { setBusy(false); }
  }
  return <section className="space-y-2 rounded-md border border-line p-4" aria-labelledby="pfl-public-pack-title">
    <h3 id="pfl-public-pack-title" className="font-semibold">{t.title}</h3>
    <p className="text-sm">{t.window}</p>
    <p className="text-sm"><strong>{t.ready}</strong> · {PUBLIC_PACK_AVAILABLE.join(", ")}</p>
    <details className="text-sm">
      <summary className="min-h-11 cursor-pointer py-2">{t.review} · {PUBLIC_PACK_REVIEW.join(", ")}</summary>
      <p>{t.check}</p>
      <a className="inline-flex min-h-11 items-center underline" href={PUBLIC_PACK_URL} download>{locale === "es" ? "Descargar los niveles y controles de los seis ETF (JSON)" : "Download levels and checks for all six ETFs (JSON)"}</a>
    </details>
    <p className="text-sm">{t.vintage} {t.privacy}</p>
    <button className="min-h-11 rounded border border-petrol px-4 font-semibold text-petrol" type="button"
      data-pfl-public-history-load="" disabled={busy} onClick={() => void load()}>{busy ? t.pending : t.load}</button>
    {failed && <p role="alert" data-pfl-public-error="">{t.error} {previousName && (locale === "es" ? "Sigue activo el histórico anterior · " : "The previous history is still active · ")}{previousName}</p>}
    <p className="text-xs">ETFIQ · {t.last} {PUBLIC_PACK_EDITION} · <a className="underline" href="https://etfiq.com/license/" rel="noreferrer">{t.license}</a></p>
    <p className="flex flex-wrap gap-x-3 text-xs">{["SPY","QQQ","TLT","GLD","EWJ","FXI"].map(ticker =>
      <a key={ticker} className="inline-flex min-h-7 items-center underline" rel="noreferrer" href={`https://etfiq.com/funds/${ticker.toLowerCase()}`}>{ticker} · ETFIQ</a>)}</p>
  </section>;
}
