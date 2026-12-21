import type { NotificationGroup } from "../lib/notifications";
import VerifiedBadge from "./VerifiedBadge";

export default function NotificationMessage({
  group,
  unread,
}: {
  group: NotificationGroup;
  unread: boolean;
}) {
  return (
    <span className={`block text-sm leading-5 ${unread ? "font-medium text-white" : "text-slate-300"}`}>
      {group.type === "verified" && (
        <VerifiedBadge className="mr-1.5 inline-flex h-4 w-4 align-[-2px]" />
      )}
      {group.actorLead ? (
        <>
          <span className="inline-flex items-center gap-1">
            <span>{group.actorLead.name}</span>
            {group.actorLead.verified && <VerifiedBadge className="h-3.5 w-3.5" />}
          </span>
          {group.messageRest}
        </>
      ) : (
        group.message
      )}
    </span>
  );
}
