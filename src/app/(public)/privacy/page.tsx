import type { Metadata } from "next";
import { LegalDocument } from "@/components/shared/legal-document";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How TrailBlazer handles account, trip, itinerary, and expense information.",
};

export default function PrivacyPage() {
  return <LegalDocument title="Privacy Policy" effectiveDate="December 8, 2026">
    <p>This policy describes the data handling practices in the TrailBlazer application as currently implemented.</p>

    <h2>Information we handle</h2>
    <h3>Google sign-in and your profile</h3>
    <p>
      If you choose Google sign-in, Google and Supabase Authentication process the identity information needed to
      authenticate you. This can include your Google account email address and, when supplied by Google, your name and
      profile photo. TrailBlazer uses the name to help set up your profile; your TrailBlazer profile stores your chosen
      display name, username, and preferred currency. A Google profile photo may be shown to other members of trips you
      join. TrailBlazer does not request access to Gmail, Google Drive, or Google Calendar.
    </p>
    <p>
      Supabase maintains your signed-in session using browser cookies. These cookies support authentication; the
      application does not use them to personalize advertising.
    </p>
    <h3>Trip and collaboration data</h3>
    <p>
      When you use the authenticated workspace, TrailBlazer stores information you and your trip members enter, such
      as trip names, destinations, dates and time zones; membership, roles and participation dates; itinerary stops,
      travel segments, activities and notes; planned costs; expenses, payers, participants and allocated shares;
      settlement statuses; poll questions and votes; and trip activity records. The service also stores account and
      record identifiers and timestamps needed to operate these features.
    </p>

    <h2>How information is used and who can see it</h2>
    <p>
      Account information is used to sign you in, maintain your profile, identify you in the workspace, and support
      invitations. Trip information is used to provide shared planning, expense calculations, reports, and settlement
      tracking. Data for a trip is visible to its authorized members according to their access in that trip. This
      includes names, usernames, and available profile photos shown in the member list. Your Google account email is
      handled by the authentication provider and is not included in the trip member profile views.
    </p>
    <p>
      TrailBlazer uses Supabase for authentication and database services, and Vercel to host the application. Those
      providers process information as needed to provide their services under their own terms and privacy practices.
      When a currency conversion is requested, the server may request a currency pair from Frankfurter; the request
      contains the currency codes, not your profile or trip records. Exchange rates are for display and do not change
      recorded trip amounts.
    </p>
    <p>
      Itinerary stops may include an external Google Maps link. If you open one, the selected destination query is
      sent to Google Maps, which handles that request under its own privacy practices.
    </p>

    <h2>Browser demo</h2>
    <p>
      The interactive demo uses synthetic trip and member data. Changes are saved in <code>sessionStorage</code> in
      your current browser tab so the demo can survive a refresh. Demo changes are handled by a local demo adapter and
      are not written to TrailBlazer&apos;s Supabase database. Exit the demo or clear that tab&apos;s site storage to remove its
      saved demo state.
    </p>

    <h2>Retention and deletion requests</h2>
    <p>
      TrailBlazer has no in-app account deletion feature and no fixed automatic retention period is implemented.
      Signing out ends the local sign-in session; it does not itself delete account or trip records. Historical
      financial records and archived itinerary items may remain in trip history.
    </p>
    <p>
      To request deletion of your account or personal data, email <a href="mailto:jhaadarsh4851@gmail.com">jhaadarsh4851@gmail.com</a>.
      Include your TrailBlazer username or the email used to sign in and describe the data you want removed; do not
      send your password, OAuth tokens, or invitation links. We will review the request and explain what can be deleted
      and how it affects shared trip records. This policy does not promise a particular deletion timeline.
    </p>

    <h2>Google API Services User Data</h2>
    <p>
      TrailBlazer uses Google sign-in for authentication and profile setup, not to access other Google services. Where
      the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>
      applies, Google user data is used for the user-facing sign-in and collaboration features described here. It is
      not sold or used for advertising. Any provider processing is limited to operating those features, security, or
      applicable legal requirements as permitted by that policy.
    </p>

    <h2>Contact</h2>
    <p>Questions or privacy requests: <a href="mailto:jhaadarsh4851@gmail.com">jhaadarsh4851@gmail.com</a>.</p>
  </LegalDocument>;
}
