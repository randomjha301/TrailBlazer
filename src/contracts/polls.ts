import { z } from "zod";
import { uuid } from "./trips";

const option = z.string().trim().min(1).max(100);
export const MAX_POLL_OPTIONS = 10;
export const pollInput = z.strictObject({
  question: z.string().trim().min(1).max(200),
  options: option.array().min(2).max(MAX_POLL_OPTIONS).refine((items) => new Set(items.map((item) => item.toLowerCase())).size === items.length,
    "Enter distinct options."),
});
export const voteInput = z.strictObject({ optionId: uuid });
const key = { idempotencyKey: uuid };
export const pollWrites = { create: pollInput.extend(key), vote: voteInput.extend(key), close: z.strictObject(key) };
export const pollSnapshot = z.object({
  canCreate: z.boolean(),
  polls: z.array(z.object({
    id: uuid, question: z.string(), creator: z.string(), closed: z.boolean(), canClose: z.boolean(),
    canVote: z.boolean(), myVote: uuid.nullable(),
    options: z.array(z.object({ id: uuid, text: z.string(), votes: z.int().nonnegative() })),
  })),
});
export type PollSnapshot = z.infer<typeof pollSnapshot>;
export type PollAction = keyof typeof pollWrites;
