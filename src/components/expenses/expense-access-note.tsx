import Link from "next/link";
import type { LedgerContext } from "./ledger-context";
import { participationStatus } from "@/components/account/crew-dates";

export function ExpenseAccessNote({ trip, ledger, members, status }: Pick<LedgerContext, "trip" | "ledger" | "members"> & { status: string }) {
  if (ledger.canEdit) return null;
  const member = members.find(({ id }) => id === ledger.memberId);
  const state = member && participationStatus(member.joined_at, member.left_at, new Date().toISOString(), status);
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: ledger.timezone });
  if (status === "settlement_pending" || status === "completed") {
    return <p className="itinerary-note">The trip is closed and expenses are read-only. <Link href={`/trips/${trip}/settlement`}>View settlement</Link></p>;
  }
  return <p className="itinerary-note">
    {state === "Starts later" && member
      ? <>Expense entry opens when your participation starts on <time dateTime={member.joined_at}>{date.format(new Date(member.joined_at))}</time> ({ledger.timezone}).</>
      : state === "Participation ended"
        ? "Your participation has ended. You can still view the ledger."
        : "Expense entry is available to active participants."}
    {" "}<Link href={`/trips/${trip}/members`}>{ledger.isAdmin ? "Check participation dates" : "View members"}</Link>
  </p>;
}
