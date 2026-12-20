// Shared helper for calling external APIs from the backend.
// - adds a timeout so a slow provider cannot hang our server
// - converts network errors, non-2xx answers and invalid JSON into one error type
import config from '../config.js';

export class ExternalApiError extends Error {
  constructor(provider, message, { status, cause } = {}) {
    super(`${provider}: ${message}`);
    this.provider = provider;
    this.upstreamStatus = status;
    this.cause = cause;
    this.status = 502; // Bad Gateway – the problem is with the upstream service
    this.expose = true;
    this.publicMessage = `${provider} is not responding right now. Please try again in a moment.`;
  }
}

export async function fetchJson(provider, url, { method = 'GET', headers = {}, body, timeoutMs = config.externalTimeoutMs } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      body,
      headers: { 'User-Agent': config.userAgent, Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? 'request timed out' : 'network error';
    throw new ExternalApiError(provider, reason, { cause: err });
  }
  if (!res.ok) {
    throw new ExternalApiError(provider, `unexpected status ${res.status}`, { status: res.status });
  }
  try {
    return await res.json();
  } catch (err) {
    throw new ExternalApiError(provider, 'invalid JSON response', { cause: err });
  }
}
