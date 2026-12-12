import type { z } from "zod";
import { badRequest } from "./errors";

export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw badRequest(first ? `${first.path.join(".") || "requête"} : ${first.message}` : "Requête invalide.", "VALIDATION");
  }
  return r.data;
}
