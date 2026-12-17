const app = {};

app.f = function () {};

if (process.env.MODE === 'fast') {
  app.f = () => {};
}

app.once = function () {};

function user() {
  app.once();
  return app.f();
}
