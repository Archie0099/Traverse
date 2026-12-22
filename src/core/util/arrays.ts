import type { ArrayOrder } from "../types";
import { makeRng, shuffled } from "./rng";

export const ORDERS: { id: ArrayOrder; name: string }[] = [
  { id: "random", name: "Random" },
  { id: "nearly", name: "Nearly sorted" },
  { id: "reversed", name: "Reversed" },
  { id: "few", name: "Few distinct values" },
];

/** A starting array of values in 1..n. Same size, seed and order always give the same array. */
export function makeArray(n: number, seed: number, order: ArrayOrder): number[] {
  const rng = makeRng(seed);
  if (order === "reversed") return Array.from({ length: n }, (_, i) => n - i);
  if (order === "few") {
    const levels = 5;
    return shuffled(n, rng).map((v) => Math.max(1, Math.round((Math.ceil((v / n) * levels) / levels) * n)));
  }
  if (order === "nearly") {
    const a = Array.from({ length: n }, (_, i) => i + 1);
    // displace roughly one value in eight, each by only a few slots
    for (let k = Math.max(1, Math.round(n / 8)); k > 0; k--) {
      const i = rng.int(n - 1);
      const j = Math.min(n - 1, i + 1 + rng.int(4));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  return shuffled(n, rng);
}
