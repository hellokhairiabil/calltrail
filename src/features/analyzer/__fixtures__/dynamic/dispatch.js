function a() {}
function b() {}

const handlers = { a, b };

function pick(flag) {
  return flag ? a : b;
}

export function dispatch(key, flag) {
  handlers[key]();
  const fn = pick(flag);
  fn();
}
