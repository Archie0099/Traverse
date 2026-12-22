import type { ArrayOrder } from "../core/types";
import { SORT_ALGOS } from "../algorithms/sorting";
import { countOps } from "../controllers/sort";
import { makeArray } from "../core/util/arrays";

export const GROWTH_SIZES = [8, 16, 32, 64, 128];
const SEEDS = [11, 22, 33];

export interface GrowthLine {
  id: string;
  name: string;
  /** Average operations at each of GROWTH_SIZES. */
  ops: number[];
  /** How many times more work the sort needs each time the array doubles. */
  doubling: number;
}

const cache = new Map<ArrayOrder, GrowthLine[]>();

/** Measured cost of every sort as the array grows, averaged over a few arrays. */
export function growth(order: ArrayOrder): GrowthLine[] {
  const known = cache.get(order);
  if (known) return known;
  const lines = SORT_ALGOS.map((a) => {
    const ops = GROWTH_SIZES.map((n) => {
      const runs = SEEDS.map((seed) => countOps(a, makeArray(n, seed, order)));
      return runs.reduce((sum, r) => sum + r.comparisons + r.writes, 0) / runs.length;
    });
    return { id: a.id, name: a.name, ops, doubling: Math.cbrt(ops[4] / Math.max(1, ops[1])) };
  });
  cache.set(order, lines);
  return lines;
}
