// An error with an HTTP status code. Thrown in routes/services and turned into a
// clean response by the central error handler (src/middleware/errors.js).
export default class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
    this.expose = true; // safe to show the message to the user
  }

  static badRequest(msg = 'Bad request', details) {
    return new HttpError(400, msg, details);
  }
  static unauthorized(msg = 'Please log in to continue.') {
    return new HttpError(401, msg);
  }
  static forbidden(msg = 'You do not have permission to do that.') {
    return new HttpError(403, msg);
  }
  static notFound(msg = 'Not found.') {
    return new HttpError(404, msg);
  }
  static conflict(msg) {
    return new HttpError(409, msg);
  }
}
