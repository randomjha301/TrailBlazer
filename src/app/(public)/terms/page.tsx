import type { Metadata } from "next";
import { LegalDocument } from "@/components/shared/legal-document";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms for using TrailBlazer's collaborative trip-planning and expense tools.",
};

export default function TermsPage() {
  return <LegalDocument title="Terms of Service" effectiveDate="December 8, 2026">
    <p>
      These terms describe the basic conditions for using TrailBlazer. By using the service, you agree to use it for
      lawful trip planning and collaboration.
    </p>

    <h2>Acceptable use</h2>
    <p>
      Use TrailBlazer respectfully and only for activities you are authorized to perform. Do not attempt to access
      another person&apos;s account or trip without permission, interfere with the service, misuse invitations, or submit
      unlawful, misleading, or abusive content.
    </p>

    <h2>Your account and responsibilities</h2>
    <p>
      Keep your sign-in method under your control and provide profile and trip information you are entitled to share.
      You are responsible for the accuracy of trip dates, participation, expense amounts, payers, participants, and
      any notes you enter. Trip information is shared with authorized members of that trip; only invite people you
      intend to collaborate with. Shareable invitation links can provide a path to join while valid.
    </p>

    <h2>Expenses and settlements</h2>
    <p>
      TrailBlazer provides planning estimates, expense splitting, balance calculations, and settlement tracking from
      information entered by users. Estimates are not recorded spending. Settlement suggestions and statuses help
      members coordinate; they do not initiate, hold, transfer, or independently verify money. A “marked paid” or
      “confirmed” status is a record made in the app, not proof from a bank or payment provider.
    </p>
    <p>
      You and the other trip members are responsible for agreeing on amounts, resolving disagreements, and making or
      verifying any actual payment outside TrailBlazer. Display currency conversions are informational and do not
      change the trip&apos;s recorded currency or amounts.
    </p>

    <h2>Limitations</h2>
    <p>
      TrailBlazer is a coordination tool, not a financial institution, payment processor, accounting service, or
      source of financial advice. Calculations depend on the data supplied by members; review them before relying on
      them. The demo uses synthetic data and does not create a real shared trip. Features depend on third-party
      services, including Google sign-in, Supabase, and Vercel, and may not always be available.
    </p>

    <h2>Signing out and account termination</h2>
    <p>
      You can stop using the application by signing out. Signing out does not delete your account or shared trip
      history. TrailBlazer does not currently provide self-service account deletion; contact us to request account or
      data deletion and we will review the request, including its effect on shared records. We may restrict or end
      access where necessary to address misuse, protect the service, or comply with applicable requirements.
    </p>

    <h2>Contact</h2>
    <p>Questions about these terms: <a href="mailto:jhaadarsh4851@gmail.com">jhaadarsh4851@gmail.com</a>.</p>
  </LegalDocument>;
}
