const app = {};

function helper(key) {
  return key.length;
}

app.set = function set(key) {
  return helper(key);
};

app.run = function () {
  return app.set('mode');
};

app.later = (key) => app.set(key);

exports.start = function () {
  return app.run();
};

module.exports.stop = () => helper('stop');

app.lazy.never = 1;
