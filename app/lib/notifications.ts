import { supabase } from "../supabase";

export type NotificationType =
  | "follow"
  | "like"
  | "review"
  | "upload_approved"
  | "upload_rejected"
  | "report_submitted"
  | "report_update"
  | "verified"
  | "upload_submitted";

export type UserNotification = {
  id: string;
  message: string;
  href: string;
  created_at: string;
  read_at: string | null;
  notification_type: NotificationType;
  actor_id: string | null;
  actor_name: string | null;
  actor_verified: boolean;
  work_title: string | null;
  unavailable: boolean;
};

export type NotificationGroup = {
  key: string;
  type: NotificationType;
  items: UserNotification[];
  latest: UserNotification;
  unreadCount: number;
  message: string;
  href: string;
  unavailable: boolean;
  actorLead: { name: string; verified: boolean } | null;
  messageRest: string;
  isGrouped: boolean;
};

export type NotificationPreferences = {
  likes_enabled: boolean;
  follows_enabled: boolean;
  reviews_enabled: boolean;
};

export type NotificationFilter = "all" | "unread" | "likes" | "follows" | "reviews" | "moderation";

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  likes_enabled: true,
  follows_enabled: true,
  reviews_enabled: true,
};

export const NOTIFICATION_FILTERS: Array<{ key: NotificationFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "likes", label: "Likes" },
  { key: "follows", label: "Follows" },
  { key: "reviews", label: "Reviews" },
  { key: "moderation", label: "Moderation & account" },
];

export const BROWSER_NOTIFICATION_STORAGE_KEY = "readit-browser-notifications";

const IMPORTANT_NOTIFICATION_TYPES: ReadonlySet<NotificationType> = new Set([
  "verified",
  "upload_approved",
  "upload_rejected",
  "report_submitted",
  "report_update",
  "upload_submitted",
]);

type NotificationProfileRow = {
  user_id: string;
  username: string | null;
  display_name: string | null;
  is_verified?: boolean | null;
};

type RawNotification = {
  id: string;
  message: string;
  href: string;
  created_at: string;
  read_at: string | null;
  notification_type: NotificationType;
  actor_id: string | null;
  actor_name?: string | null;
};

type QueryError = { code?: string; message: string } | null;

function workIdFromHref(href: string) {
  return href.match(/^\/works\/([^/?#]+)/)?.[1] ?? null;
}

function isMissingTableError(error: QueryError) {
  if (!error) return false;
  return (
    error.code === "PGRST205"
    || error.code === "42P01"
    || error.message.toLowerCase().includes("notification_preferences")
  );
}

function within24Hours(a: string, b: string) {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) <= 24 * 60 * 60 * 1000;
}

function groupSubject(names: string[], count: number) {
  const unique = Array.from(new Set(names.map((name) => name.trim()).filter(Boolean)));
  if (count <= 1) return unique[0] ?? "A reader";
  if (count === 2) {
    return unique.length >= 2
      ? `${unique[0]} and ${unique[1]}`
      : `${unique[0] ?? "A reader"} and 1 other`;
  }
  if (count === 3 && unique.length >= 3) {
    return `${unique[0]}, ${unique[1]}, and ${unique[2]}`;
  }
  if (unique.length >= 2) {
    return `${unique[0]}, ${unique[1]}, and ${count - 2} others`;
  }
  if (unique.length === 1) {
    return `${unique[0]} and ${count - 1} others`;
  }
  return `${count} readers`;
}

function buildGroup(type: NotificationType, items: UserNotification[], latest: UserNotification): NotificationGroup {
  const isGrouped = items.length > 1;
  const unreadCount = items.filter((item) => !item.read_at).length;
  let message = latest.message;
  let actorLead: { name: string; verified: boolean } | null = null;
  let messageRest = "";

  if (type === "like" || type === "follow" || type === "review") {
    const actorItems = items.filter((item) => item.actor_name?.trim());
    const firstActor = actorItems[0];
    if (firstActor?.actor_name) {
      const firstActorName = firstActor.actor_name.trim();
      actorLead = { name: firstActorName, verified: firstActor.actor_verified };

      if (isGrouped && (type === "like" || type === "follow")) {
        const subject = groupSubject(
          actorItems.map((item) => item.actor_name ?? ""),
          items.length,
        );
        const suffix = type === "like"
          ? (latest.work_title ? ` liked “${latest.work_title}”.` : " liked your book.")
          : " started following you.";
        message = `${subject}${suffix}`;
        messageRest = message.slice(firstActorName.length);
      } else if (latest.message.startsWith(firstActorName)) {
        messageRest = latest.message.slice(firstActorName.length);
      } else {
        actorLead = null;
        messageRest = "";
      }
    }
  }

  return {
    key: isGrouped ? `${type}:${latest.href}:${latest.id}` : latest.id,
    type,
    items,
    latest,
    unreadCount,
    message,
    href: latest.href,
    unavailable: latest.unavailable,
    actorLead,
    messageRest,
    isGrouped,
  };
}

export function groupNotifications(notifications: UserNotification[]): NotificationGroup[] {
  const sorted = [...notifications].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const rawGroups: Array<{
    type: NotificationType;
    items: UserNotification[];
    latest: UserNotification;
    href: string;
  }> = [];

  for (const item of sorted) {
    const groupable = item.notification_type === "like" || item.notification_type === "follow";
    if (groupable) {
      const existing = rawGroups.find((group) => (
        group.type === item.notification_type
        && (item.notification_type === "follow" || group.href === item.href)
        && within24Hours(group.latest.created_at, item.created_at)
      ));
      if (existing) {
        existing.items.push(item);
        continue;
      }
    }
    rawGroups.push({
      type: item.notification_type,
      items: [item],
      latest: item,
      href: item.href,
    });
  }

  return rawGroups.map((group) => buildGroup(group.type, group.items, group.latest));
}

export function filterNotifications(notifications: UserNotification[], filter: NotificationFilter) {
  if (filter === "all") return notifications;
  if (filter === "unread") return notifications.filter((item) => !item.read_at);
  if (filter === "likes") return notifications.filter((item) => item.notification_type === "like");
  if (filter === "follows") return notifications.filter((item) => item.notification_type === "follow");
  if (filter === "reviews") return notifications.filter((item) => item.notification_type === "review");
  return notifications.filter((item) => (
    item.notification_type === "upload_approved"
    || item.notification_type === "upload_rejected"
    || item.notification_type === "report_submitted"
    || item.notification_type === "report_update"
    || item.notification_type === "upload_submitted"
    || item.notification_type === "verified"
  ));
}

export function isImportantNotification(type: NotificationType) {
  return IMPORTANT_NOTIFICATION_TYPES.has(type);
}

export function formatRelativeTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return "Just now";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

export async function loadNotificationsPage(userId: string, limit: number, offset = 0) {
  const baseColumns = "id, message, href, created_at, read_at, notification_type, actor_id";
  type ListResult = { data: unknown; error: QueryError };

  let listResult: ListResult = await supabase
    .from("notifications")
    .select(`${baseColumns}, actor_name`)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (listResult.error && (
    listResult.error.code === "42703"
    || listResult.error.message.toLowerCase().includes("actor_name")
  )) {
    listResult = await supabase
      .from("notifications")
      .select(baseColumns)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
  }

  if (listResult.error) {
    return { notifications: [] as UserNotification[], error: listResult.error.message };
  }

  const rows = (listResult.data ?? []) as RawNotification[];
  const actorIds = Array.from(new Set(
    rows.map((item) => item.actor_id).filter((id): id is string => Boolean(id)),
  ));
  const actorNames = new Map<string, string>();
  const actorVerification = new Map<string, boolean>();

  if (actorIds.length > 0) {
    let profileRows: NotificationProfileRow[] = [];
    const verifiedProfilesResult = await supabase
      .from("profiles")
      .select("user_id, username, display_name, is_verified")
      .in("user_id", actorIds);

    if (!verifiedProfilesResult.error) {
      profileRows = (verifiedProfilesResult.data ?? []) as NotificationProfileRow[];
    } else if (verifiedProfilesResult.error.message.toLowerCase().includes("is_verified")) {
      const fallbackProfilesResult = await supabase
        .from("profiles")
        .select("user_id, username, display_name")
        .in("user_id", actorIds);
      if (!fallbackProfilesResult.error) {
        profileRows = (fallbackProfilesResult.data ?? []) as NotificationProfileRow[];
      }
    }

    for (const profile of profileRows) {
      actorNames.set(
        profile.user_id,
        profile.display_name?.trim() || (profile.username ? `@${profile.username}` : "A reader"),
      );
      actorVerification.set(profile.user_id, Boolean(profile.is_verified));
    }
  }

  const workIds = Array.from(new Set(
    rows.map((item) => workIdFromHref(item.href)).filter((id): id is string => Boolean(id)),
  ));
  const workTitles = new Map<string, string>();
  let worksQuerySucceeded = false;

  if (workIds.length > 0) {
    const { data: workRows, error: workError } = await supabase
      .from("works")
      .select("id, title")
      .in("id", workIds);
    if (!workError) {
      worksQuerySucceeded = true;
      for (const work of (workRows ?? []) as Array<{ id: string; title: string }>) {
        workTitles.set(work.id, work.title);
      }
    }
  }

  const notifications = rows.map((item) => {
    const actorName = item.actor_name?.trim()
      || (item.actor_id ? actorNames.get(item.actor_id) : null)
      || null;
    const workId = workIdFromHref(item.href);
    const workTitle = workId ? workTitles.get(workId) ?? null : null;
    const unavailable = Boolean(workId && worksQuerySucceeded && !workTitles.has(workId));
    let message = item.message;

    if (actorName && item.notification_type === "follow") {
      message = `${actorName} started following you.`;
    } else if (actorName && item.notification_type === "like") {
      message = workTitle
        ? `${actorName} liked “${workTitle}”.`
        : `${actorName} liked your book.`;
    } else if (actorName && item.notification_type === "review") {
      message = workTitle
        ? `${actorName} left feedback on “${workTitle}”.`
        : `${actorName} left feedback on your book.`;
    }

    return {
      ...item,
      actor_id: item.actor_id ?? null,
      actor_name: actorName,
      actor_verified: Boolean(item.actor_id && actorVerification.get(item.actor_id)),
      work_title: workTitle,
      unavailable,
      message,
    } satisfies UserNotification;
  });

  return { notifications, error: null };
}

export async function loadUnreadNotificationCount(userId: string) {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) return { count: 0, error: error.message };
  return { count: count ?? 0, error: null };
}

export async function loadNotificationPreferences(userId: string) {
  const { data, error } = await supabase
    .from("notification_preferences")
    .select("likes_enabled, follows_enabled, reviews_enabled")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return {
        preferences: DEFAULT_NOTIFICATION_PREFERENCES,
        needsMigration: true,
        error: null,
      };
    }
    return {
      preferences: DEFAULT_NOTIFICATION_PREFERENCES,
      needsMigration: false,
      error: error.message,
    };
  }

  if (!data) {
    return {
      preferences: DEFAULT_NOTIFICATION_PREFERENCES,
      needsMigration: false,
      error: null,
    };
  }

  const row = data as Partial<NotificationPreferences>;
  return {
    preferences: {
      likes_enabled: row.likes_enabled ?? true,
      follows_enabled: row.follows_enabled ?? true,
      reviews_enabled: row.reviews_enabled ?? true,
    },
    needsMigration: false,
    error: null,
  };
}

export async function saveNotificationPreferences(userId: string, preferences: NotificationPreferences) {
  const { error } = await supabase
    .from("notification_preferences")
    .upsert({
      user_id: userId,
      likes_enabled: preferences.likes_enabled,
      follows_enabled: preferences.follows_enabled,
      reviews_enabled: preferences.reviews_enabled,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
  return { error: error?.message ?? null };
}
