import { redirect } from "next/navigation";
import { Workspace } from "@/components/account/workspace";
import { ProfileForm } from "@/components/account/trip-forms";
import { safeNext } from "@/server/origins";
import { requireAccount } from "@/server/session";

export default async function Onboarding({ searchParams }: PageProps<"/onboarding">) {
  const next = safeNext((await searchParams).next);
  const { db, profile } = await requireAccount(next, false);
  if (profile) redirect(next);
  const { data } = await db.auth.getUser();
  const googleName: unknown = data.user?.user_metadata.full_name;
  return <Workspace title="Set up your profile" description="Your group can use your username to invite you.">
    <section className="panel account-card"><ProfileForm initialName={typeof googleName === "string" ? googleName.slice(0,80) : undefined}
      destination={next} /></section>
  </Workspace>;
}
