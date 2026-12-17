export function parseInput(s) {
  return tokenize(s).map(normalize);
}

function tokenize(s) {
  return s.split(' ');
}

const normalize = (t) => t.trim();
