/**
 * Line diff (Myers' O(ND) algorithm) between two normalised texts, rendered
 * as a unified diff with context, plus a one-line summary for the check
 * record. When the texts differ in more lines than `maxEdits`, the diff is
 * not computed and the summary says so.
 */

export type DiffResult = { added: number; removed: number; unified: string; summary: string; truncated: boolean };

type Op = { type: " " | "-" | "+"; line: string };

function myers(a: string[], b: string[], maxEdits: number): Op[] | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, maxEdits);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        // Backtrack through the saved frontiers.
        const ops: Op[] = [];
        let cx = n;
        let cy = m;
        for (let dd = d; dd > 0; dd--) {
          const pv = trace[dd];
          const ck = cx - cy;
          const prevK = ck === -dd || (ck !== dd && pv[offset + ck - 1] < pv[offset + ck + 1]) ? ck + 1 : ck - 1;
          const px = pv[offset + prevK];
          const py = px - prevK;
          while (cx > px && cy > py) {
            ops.push({ type: " ", line: a[--cx] });
            cy--;
          }
          if (cx === px) ops.push({ type: "+", line: b[--cy] });
          else ops.push({ type: "-", line: a[--cx] });
        }
        while (cx > 0 && cy > 0) {
          ops.push({ type: " ", line: a[--cx] });
          cy--;
        }
        return ops.reverse();
      }
    }
  }
  return null;
}

export function lineDiff(before: string, after: string, opts: { context?: number; maxEdits?: number } = {}): DiffResult {
  const context = opts.context ?? 2;
  const a = before ? before.split("\n") : [];
  const b = after ? after.split("\n") : [];
  // Trim the common prefix and suffix first; documents usually change in a few places.
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const mid = myers(a.slice(pre, a.length - suf), b.slice(pre, b.length - suf), opts.maxEdits ?? 4000);
  if (!mid) {
    const removed = a.length - pre - suf;
    const added = b.length - pre - suf;
    return { added, removed, unified: "", truncated: true, summary: `large change: lines ${pre + 1}–${a.length - suf} replaced (${removed} removed, ${added} added); diff not computed` };
  }
  const ops: Op[] = [...a.slice(0, pre).map((line) => ({ type: " " as const, line })), ...mid, ...a.slice(a.length - suf).map((line) => ({ type: " " as const, line }))];
  const added = ops.filter((o) => o.type === "+").length;
  const removed = ops.filter((o) => o.type === "-").length;
  if (!added && !removed) return { added, removed, unified: "", truncated: false, summary: "no change" };
  // Hunks: changed ops with `context` unchanged lines around them.
  const keep = new Array<boolean>(ops.length).fill(false);
  ops.forEach((o, i) => {
    if (o.type !== " ") for (let j = Math.max(0, i - context); j <= Math.min(ops.length - 1, i + context); j++) keep[j] = true;
  });
  const out: string[] = [];
  let ai = 0;
  let bi = 0;
  for (let i = 0; i < ops.length; ) {
    if (!keep[i]) {
      if (ops[i].type !== "+") ai++;
      if (ops[i].type !== "-") bi++;
      i++;
      continue;
    }
    let j = i;
    const lines: string[] = [];
    const startA = ai + 1;
    const startB = bi + 1;
    let la = 0;
    let lb = 0;
    while (j < ops.length && keep[j]) {
      lines.push(ops[j].type + ops[j].line);
      if (ops[j].type !== "+") {
        ai++;
        la++;
      }
      if (ops[j].type !== "-") {
        bi++;
        lb++;
      }
      j++;
    }
    out.push(`@@ -${startA},${la} +${startB},${lb} @@`, ...lines);
    i = j;
  }
  const first = ops.find((o) => o.type !== " ");
  const near = first ? ` near "${first.line.slice(0, 80)}"` : "";
  return { added, removed, unified: out.join("\n"), truncated: false, summary: `${removed} line(s) removed, ${added} added${near}` };
}
