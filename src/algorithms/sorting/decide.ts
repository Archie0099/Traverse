import type { Decision } from "../../core/types";

export function yesNo(ask: string, yes: boolean, because: string): Decision {
  return { ask, options: ["Yes", "No"], answer: yes ? 0 : 1, because };
}

/** The question every swap-based sort asks about a pair, smaller index first. */
export function swapIf(swap: boolean, x: number, y: number): Decision {
  return yesNo(`Do ${x} and ${y} swap?`, swap, swap ? `${x} is bigger than ${y}, so they swap.` : `${x} is not bigger than ${y}, so they stay put.`);
}
