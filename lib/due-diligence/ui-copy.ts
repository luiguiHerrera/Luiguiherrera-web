import type { Bilingual } from "./check-copy.ts";
import type { Dimension, Jurisdiction, Product, Service, State } from "./model.ts";

export const productNames: Record<Product, Bilingual> = {
  broker: ["Bróker o intermediario financiero", "Broker or financial intermediary"],
  instrument: ["Fondo, ETF u otro instrumento", "Fund, ETF or other financial instrument"],
  crypto: ["Criptoactivos o plataforma digital", "Crypto-assets or digital platform"],
  property: ["Inversión inmobiliaria", "Property investment"],
  private: ["Inversión privada o de un tercero", "Private investment or third-party offer"],
  other: ["Otra propuesta o producto desconocido", "Other or unknown offer"],
};
export const jurisdictionNames: Record<Jurisdiction, Bilingual> = {
  es: ["España", "Spain"],
  eu: ["Otro país de la Unión Europea", "Another EU country"],
  other: ["Otra jurisdicción", "Another jurisdiction"],
  unknown: ["Desconocida", "Unknown"],
};
export const serviceNames: Record<Service, Bilingual> = {
  unknown: ["Por identificar", "To be identified"],
  orders: ["Órdenes sobre instrumentos financieros", "Orders in financial instruments"],
  advice: ["Asesoramiento sobre instrumentos financieros", "Advice on financial instruments"],
  discretionary: ["Gestión de carteras de instrumentos financieros", "Portfolio management of financial instruments"],
  "crypto-service": ["Servicio de criptoactivos por un proveedor", "Crypto-asset service provided by a firm"],
  direct: ["Operación directa sin custodia por terceros", "Direct transaction without third-party custody"],
  pooled: ["Operación colectiva o intermediada", "Pooled or intermediated transaction"],
};
export const dimensionNames: Record<Dimension, Bilingual> = {
  identity: ["Entidad e identidad", "Firm and identity"],
  product: ["Producto y estructura financiera", "Product and financial structure"],
  custody: ["Custodia y liquidez", "Custody and liquidity"],
  conduct: ["Conducta e incentivos", "Conduct and incentives"],
  fit: ["Adecuación al inversor", "Fit for the investor"],
};
export const stateNames: Record<State, Bilingual> = {
  pending: ["Pendiente de comprobar", "Pending verification"],
  checked: ["Comprobado por el usuario", "Checked by the user"],
  discrepancy: ["Discrepancia identificada", "Discrepancy identified"],
  na: ["No aplicable", "Not applicable"],
};
export const stateTotals: Record<State, Bilingual> = {
  pending: ["Pendientes", "Pending"],
  checked: ["Comprobadas", "Checked"],
  discrepancy: ["Discrepancias", "Discrepancies"],
  na: ["No aplicables", "Not applicable"],
};
export const limits: Bilingual = [
  "Las respuestas y fuentes consultadas se declaran por el usuario. Esta herramienta no realiza comprobaciones oficiales, no certifica la operación ni recomienda invertir.",
  "The user reports their answers and the sources consulted. This tool does not perform official checks, certify the transaction or recommend investing.",
];
export const registerNote: Bilingual = [
  "La ausencia de advertencias públicas no acredita autorización, legitimidad ni seguridad. Comprueba el permiso, su alcance y la identidad de quien te contacta por separado.",
  "A lack of public warnings does not establish authorization, legitimacy or safety. Check the permission, its scope and the identity of the person contacting you separately.",
];
export const localAuthority: Bilingual = [
  "Identifica primero el servicio y el país desde el que se presta y en el que se ofrece. Consulta al supervisor de esa actividad y territorio.",
  "First identify the service, where it is provided from and where it is offered. Consult the authority for that activity and territory.",
];
export const independent: Bilingual = ["Fuente independiente consultada (declarado por ti)", "Independent source consulted (self-reported)"];
export const absentAuthorization: Bilingual = [
  "Confirmé con el supervisor que el servicio exige autorización y el proveedor no la tiene.",
  "I confirmed with the authority that this service requires authorization and the provider does not have it.",
];
export const noCustody: Bilingual = [
  "Disponible solo para una operación directa sin custodia por terceros.",
  "Available only for a direct transaction without third-party custody.",
];
export const reportLabels = {
  title: ["Informe de diligencia previa", "Due diligence report"],
  urgent: ["Acciones prioritarias", "Priority actions"],
  differences: ["Discrepancias por aclarar", "Discrepancies to resolve"],
  documents: ["Documentación que conviene solicitar", "Documents to request"],
  pending: ["Verificaciones pendientes", "Checks still pending"],
  fit: ["Adecuación por revisar", "Investor fit to review"],
  sources: ["Fuentes oficiales pertinentes", "Relevant official sources"],
} as const satisfies Record<string, Bilingual>;
