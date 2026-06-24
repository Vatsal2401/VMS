/** Domain errors carry an HTTP status so the error middleware can translate them uniformly. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed") {
    super(400, message, "validation_error");
  }
}
export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(401, message, "unauthorized");
  }
}
export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(403, message, "forbidden");
  }
}
export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super(404, message, "not_found");
  }
}
export class ConflictError extends AppError {
  constructor(message = "Already exists") {
    super(409, message, "conflict");
  }
}
