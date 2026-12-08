import { z } from "zod";

export const activityCategories = { route: "Itinerary", expenses: "Expenses", members: "Members", settlement: "Settlement", polls: "Polls" };
export const activityCategory = z.enum(["route", "expenses", "members", "settlement", "polls"]);
export type ActivityCategory = z.infer<typeof activityCategory>;
