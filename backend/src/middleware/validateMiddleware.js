import { AppError, hasUnsafeObjectKeys } from "../utils/appError.js";

// Rejects MongoDB operator keys ("$ne", "$gt", etc.) and prototype pollution keys
// before requests ever reach controllers or Mongoose queries.
export function rejectUnsafeKeys(req, _res, next) {
  if (
    hasUnsafeObjectKeys(req.body) ||
    hasUnsafeObjectKeys(req.query) ||
    hasUnsafeObjectKeys(req.params)
  ) {
    return next(
      new AppError(400, "Invalid characters or operators in request", "UNSAFE_INPUT")
    );
  }
  next();
}

// Validates req.body, req.params, and/or req.query using Zod schemas.
// Replaces req[source] with the parsed, stripped data to prevent mass assignment.
export function validateMiddleware(schemas) {
  return (req, _res, next) => {
    try {
      for (const source of ["body", "params", "query"]) {
        const schema = schemas[source];
        if (!schema) continue;

        const parsed = schema.safeParse(req[source]);
        if (!parsed.success) {
          const message = parsed.error.issues
            .map((issue) => `${issue.path.join(".") || source}: ${issue.message}`)
            .join("; ");
          throw new AppError(400, message, "VALIDATION_ERROR");
        }

        req[source] = parsed.data;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
