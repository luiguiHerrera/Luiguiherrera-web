const repo = "https://github.com/luiguiHerrera/drl-portfolio-evaluation";
const revision = "bfd5adf648bd48e8fab30b76e0efe16c1d18aecb";
const file = repo + "/blob/" + revision + "/";
const output = "outputs/paper_seed_aggregated_comparison/";

export const sources = {
  repo: repo + "/tree/" + revision,
  thesis: file + "tfm/main.pdf",
  paper: file + "paper/main.pdf",
  article2024: "https://zaguan.unizar.es/record/136252/files/texto_completo.pdf#page=9",
  article2025: "https://zaguan.unizar.es/record/151593/files/texto_completo.pdf?version=1",
  rankings: file + output + "ranking/seed_aggregated_combined_ranking.csv",
  volatility: file + output + "diagnostics/seed_diversification_effect.csv",
  tests: file + output + "ranking/named_statistical_reference.csv",
  histories: repo + "/tree/" + revision + "/" + output + "histories",
  formulas: file + output + "metadata/methodology.json",
  alignment: file + "outputs/paper_aligned_comparison/audit/old_vs_aligned_summary.md",
  actor: file + "src/models/actor.py#L50-L52",
  critics: file + "src/models/td3_agent.py#L130-L133",
  learning: file + "src/train/train_td3.py#L107-L109",
  mandateFormula: file + "src/analysis/mandate_aware_score.py#L21-L68",
  robustWeights: file + "src/analysis/robust_score.py#L16-L23",
  budgetFigure: file + "paper/figures/training_budget_sharpe_convergence.pdf",
  budget: file + "paper/main.tex#L622-L626",
  weeklyWeights: file + output + "histories/aligned_td3_seed_histories.csv",
  signalRules: file + "src/backtest/dynamic_allocation_benchmarks.py#L39-L118",
  folds: file + "paper/main.tex#L718-L735",
};
