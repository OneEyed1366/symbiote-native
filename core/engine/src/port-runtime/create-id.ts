// React's `useId` for a port: copied next to every port that calls it
// Each ported package holds its own copy, so this prefix keeps the ids of two packages apart
const copyPrefix = Math.random().toString(36).slice(2, 8);
let count = 0;

export function createId(): string {
  count += 1;
  return `id-${copyPrefix}-${count}`;
}
