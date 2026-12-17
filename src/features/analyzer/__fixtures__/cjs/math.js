function add(a, b) {
  return a + b;
}

function mul(a, b) {
  return add(a, 0) * b;
}

module.exports = { add, mul };
