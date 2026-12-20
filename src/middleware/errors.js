// Central error handling. Answers JSON for API requests and a friendly HTML page
// otherwise. Internal error details are logged on the server, never shown to users.
import config from '../config.js';
import HttpError from '../utils/http-error.js';

const wantsJson = (req) => req.originalUrl.startsWith('/api/') || req.xhr || req.accepts(['html', 'json']) === 'json';

export function notFound(req, _res, next) {
  next(HttpError.notFound(wantsJson(req) ? 'Endpoint not found.' : 'We could not find that page.'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = Number(err.status || err.statusCode) || 500;
  if (err.type === 'entity.parse.failed') status = 400; // malformed JSON body
  if (err.type === 'entity.too.large') status = 413;

  let message;
  if (err.publicMessage) message = err.publicMessage;
  else if (err.expose && status < 500) message = err.message;
  else if (status === 400) message = 'The request could not be understood.';
  else if (status === 413) message = 'The request is too large.';
  else message = 'Something went wrong on our side. Please try again.';

  if (status >= 500 && !config.isTest) console.error(`[error] ${req.method} ${req.originalUrl}`, err);

  if (res.headersSent) return;
  if (wantsJson(req)) {
    return res.status(status).json({ error: message, ...(err.details ? { fields: err.details } : {}) });
  }
  const titles = { 401: 'Please log in', 403: 'Access denied', 404: 'Page not found', 429: 'Too many requests' };
  res.status(status).render('error', { status, title: titles[status] || 'Something went wrong', message });
}
