import { diagnosticMinutes } from "../../diagnostic/types.ts";

export const en = {
  layout: {
    brand: "Market Lab",
    cta: "Start",
    nav: {
      home: "Home",
      start: "Personal finance",
      investor: "Investor",
      diagnostic: "Diagnostic",
      research: "Research",
      protection: "Protection",
      resources: "Resources",
      about: "About me",
    },
    diagnosticMenuItem: { href: "/en/diagnostic", label: "Investor diagnostic", shortLabel: "Diagnostic", description: "Explore your financial capacity and risk tolerance." },
    startItems: [
      { href: "/en/diagnostic?mode=quick", label: "Quick diagnostic", shortLabel: "Quick", description: "Compact read on horizon, liquidity, tolerance and biases." },
      { href: "/en/diagnostic?mode=complete", label: "Full diagnostic", shortLabel: "Full", description: "Deeper assessment across capacity, goals, behavior and consistency." },
      { href: "/en/budget", label: "Personal budget", shortLabel: "Budget", description: "Organize income, expenses, protection, enjoyment, investing, and growth." },
      { href: "/en/debt", label: "Debt management", shortLabel: "Debt", description: "Check whether your debt is competing with cash flow and your ability to invest." },
      { href: "/en/financial-decision-simulator", label: "Financial decision simulator", shortLabel: "Simulator", description: "Short cases to train better questions before putting money at risk." },
      { href: "/en/protect-your-money", label: "Protect your money", shortLabel: "Protection", description: "Check an offer before investing." },
    ],
    investorItems: [
      { href: "/en/dashboard", label: "Market dashboard", shortLabel: "Dashboard", description: "Volatility, sector rotation, flows and cross-readings." },
      { href: "/en/reports", label: "Reports", shortLabel: "Reports", description: "Editorial read on regime, ETFs, sectors, levels and seasonality." },
      { href: "/en/quantitative-analysis", label: "Quantitative analysis", shortLabel: "Analysis", description: "Price, historical levels, risk, seasonality and correlations." },
      { href: "/en/trends", label: "Trends", shortLabel: "Trends", description: "Editorial maps and observable vehicles." },
      { href: "/en/portfolio-fragility", label: "Portfolio fragility", shortLabel: "Fragility", description: "Concentration, historical behavior, stress, and counterfactuals without uploading the portfolio." },
    ],
    researchItems: [
      { href: "/en/research/one-hundred-nasdaq-shares", label: "Can 100 shares vanish before you blink?", shortLabel: "100 shares", description: "What the order queue reveals about visible liquidity ten milliseconds later." },
      { href: "/en/research/the-ghost-of-an-anomaly", label: "The Ghost of an Anomaly", shortLabel: "TOM decay", description: "How much of the turn-of-the-month premium still belongs to today's market." },
      { href: "/en/research/td3", label: "Realistic evaluation of DRL portfolio claims", shortLabel: "TD3", description: "Costs, explicit cash, matched benchmarks and statistical validation." },
    ],
    diagnosticItems: [
      { href: "/en/diagnostic?mode=quick", label: "Quick diagnostic", shortLabel: "Quick", minutes: diagnosticMinutes.quick, description: "A concise investor read for horizon, liquidity, tolerance and key biases." },
      { href: "/en/diagnostic?mode=complete", label: "Full diagnostic", shortLabel: "Full", minutes: diagnosticMinutes.complete, description: "A deeper block-by-block assessment across capacity, goals and behavior." },
    ],
    protectionItems: [
      { href: "/en/financial-decision-simulator", label: "Financial decision simulator", shortLabel: "Simulator", description: "Short cases to train better questions before putting money at risk." },
      { href: "/en/protect-your-money", label: "Protect your money", shortLabel: "Protection", description: "Review an offer or see what to do after sending money." },
    ],
    resourcesItems: [
      { href: "/en/resources#tradingview", label: "TradingView", shortLabel: "TradingView", description: "Public scripts for levels, market context and visual tracking." },
      { href: "/en/resources#python", label: "Python", shortLabel: "Python", description: "Code and results from the TD3 evaluation." },
      { href: "/en/resources#r", label: "R", shortLabel: "R", description: "Statistics, visualization and reproducible analysis." },
      { href: "/en/resources#stata", label: "Stata", shortLabel: "Stata", description: "Applied econometrics and academic templates." },
      { href: "/en/resources#cpp", label: "C++", shortLabel: "C++", description: "Efficient computation and lower-level experiments." },
    ],
    footerText: "Educational tools to organize context, risk and process. Final control always stays with the investor.",
    methodology: "Methodology",
    trends: "Trends",
    legal: "Legal",
  },
};
