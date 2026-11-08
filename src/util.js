// Express 4 does not catch errors thrown in async handlers, so wrap them.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Turn a URL parameter into a positive integer id, or null if it is not one.
function toId(value) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
}

module.exports = { wrap, toId };
