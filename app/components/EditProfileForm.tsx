"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../supabase";

type EditableProfile = {
  user_id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  background_image_url: string | null;
  is_private: boolean;
  username_changed_at: string | null;
  display_name_changed_at: string | null;
};

const BACKGROUND_MIGRATION_HINT = "Background images need a database update. Apply supabase/migrations/202612190002_profile_banner_notifications.sql, then reload this page.";
const PROFILE_CHANGE_MIGRATION_HINT = "Username and name change limits need a database update. Apply supabase/migrations/202612210002_profile_change_cooldowns.sql, then reload this page.";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const USERNAME_COOLDOWN_MS = 30 * DAY_MS;
const DISPLAY_NAME_COOLDOWN_MS = 7 * DAY_MS;

function isMissingColumn(error: { code?: string; message?: string } | null, column: string) {
  if (!error) return false;
  return error.message?.toLowerCase().includes(column.toLowerCase()) === true;
}

function isMissingBackgroundColumn(error: { code?: string; message?: string } | null) {
  return isMissingColumn(error, "background_image_url");
}

function isMissingCooldownColumn(error: { code?: string; message?: string } | null) {
  return isMissingColumn(error, "username_changed_at")
    || isMissingColumn(error, "display_name_changed_at");
}

function getCooldownRemaining(timestamp: string | null | undefined, cooldownMs: number) {
  if (!timestamp) return null;
  const nextChangeAt = new Date(timestamp).getTime() + cooldownMs;
  const remainingMs = nextChangeAt - Date.now();
  if (!Number.isFinite(nextChangeAt) || remainingMs <= 0) return null;
  return { nextChangeAt, remainingMs };
}

function formatCooldownMessage(label: "username" | "name", remainingMs: number) {
  if (remainingMs < DAY_MS) {
    const hours = Math.max(1, Math.ceil(remainingMs / HOUR_MS));
    return `You can change your ${label} again in ${hours} hour${hours === 1 ? "" : "s"}.`;
  }
  const days = Math.max(1, Math.ceil(remainingMs / DAY_MS));
  return `You can change your ${label} again in ${days} day${days === 1 ? "" : "s"}.`;
}

export default function EditProfileForm() {
  const router = useRouter();
  const [profile, setProfile] = useState<EditableProfile | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [backgroundImageUrl, setBackgroundImageUrl] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [backgroundColumnMissing, setBackgroundColumnMissing] = useState(false);
  const [cooldownColumnsMissing, setCooldownColumnsMissing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const backgroundInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setError("Sign in to edit your profile.");
        setLoading(false);
        return;
      }

      const baseColumns = "user_id, username, display_name, bio, avatar_url, is_private";
      const cooldownColumns = "username_changed_at, display_name_changed_at";
      let profileResult = await supabase
        .from("profiles")
        .select(`${baseColumns}, background_image_url, ${cooldownColumns}`)
        .eq("user_id", user.id)
        .maybeSingle();
      let missingBackgroundColumn = false;
      let missingCooldownColumns = false;

      if (profileResult.error && isMissingBackgroundColumn(profileResult.error)) {
        missingBackgroundColumn = true;
        profileResult = await supabase
          .from("profiles")
          .select(`${baseColumns}, ${cooldownColumns}`)
          .eq("user_id", user.id)
          .maybeSingle();
      }
      if (profileResult.error && isMissingCooldownColumn(profileResult.error)) {
        missingCooldownColumns = true;
        profileResult = await supabase
          .from("profiles")
          .select(missingBackgroundColumn ? baseColumns : `${baseColumns}, background_image_url`)
          .eq("user_id", user.id)
          .maybeSingle();
      }
      if (profileResult.error && !missingBackgroundColumn && isMissingBackgroundColumn(profileResult.error)) {
        missingBackgroundColumn = true;
        profileResult = await supabase
          .from("profiles")
          .select(baseColumns)
          .eq("user_id", user.id)
          .maybeSingle();
      }

      if (!active) return;
      if (profileResult.error) {
        setError(profileResult.error.message);
        setLoading(false);
        return;
      }
      if (!profileResult.data) {
        setError("Your profile could not be found.");
        setLoading(false);
        return;
      }

      const loadedProfile = profileResult.data as EditableProfile;
      setProfile({
        ...loadedProfile,
        username_changed_at: loadedProfile.username_changed_at ?? null,
        display_name_changed_at: loadedProfile.display_name_changed_at ?? null,
      });
      setUsername(loadedProfile.username);
      setDisplayName(loadedProfile.display_name ?? "");
      setBio(loadedProfile.bio ?? "");
      setAvatarUrl(loadedProfile.avatar_url ?? "");
      setBackgroundImageUrl(loadedProfile.background_image_url ?? "");
      setIsPrivate(loadedProfile.is_private);
      setBackgroundColumnMissing(missingBackgroundColumn);
      setCooldownColumnsMissing(missingCooldownColumns);
      setLoading(false);
    };

    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const uploadPicture = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !profile) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("The profile picture must be 5 MB or smaller.");
      return;
    }

    setUploading(true);
    setError("");
    setNotice("");

    const { error: uploadError } = await supabase.storage
      .from("profile-pictures")
      .upload(`${profile.user_id}/avatar`, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      setUploading(false);
      setError(uploadError.message);
      return;
    }

    const { data } = supabase.storage
      .from("profile-pictures")
      .getPublicUrl(`${profile.user_id}/avatar`);
    const pictureUrl = `${data.publicUrl}?v=${Date.now()}`;
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: pictureUrl, updated_at: new Date().toISOString() })
      .eq("user_id", profile.user_id);

    setUploading(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }

    setAvatarUrl(pictureUrl);
    setProfile({ ...profile, avatar_url: pictureUrl });
    window.dispatchEvent(new Event("readit-profile-updated"));
    setNotice("Profile picture updated.");
  };

  const uploadBackgroundImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !profile) return;

    if (backgroundColumnMissing) {
      setError(BACKGROUND_MIGRATION_HINT);
      return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG, or WebP background image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("The background image must be 5 MB or smaller.");
      return;
    }

    setUploading(true);
    setError("");
    setNotice("");

    const storagePath = `${profile.user_id}/background`;
    const { error: uploadError } = await supabase.storage
      .from("profile-pictures")
      .upload(storagePath, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      setUploading(false);
      setError(uploadError.message);
      return;
    }

    const { data } = supabase.storage.from("profile-pictures").getPublicUrl(storagePath);
    const imageUrl = `${data.publicUrl}?v=${Date.now()}`;
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ background_image_url: imageUrl, updated_at: new Date().toISOString() })
      .eq("user_id", profile.user_id);

    setUploading(false);
    if (updateError) {
      if (isMissingBackgroundColumn(updateError)) {
        setBackgroundColumnMissing(true);
        setError(BACKGROUND_MIGRATION_HINT);
      } else {
        setError(updateError.message);
      }
      return;
    }

    setBackgroundImageUrl(imageUrl);
    setProfile({ ...profile, background_image_url: imageUrl });
    window.dispatchEvent(new Event("readit-profile-updated"));
    setNotice("Profile background updated.");
  };

  const removeBackgroundImage = async () => {
    if (!profile) return;
    if (backgroundColumnMissing) {
      setError(BACKGROUND_MIGRATION_HINT);
      return;
    }

    setUploading(true);
    setError("");
    setNotice("");
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ background_image_url: null, updated_at: new Date().toISOString() })
      .eq("user_id", profile.user_id);

    if (updateError) {
      setUploading(false);
      if (isMissingBackgroundColumn(updateError)) {
        setBackgroundColumnMissing(true);
        setError(BACKGROUND_MIGRATION_HINT);
      } else {
        setError(updateError.message);
      }
      return;
    }

    await supabase.storage.from("profile-pictures").remove([`${profile.user_id}/background`]);
    setUploading(false);
    setBackgroundImageUrl("");
    setProfile({ ...profile, background_image_url: null });
    window.dispatchEvent(new Event("readit-profile-updated"));
    setNotice("Profile background removed.");
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!profile) return;

    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(normalizedUsername)) {
      setError("Username must be 3–30 characters using only letters, numbers, and underscores.");
      return;
    }
    if (displayName.trim().length > 80 || bio.trim().length > 500) {
      setError("Name must be 80 characters or fewer and bio 500 characters or fewer.");
      return;
    }

    const normalizedDisplayName = displayName.trim() || null;
    const usernameChanged = normalizedUsername !== profile.username.trim().toLowerCase();
    const displayNameChanged = normalizedDisplayName !== (profile.display_name?.trim() || null);
    if (!cooldownColumnsMissing) {
      if (usernameChanged) {
        const remaining = getCooldownRemaining(profile.username_changed_at, USERNAME_COOLDOWN_MS);
        if (remaining) {
          setError(formatCooldownMessage("username", remaining.remainingMs));
          return;
        }
      }
      if (displayNameChanged) {
        const remaining = getCooldownRemaining(profile.display_name_changed_at, DISPLAY_NAME_COOLDOWN_MS);
        if (remaining) {
          setError(formatCooldownMessage("name", remaining.remainingMs));
          return;
        }
      }
    }

    setSaving(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase
      .from("profiles")
      .update({
        username: normalizedUsername,
        display_name: normalizedDisplayName,
        bio: bio.trim() || null,
        is_private: isPrivate,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", profile.user_id);

    setSaving(false);
    if (saveError) {
      setError(saveError.code === "23505"
        ? "That username is already taken. Try another one."
        : saveError.message);
      return;
    }

    window.dispatchEvent(new Event("readit-profile-updated"));
    router.push("/me");
    router.refresh();
  };

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-10 text-slate-100 sm:px-8">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-orange-400/30 border-t-orange-400" aria-hidden="true" />
          Loading profile settings...
        </div>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-10 text-slate-100 sm:px-8">
        <div className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-8 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)]">
          <p role="alert" className="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</p>
          <Link href="/login" className="mt-4 inline-block font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
            Log in
          </Link>
        </div>
      </main>
    );
  }

  const profileName = displayName.trim() || username || "Reader";
  const inputClass = "w-full rounded-xl border border-white/10 bg-[#08162b] px-4 py-3 text-sm font-normal text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-orange-400/60 focus:outline-none focus:ring-4 focus:ring-orange-500/15 disabled:cursor-not-allowed disabled:opacity-60";
  const usernameCooldown = getCooldownRemaining(profile.username_changed_at, USERNAME_COOLDOWN_MS);
  const displayNameCooldown = getCooldownRemaining(profile.display_name_changed_at, DISPLAY_NAME_COOLDOWN_MS);
  const usernameCooldownMessage = usernameCooldown
    ? formatCooldownMessage("username", usernameCooldown.remainingMs)
    : "";
  const displayNameCooldownMessage = displayNameCooldown
    ? formatCooldownMessage("name", displayNameCooldown.remainingMs)
    : "";
  const usernameLocked = cooldownColumnsMissing || Boolean(usernameCooldown);
  const displayNameLocked = cooldownColumnsMissing || Boolean(displayNameCooldown);

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 text-slate-100 sm:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/me"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-blue-200"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5m6-6-6 6 6 6" />
          </svg>
          Back to profile
        </Link>
        <span className="rounded-full border border-white/10 bg-white/[0.035] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
          Profile settings
        </span>
      </div>

      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0b1b32]/80 p-5 shadow-[0_32px_80px_-38px_rgba(0,0,0,0.9)] backdrop-blur sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-orange-500/10 blur-3xl"
        />
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-300">Public identity</p>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">Edit profile</h1>
              <p className="mt-1.5 text-sm leading-6 text-slate-400">Update your picture and the details readers see.</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {backgroundImageUrl && (
                <span className="relative h-12 w-20 overflow-hidden rounded-lg border border-white/10">
                  <Image
                    src={backgroundImageUrl}
                    alt="Current profile background"
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-cover"
                  />
                </span>
              )}
              <input
                ref={backgroundInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={uploadBackgroundImage}
                disabled={uploading || backgroundColumnMissing}
                className="sr-only"
                aria-label="Choose profile background image"
              />
              <button
                type="button"
                onClick={() => backgroundInputRef.current?.click()}
                disabled={uploading || backgroundColumnMissing}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {backgroundImageUrl ? "Change background" : "Add background image"}
              </button>
              {backgroundImageUrl && !backgroundColumnMissing && (
                <button
                  type="button"
                  onClick={() => void removeBackgroundImage()}
                  disabled={uploading}
                  className="inline-flex items-center rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          {backgroundColumnMissing && (
            <p className="mt-4 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-200">
              {BACKGROUND_MIGRATION_HINT}
            </p>
          )}
          {cooldownColumnsMissing && (
            <p className="mt-4 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-200">
              {PROFILE_CHANGE_MIGRATION_HINT}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-5 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-5 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              {notice}
            </p>
          )}

          <form onSubmit={saveProfile} className="mt-7 grid gap-5">
            <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 sm:flex-row sm:items-center">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 via-sky-500 to-cyan-400 text-2xl font-black text-white shadow-[0_18px_38px_-18px_rgba(59,130,246,0.9)] ring-2 ring-white/10">
                <span>{profileName.charAt(0).toUpperCase()}</span>
                {avatarUrl && (
                  <Image
                    key={avatarUrl}
                    src={avatarUrl}
                    alt=""
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-cover"
                    onError={(event) => {
                      event.currentTarget.style.opacity = "0";
                    }}
                  />
                )}
              </div>
              <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-semibold text-slate-200">
                Profile picture
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={uploadPicture}
                  disabled={uploading}
                  className="w-full max-w-full rounded-xl border border-white/10 bg-[#08162b] px-3 py-2.5 text-sm font-normal text-slate-300 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15 disabled:opacity-60"
                />
                <span className="text-xs font-normal text-slate-500">JPG, PNG, or WebP; maximum 5 MB.</span>
              </label>
            </div>

            {uploading && (
              <p role="status" className="flex items-center gap-2 text-sm text-blue-200">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
                Uploading image...
              </p>
            )}

            <label className="grid gap-2 text-sm font-semibold text-slate-200">
              Username
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                minLength={3}
                maxLength={30}
                autoComplete="username"
                required
                disabled={usernameLocked}
                className={inputClass}
              />
              <span className="text-xs font-normal text-slate-500">
                3–30 letters, numbers, or underscores. Your profile URL will change. Username can only be changed after 30 days.
              </span>
              {usernameCooldownMessage && (
                <span className="text-xs font-medium text-amber-300">{usernameCooldownMessage}</span>
              )}
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-200">
              Name
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={80}
                autoComplete="name"
                disabled={displayNameLocked}
                className={inputClass}
              />
              <span className="text-xs font-normal text-slate-500">
                Name can only be changed after 7 days.
              </span>
              {displayNameCooldownMessage && (
                <span className="text-xs font-medium text-amber-300">{displayNameCooldownMessage}</span>
              )}
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-200">
              Bio
              <textarea
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={500}
                rows={5}
                className={`${inputClass} resize-y`}
              />
              <span className="text-right text-xs font-normal text-slate-500">{bio.length}/500</span>
            </label>

            <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(event) => setIsPrivate(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-blue-500"
              />
              <span>Make my profile private</span>
            </label>

            <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:items-center sm:justify-end">
              <Link
                href="/me"
                className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={saving || uploading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_16px_38px_-16px_rgba(249,115,22,0.95)] transition hover:bg-orange-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
