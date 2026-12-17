export const format = (v) => pad(String(v));

function pad(s) {
  return s.padStart(4);
}
