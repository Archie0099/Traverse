import type { SortingAlgorithm, SortOp } from "../../core/types";
import { yesNo } from "./decide";

const pseudocode = [
  "function InsertionSort(a):",
  "  for i from 1 to n-1:",
  "    key ← a[i]",
  "    j ← i - 1",
  "    while j >= 0 and a[j] > key:",
  "      a[j+1] ← a[j]",
  "      j ← j - 1",
  "    a[j+1] ← key",
];

const lineNotes = [
  "Insertion sort grows a sorted prefix one element at a time.",
  "Take the next unsorted value and find its home in the prefix.",
  "Hold the current value as the key to insert.",
  "Start scanning leftward from just before the key.",
  "While the scanned value is larger than the key, keep going.",
  "Slide that larger value one slot to the right.",
  "Step left to inspect the next candidate.",
  "Drop the key into the gap that opened up.",
];

export const insertion: SortingAlgorithm = {
  id: "insertion",
  name: "Insertion",
  pseudocode,
  lineNotes,
  info: {
    id: "insertion",
    name: "Insertion Sort",
    complexity: "Best O(n) · Avg/Worst O(n²) · Space O(1)",
    tags: ["Stable"],
    description:
      "Builds a sorted prefix one element at a time, sliding larger values right to open a gap and inserting each key into place.",
  },
  decide: (_op, x, key) =>
    yesNo(
      `${key} is in hand. Does ${x} slide right to make room?`,
      x > key,
      x > key ? `${x} is bigger than ${key}, so it slides one slot right.` : `${x} is not bigger than ${key}, so ${key} belongs right after it.`,
    ),
  gen(a: number[]): SortOp[] {
    const ops: SortOp[] = [];
    const n = a.length;
    for (let i = 1; i < n; i++) {
      const key = a[i];
      let j = i - 1;
      while (j >= 0) {
        ops.push({ t: "cmp", i: j, j: j + 1, line: 4, lineFrom: j === i - 1 ? 1 : 4, held: key, hole: j + 1, span: [0, i] });
        if (a[j] > key) {
          ops.push({ t: "set", i: j + 1, v: a[j], line: 5, lineTo: 6, held: key, hole: j, span: [0, i] });
          a[j + 1] = a[j];
          j--;
        } else {
          break;
        }
      }
      ops.push({ t: "set", i: j + 1, v: key, line: 7, span: [0, i] });
      a[j + 1] = key;
    }
    return ops;
  },
};
