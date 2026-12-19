export type ResourceCategory = {
  id: string;
  name: string;
  status: string;
  description: string;
  href: string;
};

export function hasResources(category: ResourceCategory) {
  return category.id === "tradingview" || category.id === "python" || category.id === "stata";
}

export const resourcesContent = {
  es: {
    title: "Recursos",
    eyebrow: "Recursos públicos",
    description: "Mis scripts de TradingView y el código en Python y Stata para comprobar los resultados de mis investigaciones.",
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
    td3: {
      title: "TD3 frente a 14 estrategias de inversión",
      description: "¿Compensa entrenar un modelo para decidir cada semana cuánto invertir en acciones, bonos, oro o bitcoin y cuánto dejar en efectivo? Comparé cinco versiones de TD3 con 14 estrategias sencillas. Por Sharpe, el mejor TD3 quedó décimo de 19 en ambos escenarios de efectivo.",
      materials: "Con el código en Python y las series incluidas puedes comprobar la clasificación de las 19 carteras sin volver a entrenar los modelos. Para reconstruir el estudio desde los datos originales hacen falta históricos adicionales.",
      code: "Ver el código y comprobar los resultados",
      chart: "Valor de la cartera · base 100",
      alt: "Diez entrenamientos de V3 con efectivo al 0 % parten de 100. Tras 228 semanas, sus valores finales van de 115 a 186 aproximadamente. La línea dorada acumula el rendimiento medio semanal.",
    },
    readingTitle: "Ficha de lectura",
    reading: [
      { label: "Qué es", value: "Scripts de TradingView, el código de la evaluación de TD3 en Python y el paquete de Stata para estudiar el cambio de mes." },
      { label: "Para qué sirve", value: "Sirve para encontrar herramientas reales publicadas sin enlaces falsos ni categorías infladas." },
      { label: "Límites", value: "Los recursos son educativos y su disponibilidad depende de cada plataforma externa." },
      { label: "Siguiente paso", value: "Explorar los scripts publicados o volver a mercado, niveles estadísticos y metodología." },
    ],
    categories: [
      { id: "tradingview", name: "TradingView", status: "Disponible", description: "Scripts públicos para niveles, contexto de mercado y seguimiento visual.", href: "#tradingview" },
      { id: "python", name: "Python", status: "Disponible", description: "Código y resultados para evaluar estrategias de inversión en Python.", href: "#python" },
      { id: "r", name: "R", status: "Próximamente", description: "Estadística, visualización y análisis reproducible.", href: "#r" },
      { id: "stata", name: "Stata", status: "Disponible", description: "Paquetes para reproducir mis investigaciones en Stata.", href: "#stata" },
      { id: "cpp", name: "C++", status: "Próximamente", description: "Herramientas futuras para cálculo eficiente y experimentos de bajo nivel.", href: "#cpp" },
    ] satisfies ResourceCategory[],
  },
  en: {
    title: "Resources",
    eyebrow: "Public resources",
    description: "My TradingView scripts and the Python and Stata code for checking the results of my research.",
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
    td3: {
      title: "TD3 versus 14 investment strategies",
      description: "Is it worth training a model to decide each week how much to invest in stocks, bonds, gold or bitcoin and how much to keep in cash? I compared five versions of TD3 with 14 simple strategies. The best TD3 ranked tenth out of 19 by Sharpe ratio in both cash scenarios.",
      materials: "With the Python code and the included return series, you can check the ranking of all 19 portfolios without retraining the models. Rebuilding the study from the original data requires additional market histories.",
      code: "View the code and check the results",
      chart: "Portfolio value · starting at 100",
      alt: "Ten V3 runs with zero-yield cash start at 100. After 228 weeks their ending values range from about 115 to 186. The gold line compounds the average weekly return.",
    },
    readingTitle: "Reading card",
    reading: [
      { label: "What it is", value: "TradingView scripts, the Python code for the TD3 evaluation and the Stata package for studying the turn of the month." },
      { label: "What it is for", value: "It helps find real published tools without fake links or inflated categories." },
      { label: "Limits", value: "The resources are educational and availability depends on each external platform." },
      { label: "Next step", value: "Explore the published scripts or return to market, statistical levels and methodology." },
    ],
    categories: [
      { id: "tradingview", name: "TradingView", status: "Available", description: "Public scripts for levels, market context and visual tracking.", href: "#tradingview" },
      { id: "python", name: "Python", status: "Available", description: "Code and results for evaluating investment strategies in Python.", href: "#python" },
      { id: "r", name: "R", status: "Coming soon", description: "Statistics, visualization and reproducible analysis.", href: "#r" },
      { id: "stata", name: "Stata", status: "Available", description: "Packages for replicating my research in Stata.", href: "#stata" },
      { id: "cpp", name: "C++", status: "Coming soon", description: "Future tools for efficient computation and lower-level experiments.", href: "#cpp" },
    ] satisfies ResourceCategory[],
  },
};
