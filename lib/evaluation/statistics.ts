// SPDX-License-Identifier: AGPL-3.0-or-later
// Invert Pr[X >= k] on [0, k/n]. Above k the recurrence decreases.
export function lower(k: number, n: number, alpha: number) {
    if (!k) return 0;
    let coefficient = 0;
    for (let i = 1; i <= k; i++) coefficient += Math.log((n - i + 1) / i);
    let lo = 0, hi = k / n;
    for (let step = 0; step < 48; step++) {
        const p = (lo + hi) / 2;
        let term = Math.exp(coefficient + k * Math.log(p) + (n - k) * Math.log1p(-p));
        let tail = term;
        for (let j = k; j < n && term; j++) {
            term *= (n - j) * p / ((j + 1) * (1 - p));
            tail += term;
        }
        if (tail < alpha) lo = p;
        else hi = p;
    }
    return lo;
}

export function bounds(n: number, accepted: number, gains: number, losses: number, count: number) {
    const z = 1.959963984540054, rate = accepted / n, d = z * z / n;
    const mid = (rate + d / 2) / (1 + d);
    const radius = z * Math.sqrt((rate * (1 - rate) + d / 4) / n) / (1 + d);
    const alpha = 0.05 / (3 * count);
    return {
        rate, wilson95: [Math.max(0, mid - radius), Math.min(1, mid + radius)],
        absoluteBps: Math.floor(10000 * lower(accepted, n, alpha)),
        pairedBps: Math.floor(10000 * (lower(gains, n, alpha) + lower(n - losses, n, alpha) - 1))
    };
}
