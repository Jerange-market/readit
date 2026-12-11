"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../supabase";

type EditableProfile = {
  user_id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_private: boolean;
};

export default function EditProfileForm() {
  const router = useRouter();
  const [profile, setProfile] = useState<EditableProfile | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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

      const { data, error: profileError } = await supabase
        .from("profiles")
        .select("user_id, username, display_name, bio, avatar_url, is_private")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!active) return;
      if (profileError) {
        setError(profileError.message);
        setLoading(false);
        return;
      }
      if (!data) {
        setError("Your profile could not be found.");
        setLoading(false);
        return;
      }

      const loadedProfile = data as EditableProfile;
      setProfile(loadedProfile);
      setUsername(loadedProfile.username);
      setDisplayName(loadedProfile.display_name ?? "");
      setBio(loadedProfile.bio ?? "");
      setAvatarUrl(loadedProfile.avatar_url ?? "");
      setIsPrivate(loadedProfile.is_private);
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

    setSaving(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase
      .from("profiles")
      .update({
        username: normalizedUsername,
        display_name: displayName.trim() || null,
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
    return <main className="mx-auto min-h-screen max-w-3xl p-6">Loading profile settings...</main>;
  }

  if (!profile) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl p-6">
        <p role="alert" className="text-red-700">{error}</p>
        <Link href="/login" className="mt-4 inline-block text-blue-700 hover:underline">Log in</Link>
      </main>
    );
  }

  const profileName = displayName.trim() || username || "Reader";

  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-[#fffaf4] px-4 py-8 sm:px-8">
      <Link href="/me" className="text-sm font-semibold text-slate-600 hover:text-orange-700">
        ← Back to profile
      </Link>

      <section className="mt-5 rounded-2xl border border-orange-100 bg-white p-5 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">Edit profile</h1>
        <p className="mt-1 text-sm text-slate-600">Update your picture and the details readers see.</p>

        {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</p>}

        <form onSubmit={saveProfile} className="mt-6 grid gap-5">
          <div className="flex items-center gap-4">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-2xl font-bold text-blue-700">
              <span>{profileName.charAt(0).toUpperCase()}</span>
              {avatarUrl && (
                <img
                  key={avatarUrl}
                  src={avatarUrl}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full object-cover"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
            </div>
            <label className="grid gap-1 text-sm font-semibold text-slate-800">
              Profile picture
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={uploadPicture}
                disabled={uploading}
                className="max-w-full text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-2 file:font-semibold file:text-orange-800"
              />
              <span className="font-normal text-slate-500">JPG, PNG, or WebP; maximum 5 MB.</span>
            </label>
          </div>

          {uploading && <p role="status" className="text-sm text-slate-600">Uploading picture...</p>}

          <label className="grid gap-1 text-sm font-semibold text-slate-800">
            Username
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              minLength={3}
              maxLength={30}
              autoComplete="username"
              required
              className="rounded-lg border border-slate-300 p-3 font-normal"
            />
            <span className="font-normal text-slate-500">3–30 letters, numbers, or underscores. Your profile URL will change.</span>
          </label>

          <label className="grid gap-1 text-sm font-semibold text-slate-800">
            Name
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={80}
              autoComplete="name"
              className="rounded-lg border border-slate-300 p-3 font-normal"
            />
          </label>

          <label className="grid gap-1 text-sm font-semibold text-slate-800">
            Bio
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={500}
              rows={5}
              className="rounded-lg border border-slate-300 p-3 font-normal"
            />
            <span className="text-right text-xs font-normal text-slate-500">{bio.length}/500</span>
          </label>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isPrivate} onChange={(event) => setIsPrivate(event.target.checked)} />
            Make my profile private
          </label>

          <button
            type="submit"
            disabled={saving || uploading}
            className="w-full rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white transition hover:bg-orange-700 disabled:opacity-50 sm:w-fit"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </form>
      </section>
    </main>
  );
}
