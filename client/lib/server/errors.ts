export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class BadRequestError extends HttpError {
  constructor(message: string) {
    super(400, message);
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message: string) {
    super(401, message);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message: string) {
    super(403, message);
  }
}

export class NotFoundError extends HttpError {
  constructor(message: string) {
    super(404, message);
  }
}

export class ConflictError extends HttpError {
  constructor(message: string) {
    super(409, message);
  }
}

export class ServerError extends HttpError {
  constructor(message: string) {
    super(500, message);
  }
}

/** 429 with Retry-After: the caller hit an attempt limit. `waitMs` is how long until it may try again. */
export class TooManyRequestsError extends HttpError {
  retryAfterSeconds: number;

  constructor(what: string, waitMs: number) {
    const minutes = Math.ceil(waitMs / 60_000);
    super(429, `Too many ${what}. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`);
    this.retryAfterSeconds = Math.ceil(waitMs / 1000);
  }
}

export class ServiceUnavailableError extends HttpError {
  constructor(message: string) {
    super(503, message);
  }
}

/** 410: the legacy league moved to league `league` (#414). Its old routes answer this until #334 removes them. */
export class GoneError extends HttpError {
  league: string;

  constructor(league: string) {
    super(410, `This league has moved to /league/${league}. Reload the page.`);
    this.league = league;
  }
}
