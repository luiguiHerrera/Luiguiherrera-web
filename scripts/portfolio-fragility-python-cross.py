"""Project the pinned Python implementation onto the cross-language comparison."""
import json
import sys

from portfolio_fragility.observed_metrics import (
    daily_session_issue,
    observed_correlations,
    observed_covariance_stress,
    observed_drawdown,
    observed_risk,
)


def compare_fields(case):
    ids = [f"A{i:02}" for i in range(len(case["weights"]))]
    weights = case["weights"]
    covariance = case["covariance"]
    stress = observed_covariance_stress(ids, weights, covariance, case["multiplier"], case["convergence"])
    return {
        "id": case["id"],
        "base": observed_risk(ids, weights, covariance),
        "pairs": observed_correlations(ids, covariance),
        "stress": stress,
        "alternate": observed_risk(ids, case["alternate"], covariance),
        "drawdown": observed_drawdown(case["history"]["dates"], case["history"]["wealth"]),
        "calendar": daily_session_issue(case["history"]["dates"], case["history"]["declarations"]),
    }


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        for line in source:
            print(json.dumps(compare_fields(json.loads(line)), allow_nan=False, separators=(",", ":")))
