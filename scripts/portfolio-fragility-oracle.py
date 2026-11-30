"""Deterministic independent NumPy oracle. Emits JSON Lines, no app imports."""

import json
import sys

import numpy as np


SEED = 20261130
CASES = 10_000


def assess(weights, covariance):
    product = covariance @ weights
    variance = float(weights @ product)
    if variance <= 0:
        return None
    volatility = np.sqrt(variance)
    marginal = product / volatility
    components = weights * marginal
    return {
        "variance": variance,
        "volatility": float(volatility),
        "marginal": marginal.tolist(),
        "component": components.tolist(),
        "percentage": (components / volatility).tolist(),
        "diversification": float((weights @ np.sqrt(np.diag(covariance))) / volatility),
    }


def cases():
    rng = np.random.default_rng(SEED)
    for index in range(CASES):
        size = 1 + index % 10
        rank = 1 + index // 10 % size
        factors = rng.normal(size=(size, rank))
        factors /= np.linalg.norm(factors, axis=1)[:, None]
        correlation = factors @ factors.T
        np.fill_diagonal(correlation, 1)
        volatility = rng.uniform(0.03, 0.9, size)
        if index % 7 == 0 and size > 1:
            volatility[-1] = 0
        raw = rng.uniform(0.05, 2, size)
        weights = raw / raw.sum()
        covariance = np.outer(volatility, volatility) * correlation
        shock = rng.uniform(-1, 0.8, size)
        convergence = (0, 0.35, 1)[index % 3]
        if index % 17 == 0:
            multiplier = np.zeros(size)
        elif index % 2 == 0:
            multiplier = np.full(size, 1.5)
        else:
            multiplier = rng.uniform(0, 3, size)
            multiplier[0] = 0
        stressed_correlation = (1 - convergence) * correlation + convergence
        stressed_deviation = volatility * multiplier
        stressed = np.outer(stressed_deviation, stressed_deviation) * stressed_correlation
        target = (0, 0.4, 1)[index % 3] if size > 1 else 1
        alternate = weights.copy()
        if size > 1:
            alternate[1:] = alternate[1:] / alternate[1:].sum() * (1 - target)
            alternate[0] = target
        hhi = float(weights @ weights)
        yield {
            "id": index,
            "raw": raw.tolist(),
            "weights": weights.tolist(),
            "covariance": covariance.tolist(),
            "correlation": correlation.tolist(),
            "volatility": volatility.tolist(),
            "shock": shock.tolist(),
            "convergence": convergence,
            "multiplier": multiplier.tolist(),
            "stress_return": float(weights @ shock),
            "stressed": stressed.tolist(),
            "risk": assess(weights, covariance),
            "stressed_risk": assess(weights, stressed),
            "hhi": hhi,
            "effective": 1 / hhi,
            "target": target,
            "alternate": alternate.tolist(),
            "alternate_risk": assess(alternate, covariance),
            "permutation": rng.permutation(size).tolist(),
        }


if __name__ == "__main__":
    print(f"NumPy {np.__version__}, seed={SEED}, portfolios={CASES}", file=sys.stderr)
    for case in cases():
        print(json.dumps(case, allow_nan=False, separators=(",", ":")))
