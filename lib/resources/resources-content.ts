export type ResourceCategory = {
  id: string;
  name: string;
  status: string;
  description: string;
  href: string;
};

export function hasResources(category: ResourceCategory) {
  return category.id === "tradingview" || category.id === "stata";
}

export const resourcesContent = {
  es: {
    title: "Recursos",
    eyebrow: "Recursos públicos",
    description: "Mis scripts open-source de TradingView y mis herramientas de replicación en Stata.",
    sectionId: "herramientas",
    sectionEyebrow: "Tipos de herramienta",
    sectionTitle: "Elige el lenguaje o plataforma",
    published: "Publicado",
    open: "Ver en TradingView",
    replication: {
      category: "Replicación científica",
      description: "Con qtomdecay puedes repetir el análisis de El fantasma de una anomalía y comprobar cómo cambió la ventaja de invertir en el cambio de mes, tanto en el S&P 500 como en la serie estadounidense de Kenneth French.",
      materials: "El ZIP incluye el comando de Stata, el motor Python, el .do que ejecuta ambas muestras, los dos archivos de datos congelados y las pruebas para verificar los resultados.",
      download: "Descargar el paquete (.zip)",
      study: "Leer la investigación",
      chart: "Rendimiento medio por sesión",
      alt: "Rendimiento medio del S&P 500 alrededor del cierre de mes en cinco periodos. La franja dorada marca las cuatro sesiones del estudio.",
    },
    readingTitle: "Ficha de lectura",
    reading: [
      { label: "Qué es", value: "Un catálogo de recursos públicos para inversionistas, incluyendo scripts de TradingView y el paquete Stata-Python de mi investigación sobre el cambio de mes." },
      { label: "Para qué sirve", value: "Sirve para encontrar herramientas reales publicadas sin enlaces falsos ni categorías infladas." },
      { label: "Límites", value: "Los recursos son educativos y su disponibilidad depende de cada plataforma externa." },
      { label: "Siguiente paso", value: "Explorar los scripts publicados o volver a mercado, niveles estadísticos y metodología." },
    ],
    categories: [
      { id: "tradingview", name: "TradingView", status: "Disponible", description: "Scripts públicos para niveles, contexto de mercado y seguimiento visual.", href: "#tradingview" },
      { id: "python", name: "Python", status: "Próximamente", description: "Cuadernos de investigación, simuladores y herramientas de análisis.", href: "#python" },
      { id: "r", name: "R", status: "Próximamente", description: "Estadística, visualización y análisis reproducible.", href: "#r" },
      { id: "stata", name: "Stata", status: "Disponible", description: "Paquetes para reproducir mis investigaciones en Stata.", href: "#stata" },
      { id: "cpp", name: "C++", status: "Próximamente", description: "Herramientas futuras para cálculo eficiente y experimentos de bajo nivel.", href: "#cpp" },
    ] satisfies ResourceCategory[],
  },
  en: {
    title: "Resources",
    eyebrow: "Public resources",
    description: "My open-source TradingView scripts and my research replication tools for Stata.",
    sectionId: "tools",
    sectionEyebrow: "Tool types",
    sectionTitle: "Choose the language or platform",
    published: "Published",
    open: "View on TradingView",
    replication: {
      category: "Research replication",
      description: "Use qtomdecay to reproduce The Ghost of an Anomaly and see how the turn-of-the-month premium changed over time in the S&P 500 and Kenneth French’s US market series.",
      materials: "The ZIP includes the Stata command, the Python engine, the do-file that runs both samples, the two frozen datasets and the tests for checking the results.",
      download: "Download the package (.zip)",
      study: "Read the study",
      chart: "Mean return per trading session",
      alt: "Mean S&P 500 return around month-end across five periods. The gold band marks the four trading sessions in the study.",
    },
    readingTitle: "Reading card",
    reading: [
      { label: "What it is", value: "A catalog of public resources for investors, including TradingView scripts and the Stata–Python package for my research on the turn of the month." },
      { label: "What it is for", value: "It helps find real published tools without fake links or inflated categories." },
      { label: "Limits", value: "The resources are educational and availability depends on each external platform." },
      { label: "Next step", value: "Explore the published scripts or return to market, statistical levels and methodology." },
    ],
    categories: [
      { id: "tradingview", name: "TradingView", status: "Available", description: "Public scripts for levels, market context and visual tracking.", href: "#tradingview" },
      { id: "python", name: "Python", status: "Coming soon", description: "Research notebooks, simulators and analysis utilities.", href: "#python" },
      { id: "r", name: "R", status: "Coming soon", description: "Statistics, visualization and reproducible analysis.", href: "#r" },
      { id: "stata", name: "Stata", status: "Available", description: "Packages for replicating my research in Stata.", href: "#stata" },
      { id: "cpp", name: "C++", status: "Coming soon", description: "Future tools for efficient computation and lower-level experiments.", href: "#cpp" },
    ] satisfies ResourceCategory[],
  },
};
