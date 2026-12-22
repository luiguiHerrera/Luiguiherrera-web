import { useState } from "react";
import { loadPublicHistory, PUBLIC_PACK_EDITION, PUBLIC_PACK_AVAILABLE_FROM, PUBLIC_PACK_QQQ_ISSUER_CLOSES, PUBLIC_PACK_SPY_CHECKED_RETURNS, PUBLIC_PACK_FIRST, PUBLIC_PACK_SESSIONS, PUBLIC_PACK_AVAILABLE, PUBLIC_PACK_REVIEW, PUBLIC_PACK_URL } from "@/lib/portfolio-fragility/public-history";
import type { Locale } from "@/lib/portfolio-fragility/format";
import type { HistoryDataset } from "@/lib/portfolio-fragility/session";

const labels = {
  es: { title:"Históricos de ETF en USD", load:"Usar el paquete público de ETF", pending:"Cargando el paquete…",
    window:`Retorno total al cierre de mercado · ${PUBLIC_PACK_FIRST} → ${PUBLIC_PACK_EDITION} · ${PUBLIC_PACK_SESSIONS} valoraciones por instrumento.`,
    ready:"Disponibles para análisis", review:"En revisión", check:`QQQ sigue en revisión. Cierres que coinciden con el emisor en esta edición: ${PUBLIC_PACK_QQQ_ISSUER_CLOSES?.agree ?? "—"} de ${PUBLIC_PACK_QQQ_ISSUER_CLOSES?.compared ?? "—"}. Retornos de SPY comprobados con las distribuciones del emisor: ${PUBLIC_PACK_SPY_CHECKED_RETURNS}.`,
    last:"Última edición", vintage:`Esta edición se adquirió el ${PUBLIC_PACK_AVAILABLE_FROM}. Para un corte anterior se necesita una edición disponible en esa fecha.`,
    privacy:"Todas las carteras descargan el mismo archivo desde esta web. Puedes combinar los ETF con tus series privadas y elegir qué fuente usar para cada posición.",
    license:"Licencia y atribución", error:"El paquete no se pudo cargar o verificar. Puedes reintentarlo o importar una serie local."},
  en: { title:"US dollar ETF histories", load:"Use the public ETF pack", pending:"Loading the pack…",
    window:`Market-close total return · ${PUBLIC_PACK_FIRST} → ${PUBLIC_PACK_EDITION} · ${PUBLIC_PACK_SESSIONS} valuations per instrument.`,
    ready:"Available for analysis", review:"Under review", check:`QQQ remains under review. Closes matching the issuer in this edition: ${PUBLIC_PACK_QQQ_ISSUER_CLOSES?.agree ?? "—"} of ${PUBLIC_PACK_QQQ_ISSUER_CLOSES?.compared ?? "—"}. SPY returns checked against issuer distributions: ${PUBLIC_PACK_SPY_CHECKED_RETURNS}.`,
    last:"Latest edition", vintage:`Acquired ${PUBLIC_PACK_AVAILABLE_FROM}. Earlier analysis dates require a vintage available by that date.`,
    privacy:"Every portfolio downloads the same file from this website. You can combine the ETFs with private series and choose a source for each holding.",
    license:"Licence and attribution", error:"The pack could not be loaded or verified. Retry or import a local series."},
} as const;
export function PublicHistoryPack({ locale, onLoad, previousName }: {
  locale: Locale; previousName?: string; onLoad: (loader: () => Promise<HistoryDataset>) => Promise<void>;
}) {
  const t = labels[locale];
  const [ageDays] = useState(() => Math.max(0, Math.floor((Date.now() - Date.parse(PUBLIC_PACK_AVAILABLE_FROM + "T00:00:00Z")) / 86_400_000)));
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
    <p className="text-sm">{t.vintage} {ageDays > 0 && (locale === "es" ? `Días desde la adquisición: ${ageDays}. ` : `Days since acquisition: ${ageDays}. `)}{t.privacy}</p>
    <button className="min-h-11 rounded border border-petrol px-4 font-semibold text-petrol" type="button"
      data-pfl-public-history-load="" disabled={busy} onClick={() => void load()}>{busy ? t.pending : t.load}</button>
    {failed && <p role="alert" data-pfl-public-error="">{t.error} {previousName && (locale === "es" ? "Sigue activo el histórico anterior · " : "The previous history is still active · ")}{previousName}</p>}
    <p className="text-xs">ETFIQ · {t.last} {PUBLIC_PACK_EDITION} · <a className="underline" href="https://etfiq.com/license/" rel="noreferrer">{t.license}</a></p>
    <p className="flex flex-wrap gap-x-3 text-xs">{["SPY","QQQ","TLT","GLD","EWJ","FXI"].map(ticker =>
      <a key={ticker} className="inline-flex min-h-7 items-center underline" rel="noreferrer" href={`https://etfiq.com/funds/${ticker.toLowerCase()}`}>{ticker} · ETFIQ</a>)}</p>
  </section>;
}
