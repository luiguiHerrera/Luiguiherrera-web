export type PracticeLocale = "es" | "en";
export const currencies = ["COP", "USD", "EUR"] as const;
export type Currency = typeof currencies[number];
export const caseIds = ["debt", "offer", "property", "etf", "portfolio"] as const;
export type CaseId = typeof caseIds[number];
export type Choice = 0 | 1 | 2;

export const cases = {
  debt: {
    currency: "COP", savings: 25_000_000, balance: 20_000_000, fund: 5_000_000,
    monthlyPayment: 1_100_000, essential: 5_000_000, monthlyFreeAfterPayment: 600_000,
    debtAnnualRate: 27, expectedAnnualRate: 15, lockDays: 90, amortizationShare: 40,
  },
  offer: { currency: "USD", minimum: 20_000, offeredAnnualRate: 24, referralRate: 3, noticeDays: 60 },
  property: {
    currency: "COP", price: 600_000_000, cash: 280_000_000, downPayment: 240_000_000, financing: 360_000_000,
    payment: 4_200_000, rent: 3_600_000, hoa: 450_000, vacancy: 1, taxAndMaintenance: 7_000_000, extraMaintenance: 0,
  },
  etf: {
    currency: "COP", capital: 80_000_000, tolerance: 15, drop: 30, firstTranche: 50,
    horizonYears: 5, regularContribution: 2_000_000,
  },
  portfolio: { currency: "USD", capital: 500_000, goal: 150_000, months: 24, tolerance: 18 },
} as const satisfies Record<CaseId, { currency: Currency } & Record<string, Currency | number>>;

export const assets = ["sp500", "emerging", "gold", "crypto", "bonds", "reit", "cash"] as const;
export type Asset = typeof assets[number];
export const weights = { sp500: 25, emerging: 10, gold: 15, crypto: 10, bonds: 25, reit: 5, cash: 10 };
export const defaultShocks: Record<Asset, number> = { sp500: 25, emerging: 30, gold: 12, crypto: 55, bonds: 8, reit: 30, cash: 0 };
export const growthWeights: Record<Asset, number> = { sp500: 33, emerging: 10, gold: 10, crypto: 17, bonds: 20, reit: 5, cash: 5 };
