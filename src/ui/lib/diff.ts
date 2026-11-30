/** Marks the characters of `fake` that are not in `real`, by longest common subsequence. */
export function diffMarks(fake: string, real: string): Array<{ ch: string; changed: boolean }> {
  const a = [...fake];
  const b = [...real];
  const L: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: Array<{ ch: string; changed: boolean }> = [];
  let i = 0;
  let j = 0;
  while (i < a.length) {
    if (j < b.length && a[i] === b[j]) {
      out.push({ ch: a[i]!, changed: false });
      i++;
      j++;
    } else if (j < b.length && L[i]![j + 1]! >= L[i + 1]![j]!) {
      j++;
    } else {
      out.push({ ch: a[i]!, changed: true });
      i++;
    }
  }
  return out;
}
