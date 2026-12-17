const { add } = require('./math');
const math = require('./math');

function compute() {
  return add(1, 2) + math.mul(2, 3);
}

module.exports = { compute };
