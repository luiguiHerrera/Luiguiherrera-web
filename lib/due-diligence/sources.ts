import type { Context, Locale } from "./model.ts";
import { regulatoryContext } from "./model.ts";
import { local, type Bilingual } from "./check-copy.ts";

const sources = {
  cnmvRegister: { label: ["CNMV · Registros oficiales", "CNMV · Official registers"], url: "https://www.cnmv.es/portal/consultas/busquedaporentidad" },
  cnmvWarnings: { label: ["CNMV · Advertencias", "CNMV · Investor warnings"], url: "https://www.cnmv.es/portal/advertencias" },
  cnmvInvestor: { label: ["CNMV · Atención al inversor", "CNMV · Investor enquiries"], url: "https://www.cnmv.es/portal/inversor/consultas" },
  bde: { label: ["Banco de España · Registros de entidades", "Banco de España · Register of institutions"], url: "https://www.bde.es/wbe/es/punto-informacion/contenidos/registros/registros-entidades/" },
  incibe: { label: ["INCIBE · Ayuda en ciberseguridad (017)", "INCIBE · Cybersecurity helpline (017)"], url: "https://www.incibe.es/linea-de-ayuda-en-ciberseguridad" },
  police: { label: ["Guardia Civil · Opciones de denuncia telemática", "Guardia Civil · Online reporting options"], url: "https://web.guardiacivil.es/es/tramites/denuncias/denuncia-electronica/" },
  authorities: { label: ["ESMA · Autoridades nacionales y registros", "ESMA · National authorities and registers"], url: "https://www.esma.europa.eu/investor-corner/is-the-firm-regulated" },
  esmaRegister: { label: ["ESMA · Registros por actividad, incluido MiCA", "ESMA · Registers by activity, including MiCA"], url: "https://www.esma.europa.eu/publications-and-data/databases-and-registers" },
  euInvestor: { label: ["ESMA · Protección del inversor", "ESMA · Investor Corner"], url: "https://www.esma.europa.eu/investor-corner" },
  fraudGuide: { label: ["CNMV · Guía sobre estafas y fraudes", "CNMV · Fraud and scams guide (Spanish)"], url: "https://www.cnmv.es/DocPortal/Publicaciones/Guias/Guia_Estafas_y_fraudes.pdf" },
  esaFraud: { label: ["Autoridades europeas · Fraudes en línea", "European supervisory authorities · Online fraud"], url: "https://www.esma.europa.eu/press-news/esma-news/esas-publish-key-tips-help-consumers-detect-prevent-and-act-online-frauds-and" },
  mifidArticle: { label: ["ESMA · Artículo 25 de MiFID II", "ESMA · MiFID II Article 25"], url: "https://www.esma.europa.eu/publications-and-data/interactive-single-rulebook/mifid-ii/article-25-assessment-suitability-and" },
  mifid: { label: ["CNMV · Guía de derechos MiFID", "CNMV · Guide to MiFID rights (Spanish)"], url: "https://www.cnmv.es/DocPortal/Publicaciones/Guias/LaProteccionDeMiFID.pdf" },
} satisfies Record<string, { label: Bilingual; url: string }>;

export type SourceId = keyof typeof sources;
export const sourceGroups = {
  es: ["cnmvRegister", "cnmvWarnings", "cnmvInvestor", "bde", "incibe", "police"],
  eu: ["authorities", "esmaRegister", "euInvestor"],
} as const satisfies Record<string, readonly SourceId[]>;

export function sourceLink(key: SourceId, locale: Locale) {
  return { label: local(sources[key].label, locale), url: sources[key].url };
}

export function reviewSources(context: Context): SourceId[] {
  const regime = regulatoryContext(context);
  if (context.jurisdiction === "es") {
    const base: SourceId[] = ["cnmvRegister", "cnmvWarnings", "cnmvInvestor"];
    if (context.product === "broker" || context.product === "property" || context.product === "private") base.push("bde");
    if (regime.mica || context.product === "crypto") base.push("esmaRegister");
    if (regime.mifid) base.push("mifid", "mifidArticle");
    return base;
  }
  if (context.jurisdiction === "eu") return regime.mifid ? [...sourceGroups.eu, "mifidArticle"] : [...sourceGroups.eu];
  return [];
}
