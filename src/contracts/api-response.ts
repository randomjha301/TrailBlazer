import { z } from "zod";

export const apiDataResponse = z.object({
  data: z.custom<unknown>((value) => value !== undefined),
});

export const apiErrorResponse = z.object({
  error: z.object({
    message: z.string(),
    fieldErrors: z.record(z.string(), z.string().array()).optional(),
  }),
});

export function apiErrorMessage(body: unknown, fallback: string) {
  const error = apiErrorResponse.safeParse(body).data?.error;
  const fieldError = error?.fieldErrors && Object.values(error.fieldErrors).flat().find((message) => message.length > 0);
  return fieldError ?? (error?.message || fallback);
}

export async function readApiJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}
