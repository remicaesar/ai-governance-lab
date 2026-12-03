import { expect } from "vitest";

/**
 * Linear-time assertions for the repo-scan hostile-input tests.
 *
 * Why not a wall-clock bound: these tests used to say "a 1 MB file takes under 1000 ms". That number is a
 * property of the machine, not of the code: a shared CI runner measured 1040 ms for a linear detector
 * (PR #48, 2026-12-03) while a developer laptop measures a fraction of that. What the tests mean to prove is
 * that the work grows linearly with the input, so that a catastrophic regex (quadratic or exponential
 * backtracking) cannot hide in a detector. That is checked here by scaling, inside one run of one process:
 * the same hostile input is timed at full size and at a tenth of its size, and the full-size run must not
 * cost more per character than `SLACK_FACTOR` times the small one. Linear work keeps the ratio near 1 on any
 * machine, however slow; quadratic work makes it about 10 (a tenth of the input does a hundredth of the
 * work) and exponential work far more, on any machine, however fast.
 *
 * A hostile input of 250 lines of 4000 characters is shrunk two ways, shorter lines and fewer lines, because
 * backtracking can be quadratic in either: within a line (a regex retrying every start position of a long
 * line) or across lines (a read from each unclosed literal to the end of the file). Each shrink is compared
 * with the one full-size run.
 *
 * Noise only ever makes a measurement slower. The small input takes the fastest of `SMALL_RUNS` runs after a
 * warm-up; a slow small run would only loosen the bound. The full-size input, whose slow run could fail the
 * test, is run again (up to `LARGE_RUNS` in all, keeping the fastest) only when it misses the bound narrowly,
 * so a real regression fails fast. `SLACK_MS` absorbs timer resolution and fixed per-call costs when the
 * small run takes a fraction of a millisecond; catastrophic backtracking on a 1 MB input costs seconds, not
 * tens of milliseconds.
 */
export const SHRINK = 10;
/**
 * Per-test timeout for every test that calls `expectLinearTime`. Each call runs the hostile input several
 * times (a warm-up and three runs per shrink, then one to three full-size runs), so a test of several calls
 * costs seconds on a shared runner, and vitest's 5000 ms default would become the next flake. A catastrophic
 * regression still fails on the scaling assertion, not on this budget.
 */
export const LINEAR_TIME_TEST_TIMEOUT_MS = 30_000;
export const SLACK_FACTOR = 4;
export const SLACK_MS = 50;
const SMALL_RUNS = 3;
const LARGE_RUNS = 3;

const timeOnce = (fn: () => void) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};

/** A maker builds the hostile input at a fraction of its full size: `make(1)` is the full input. */
export type Maker = (fraction: number) => string;

/**
 * Expects `run` to take linear time on the input the makers build. Every maker must build the same full-size
 * input at fraction 1; each shrinks it along its own dimension.
 */
export function expectLinearTime(run: (text: string) => void, ...makers: Maker[]) {
  const large = makers[0](1);
  const bounds = makers.map((make, i) => {
    expect(make(1), `maker ${i} builds a different full-size input`).toBe(large);
    const small = make(1 / SHRINK);
    run(small); // warm-up: compile the regexes and let the JIT settle on the small input
    let best = Infinity;
    for (let r = 0; r < SMALL_RUNS; r++) best = Math.min(best, timeOnce(() => run(small)));
    return { maker: i, smallMs: best, ratio: large.length / small.length, boundMs: SLACK_FACTOR * best * (large.length / small.length) + SLACK_MS };
  });
  const boundMs = Math.min(...bounds.map((b) => b.boundMs));
  let largeMs = timeOnce(() => run(large));
  for (let r = 1; r < LARGE_RUNS && largeMs >= boundMs && largeMs < 3 * boundMs; r++) largeMs = Math.min(largeMs, timeOnce(() => run(large)));
  const detail = bounds.map((b) => `shrink ${b.maker}: ${b.smallMs.toFixed(1)} ms on 1/${b.ratio.toFixed(1)} of the input`).join("; ");
  expect(largeMs, `full-size input (${large.length} characters) took ${largeMs.toFixed(1)} ms, bound ${boundMs.toFixed(1)} ms (${detail})`).toBeLessThan(boundMs);
}

/** About 3990 characters of `unit` repeated: the per-line cap is 4000. */
export const fill = (unit: string) => (len: number) => unit.repeat(Math.max(1, Math.floor(len / unit.length)));

/**
 * `count` lines built by `line(length)`, after an optional prefix: two makers, one shrinking the line length
 * and one the line count. With the defaults (250 lines of about 3990 characters) the input sits at the
 * per-file and per-line caps (1 MB, 4000 characters).
 */
export function grid(line: (len: number) => string, { prefix = "", count = 250, len = 3990 } = {}): Maker[] {
  return [
    (f) => `${prefix}${`${line(Math.round(len * f))}\n`.repeat(count)}`,
    (f) => `${prefix}${`${line(len)}\n`.repeat(Math.round(count * f))}`,
  ];
}

/** `count` lines built by `line(i)`, after an optional prefix: one maker, shrinking the line count. */
export function manyLines(line: (i: number) => string, count: number, prefix = ""): Maker {
  return (f) => `${prefix}${Array.from({ length: Math.round(count * f) }, (_, i) => line(i)).join("\n")}`;
}
