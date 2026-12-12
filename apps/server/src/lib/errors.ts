export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = "BAD_REQUEST") => new HttpError(400, code, message);
export const unauthorized = (message = "Authentification requise.") => new HttpError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "Accès refusé.") => new HttpError(403, "FORBIDDEN", message);
export const notFound = (message = "Introuvable.") => new HttpError(404, "NOT_FOUND", message);
export const conflict = (message: string, code = "CONFLICT") => new HttpError(409, code, message);
