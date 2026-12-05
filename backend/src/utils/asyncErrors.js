/**
 * Express 4 does not forward rejected promises from async handlers to the error
 * middleware; on Node >= 15 they crash the process. Route every handler's
 * rejection to `next(err)` instead.
 */
const Layer = require('express/lib/router/layer');

const originalHandle = Layer.prototype.handle_request;

Layer.prototype.handle_request = function handleRequest(req, res, next) {
  const fn = this.handle;
  if (fn.length > 3) return originalHandle.call(this, req, res, next);
  try {
    const result = fn(req, res, next);
    if (result && typeof result.catch === 'function') result.catch(next);
    return result;
  } catch (err) {
    return next(err);
  }
};
