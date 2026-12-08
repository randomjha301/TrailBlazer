type Avatar = { id: string; name: string; initials: string; color: string };

export function AvatarGroup({ members }: { members: readonly Avatar[] }) {
  return (
    <ul className="avatars" aria-label="Trip members">
      {members.map((member) => (
        <li key={member.id} className={`avatar tone-${member.color}`} title={member.name}>
          <span aria-hidden="true">{member.initials}</span>
          <span className="sr-only">{member.name}</span>
        </li>
      ))}
    </ul>
  );
}
