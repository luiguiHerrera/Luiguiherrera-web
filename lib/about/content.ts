import type { Locale } from "@/lib/i18n/locales";

export const aboutLinks = [
  { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/luigui-herrera" },
  { id: "github", label: "GitHub", href: "https://github.com/luiguiHerrera" },
] as const;

const td3Repo = "https://github.com/luiguiHerrera/drl-portfolio-evaluation";
const fragilityRepo = "https://github.com/luiguiHerrera/portfolio-fragility-lab";
const webRepo = "https://github.com/luiguiHerrera/Luiguiherrera-web";

export const aboutContent = {
  es: {
    field: "Investigación cuantitativa",
    name: "Luigui Herrera",
    education: "Doctorando en la Universidad de Huelva (UHU). Máster en Economía, Finanzas y Computación.",
    paragraphs: [
      "Investigo cómo cambian los resultados de una estrategia al incluir costes y compararla con alternativas sencillas en las mismas fechas. También estudio cuánto dura la liquidez visible en el libro de órdenes.",
      "Soy ingeniero químico y asesor financiero certificado MiFID II.",
    ],
    jump: "Ver proyectos y código",
    linkCaptions: { linkedin: "Trayectoria y formación", github: "Proyectos y código" },
    newTab: "Se abre en una pestaña nueva",
    resourceTab: "Nueva pestaña",
    illustrationAlt: "Figura escultórica con distintas caras y pliegues geométricos en marfil y verde bosque.",
    projectsTitle: "Proyectos seleccionados",
    projects: [
      {
        label: "Experimento · ML / DRL",
        title: "TD3 frente a 14 estrategias",
        href: "/investigacion/td3",
        description: "Comparé las estrategias en los mismos 228 viernes. Calculé las métricas por separado para cada una de las 10 semillas antes de promediarlas. La evaluación walk-forward no demostró superioridad de TD3.",
        links: [
          { label: "Estudio y código", href: td3Repo },
          { label: "Validador", href: td3Repo + "/blob/main/scripts/validate_paper_seed_aggregated_comparison.py" },
        ],
      },
      {
        label: "Herramienta · Python",
        title: "Portfolio Fragility Lab",
        href: "/fragilidad-de-portafolio",
        description: "¿Cuánto riesgo aporta cada posición? En esta herramienta separo lo que ocurrió en episodios históricos de lo que ocurriría bajo un escenario hipotético. El ejemplo usa datos sintéticos.",
        links: [
          { label: "Biblioteca", href: fragilityRepo },
          { label: "Método", href: fragilityRepo + "/blob/main/docs/METHODOLOGY.md" },
          { label: "Ejemplo", href: fragilityRepo + "/blob/main/examples/replay_stress_and_composition.py" },
        ],
      },
      {
        label: "Implementación · TypeScript",
        title: "Market Dashboard",
        href: "/dashboard",
        description: "Uso el panel para seguir la volatilidad y los flujos. Una prueba verifica que, si falta historial, el panel no confunda una estimación EWMA con un pronóstico GARCH.",
        links: [
          { label: "Código web", href: webRepo },
          { label: "Pruebas de riesgo", href: webRepo + "/blob/1cec42bd0b219b5ba498e710b3353c781f695ee0/lib/dashboard/risk-models.test.ts" },
        ],
      },
    ],
    market: {
      label: "Microestructura y latencia",
      title: "¿Seguirán ahí las 100 acciones?",
      href: "/investigacion/cien-acciones-nasdaq",
      description: "Reproduje el libro de órdenes del Nasdaq para estudiar la liquidez visible 10 ms después. En seis jornadas de evaluación, añadir el perfil de la cola apenas redujo el error medio de Brier. También medí el tiempo de cálculo por mensaje. No envié órdenes reales.",
      context: "Para situar cada sesión en su contexto, consulto los niveles históricos y el panel de mercado.",
      links: [
        { label: "Estudio del Nasdaq", href: "/investigacion/cien-acciones-nasdaq" },
        { label: "Niveles estadísticos", href: "/analisiscuantitativo" },
        { label: "Panel de mercado", href: "/dashboard" },
      ],
    },
    thinking: "Cómo pienso",
    lead: "Me interesa entender por qué ocurre lo que observo, encontrar una forma de comprobarlo y poder explicarlo con sencillez. Cuando una explicación me convence demasiado, procuro averiguar qué podría estar pasando por alto.",
    questions: [
      {
        title: "¿Por qué ocurre?",
        text: "Encontrar una anomalía en los datos despierta mi curiosidad. Me interesa entender qué podría producirla y en qué condiciones dejaría de existir.",
        example: "Para estudiar el efecto del cambio de mes, comparo la evidencia desde 1950 con la de los últimos diez años.",
        label: "Explorar la anomalía",
        href: "/investigacion/el-fantasma-de-una-anomalia",
      },
      {
        title: "¿Qué cambiaría mi conclusión?",
        text: "Cuando una idea me parece especialmente buena, tengo más cuidado con los supuestos que la sostienen.",
        example: "¿Habría elegido la misma versión de TD3 si el efectivo de la cartera generara intereses? Al comprobarlo, la respuesta fue no.",
        label: "Ver la investigación TD3",
        href: "/investigacion/td3",
      },
      {
        title: "¿Dónde puedo estar equivocado?",
        text: "Me interesa identificar cuánto depende una decisión de que mis estimaciones sean correctas y qué ocurre cuando dejan de serlo.",
        example: "Una cartera aparentemente diversificada puede depender de una misma fuente de riesgo. Por eso analizo cuánto aporta realmente cada posición al riesgo conjunto.",
        label: "Explorar el análisis de riesgo",
        href: "/fragilidad-de-portafolio",
      },
    ],
    why: "¿Por qué esta página web?",
    closing: [
      "Veo los mercados como una figura de muchas dimensiones. Cada variable que calculo me da información sobre alguna de sus caras. El juego consiste en acercarme lo más posible a reconocer qué forma tiene la figura en ese momento de tiempo.",
      "Busco reunir en un mismo lugar lo que uso para hacer seguimiento a mis inversiones: análisis cuantitativo, escenarios y herramientas que voy investigando y construyendo para reconocer patrones en el mercado y entender cómo encajan las distintas caras de esa figura.",
      "También quiero que se entienda de forma sencilla cómo llego a cada observación: qué datos la sostienen, qué límites tiene y qué me llevaría a revisarla.",
      "No ofrezco ningún tipo de asesoramiento financiero a través de esta web. Comparto información para que puedas leerla y decidir, según tu propio criterio, si te resulta útil y cómo usarla.",
    ],
  },
  en: {
    field: "Quantitative Research",
    name: "Luigui Herrera",
    education: "PhD student at the University of Huelva (UHU). MSc in Economics, Finance and Computer Science.",
    paragraphs: [
      "I study how a strategy’s results change when I include trading costs and compare it with simple alternatives over the same dates. I also study how long visible liquidity lasts in an order book.",
      "I’m a chemical engineer and a MiFID II certified financial adviser.",
    ],
    jump: "View projects and code",
    linkCaptions: { linkedin: "Background and education", github: "Projects and code" },
    newTab: "Opens in a new tab",
    resourceTab: "New tab",
    illustrationAlt: "A sculptural figure with different faces and geometric folds in ivory and forest green.",
    projectsTitle: "Selected projects",
    projects: [
      {
        label: "Experiment · ML / DRL",
        title: "TD3 vs. 14 benchmarks",
        href: "/en/research/td3",
        description: "I compared strategies on the same 228 Fridays. I computed metrics for each of the 10 training seeds before averaging them. The walk-forward evaluation did not establish that TD3 was superior.",
        links: [
          { label: "Study and code", href: td3Repo },
          { label: "Validator", href: td3Repo + "/blob/main/scripts/validate_paper_seed_aggregated_comparison.py" },
        ],
      },
      {
        label: "Tool · Python",
        title: "Portfolio Fragility Lab",
        href: "/en/portfolio-fragility",
        description: "How much risk does each position contribute? I use this tool to separate historical replay from hypothetical stress tests. The example runs on synthetic data.",
        links: [
          { label: "Library", href: fragilityRepo },
          { label: "Method", href: fragilityRepo + "/blob/main/docs/METHODOLOGY.md" },
          { label: "Example", href: fragilityRepo + "/blob/main/examples/replay_stress_and_composition.py" },
        ],
      },
      {
        label: "Implementation · TypeScript",
        title: "Market Dashboard",
        href: "/en/dashboard",
        description: "I use the dashboard to track volatility and flows. One test checks that when data are scarce, the site never labels an EWMA estimate as a GARCH forecast.",
        links: [
          { label: "Web code", href: webRepo },
          { label: "Risk tests", href: webRepo + "/blob/1cec42bd0b219b5ba498e710b3353c781f695ee0/lib/dashboard/risk-models.test.ts" },
        ],
      },
    ],
    market: {
      label: "Market microstructure and latency",
      title: "Will those 100 shares still be there?",
      href: "/en/research/one-hundred-nasdaq-shares",
      description: "I replayed the Nasdaq order book to study visible liquidity 10 ms later. Over six evaluation days, adding the queue profile barely reduced the average Brier score. I also measured processing time per message. I sent no live orders.",
      context: "I use historical price levels and the market dashboard to put each session in context.",
      links: [
        { label: "Nasdaq study", href: "/en/research/one-hundred-nasdaq-shares" },
        { label: "Statistical levels", href: "/en/quantitative-analysis" },
        { label: "Market dashboard", href: "/en/dashboard" },
      ],
    },
    thinking: "How I think",
    lead: "I want to understand why something happens, find a way to test my explanation and put it in simple terms. When an explanation feels especially convincing, I try to work out what I might be overlooking.",
    questions: [
      {
        title: "Why does it happen?",
        text: "Finding an anomaly in the data makes me curious. I want to understand what might cause it and under what conditions it might disappear.",
        example: "To study the turn-of-the-month effect, I compare the evidence since 1950 with the evidence from the last ten years of the sample.",
        label: "Explore the anomaly",
        href: "/en/research/the-ghost-of-an-anomaly",
      },
      {
        title: "What would change my conclusion?",
        text: "When an idea seems particularly good to me, I take a closer look at the assumptions behind it.",
        example: "Would I have chosen the same version of TD3 if the cash in the portfolio had earned interest? When I tested it, the answer was no.",
        label: "Read the TD3 study",
        href: "/en/research/td3",
      },
      {
        title: "Where might I be wrong?",
        text: "I want to know how much a decision depends on my estimates being right and what happens when they’re wrong.",
        example: "A portfolio that looks diversified can still depend on a single source of risk. That’s why I look at how much each position actually contributes to overall portfolio risk.",
        label: "Explore the risk analysis",
        href: "/en/portfolio-fragility",
      },
    ],
    why: "Why this website?",
    closing: [
      "I see markets as a figure with many dimensions. Each variable I calculate gives me information about one of its faces. The game is to get as close as possible to recognizing what shape the figure has at that moment in time.",
      "I want to bring together in one place what I use to keep track of my investments: quantitative analysis, scenarios and the tools I am researching and building to recognize patterns in the market and understand how the different faces of that figure fit together.",
      "I also want to make it easy to understand how I arrive at each observation: what data supports it, what its limits are and what would lead me to revise it.",
      "I don’t provide any kind of financial advice through this website. I share information so you can read it and use your own judgment about whether and how to apply it.",
    ],
  },
} satisfies Record<Locale, object>;
