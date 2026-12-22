import { diagnosticMinutes } from "../../diagnostic/types.ts";

export const es = {
  layout: {
    brand: "Market Lab",
    cta: "Comenzar",
    nav: {
      home: "Home",
      start: "Finanzas personales",
      investor: "Inversionista",
      diagnostic: "Diagnóstico",
      research: "Investigación",
      protection: "Protección",
      resources: "Recursos",
      about: "Sobre mí",
    },
    diagnosticMenuItem: { href: "/diagnostico", label: "Diagnóstico del inversionista", shortLabel: "Diagnóstico", description: "Explora tu capacidad financiera y tolerancia al riesgo." },
    startItems: [
      { href: "/diagnostico?mode=quick", label: "Diagnóstico rápido", shortLabel: "Rápido", description: "Lectura compacta de horizonte, liquidez, tolerancia y sesgos." },
      { href: "/diagnostico?mode=complete", label: "Diagnóstico completo", shortLabel: "Completo", description: "Evaluación más profunda por capacidad, objetivos, conducta y consistencia." },
      { href: "/presupuesto", label: "Presupuesto personal", shortLabel: "Presupuesto", description: "Ordena ingresos, gastos, protección, disfrute, inversión y crecimiento." },
      { href: "/deudas", label: "Gestión de deudas", shortLabel: "Deudas", description: "Revisa si tus deudas están compitiendo contra tu flujo y tu capacidad de invertir." },
      { href: "/simuladordedecisiones", label: "Simulador de decisiones financieras", shortLabel: "Simulador", description: "Casos cortos para entrenar preguntas antes de poner dinero en riesgo." },
      { href: "/protege-tu-dinero", label: "Protege tu dinero", shortLabel: "Protección", description: "Comprueba una propuesta antes de invertir." },
    ],
    investorItems: [
      { href: "/dashboard", label: "Dashboard de mercado", shortLabel: "Dashboard", description: "Volatilidad, rotación sectorial, flujos y lecturas cruzadas." },
      { href: "/analisisyperpectivas", label: "Análisis y perspectivas", shortLabel: "Análisis y perspectivas", description: "Lecturas de mercado, flujos, riesgo y activos multi-mercado." },
      { href: "/analisiscuantitativo", label: "Análisis cuantitativo", shortLabel: "Análisis", description: "Precio, niveles históricos, riesgo, estacionalidad y correlaciones." },
      { href: "/tendencias", label: "Tendencias", shortLabel: "Tendencias", description: "Mapas editoriales y vehículos observables." },
      { href: "/fragilidad-de-portafolio", label: "Fragilidad de portafolio", shortLabel: "Fragilidad", description: "Concentración, comportamiento histórico, stress y contrafactuales sin subir el portafolio." },
    ],
    researchItems: [
      { href: "/investigacion/cien-acciones-nasdaq", label: "¿Pueden desaparecer 100 acciones antes de que parpadees?", shortLabel: "100 acciones", description: "Qué revela la cola de órdenes sobre la liquidez visible diez milisegundos después." },
      { href: "/investigacion/el-fantasma-de-una-anomalia", label: "El fantasma de una anomalía", shortLabel: "TOM decay", description: "Cuánto de la prima turn-of-the-month sigue perteneciendo al mercado actual." },
      { href: "/investigacion/td3", label: "Evaluación realista de claims DRL", shortLabel: "TD3", description: "Costes, cash explícito, benchmarks comparables y validación estadística." },
    ],
    diagnosticItems: [
      { href: "/diagnostico?mode=quick", label: "Diagnóstico rápido", shortLabel: "Rápido", minutes: diagnosticMinutes.quick, description: "Lectura compacta de horizonte, liquidez, tolerancia y sesgos principales." },
      { href: "/diagnostico?mode=complete", label: "Diagnóstico completo", shortLabel: "Completo", minutes: diagnosticMinutes.complete, description: "Evaluación más profunda por capacidad, objetivos, conducta y consistencia." },
    ],
    protectionItems: [
      { href: "/simuladordedecisiones", label: "Simulador de decisiones financieras", shortLabel: "Simulador", description: "Casos cortos para entrenar preguntas antes de poner dinero en riesgo." },
      { href: "/protege-tu-dinero", label: "Protege tu dinero", shortLabel: "Protección", description: "Revisa una propuesta o consulta cómo actuar si ya entregaste dinero." },
    ],
    resourcesItems: [
      { href: "/recursos#tradingview", label: "TradingView", shortLabel: "TradingView", description: "Scripts públicos para niveles, contexto de mercado y seguimiento visual." },
      { href: "/recursos#python", label: "Python", shortLabel: "Python", description: "Código y resultados de la evaluación de TD3." },
      { href: "/recursos#r", label: "R", shortLabel: "R", description: "Estadística, visualización y análisis reproducible." },
      { href: "/recursos#stata", label: "Stata", shortLabel: "Stata", description: "Econometría aplicada y plantillas académicas." },
      { href: "/recursos#cpp", label: "C++", shortLabel: "C++", description: "Cálculo eficiente y experimentos de bajo nivel." },
    ],
    footerText: "Herramientas educativas para ordenar contexto, riesgo y proceso. El control final siempre queda en manos del inversionista.",
    methodology: "Metodología",
    trends: "Tendencias",
    legal: "Legal",
  },
};
