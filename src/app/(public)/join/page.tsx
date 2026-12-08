import { InvitationCodeForm } from "@/components/account/invitation-code-form";
import { Workspace } from "@/components/account/workspace";

export default function JoinWithCode() {
  return <Workspace title="Join a trip with an invitation code">
    <section className="panel account-card">
      <p>Paste the invitation code shared by your trip admin.</p>
      <InvitationCodeForm />
    </section>
  </Workspace>;
}
