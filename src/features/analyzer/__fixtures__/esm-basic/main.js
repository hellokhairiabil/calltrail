import { parseInput } from './parser.js';
import { format } from './index.js';

export function run(input) {
  const tokens = parseInput(input);
  const out = tokens.map((t) => format(t));
  console.log(out.join(','));
  return out;
}

const summarize = (list) => list.length;

export const report = (input) => summarize(run(input));

run('a b c');
