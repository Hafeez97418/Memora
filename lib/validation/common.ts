import { z } from "zod";

export const uuidSchema = z
  .string()
  .trim()
  .uuid("Must be a valid UUID.");

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format.")
  .refine((val) => {
    const [year, month, day] = val.split("-").map(Number);
    const d = new Date(Date.UTC(year, month - 1, day));
    return (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    );
  }, "Date must be a valid calendar date.");

export const timelineRoleSchema = z.enum(["owner", "contributor", "viewer"]);
export type ValidatedTimelineRole = z.infer<typeof timelineRoleSchema>;

export const latitudeSchema = z
  .number()
  .finite("Latitude must be a finite number.")
  .min(-90, "Latitude must be between -90 and 90.")
  .max(90, "Latitude must be between -90 and 90.");

export const longitudeSchema = z
  .number()
  .finite("Longitude must be a finite number.")
  .min(-180, "Longitude must be between -180 and 180.")
  .max(180, "Longitude must be between -180 and 180.");

export const paginationQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int("Limit must be an integer.")
    .min(1, "Limit must be at least 1.")
    .max(100, "Limit must be at most 100.")
    .default(20),
  offset: z.coerce
    .number()
    .int("Offset must be an integer.")
    .min(0, "Offset cannot be negative.")
    .default(0),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface ValidationIssue {
  path: string;
  message: string;
  code: string;
}

export class ValidationError extends Error {
  readonly statusCode = 400;
  readonly code = "VALIDATION_ERROR";
  readonly issues: ValidationIssue[];

  constructor(message: string, issues: ValidationIssue[] = []) {
    super(message);
    this.name = "ValidationError";
    this.issues = issues;
  }
}

export function formatZodIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join(".") : "_root",
    message: issue.message,
    code: issue.code,
  }));
}

export function validateWithSchema<T extends z.ZodType>(
  schema: T,
  input: unknown
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      "Request validation failed.",
      formatZodIssues(result.error)
    );
  }
  return result.data;
}

export async function parseJsonBody<T extends z.ZodType>(
  request: Request,
  schema: T
): Promise<z.infer<T>> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new ValidationError("Request body must be valid JSON.", [
      { path: "_root", message: "Malformed JSON payload.", code: "invalid_json" },
    ]);
  }
  return validateWithSchema(schema, rawBody);
}

export function parseSearchParams<T extends z.ZodType>(
  searchParams: URLSearchParams,
  schema: T
): z.infer<T> {
  const raw: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    raw[key] = value;
  }
  return validateWithSchema(schema, raw);
}
