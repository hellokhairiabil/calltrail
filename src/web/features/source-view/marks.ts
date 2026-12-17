/** Lines (1-based) whose membership differs between two sets, in ascending order. */
export function changedLines(before: ReadonlySet<number>, after: ReadonlySet<number>): number[] {
  const changed: number[] = [];
  for (const line of before) if (!after.has(line)) changed.push(line);
  for (const line of after) if (!before.has(line)) changed.push(line);
  return changed.sort((a, b) => a - b);
}
