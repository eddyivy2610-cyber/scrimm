"use client";

import React, { useMemo, useRef, useState } from "react";
import type { PublicUser, StudyField } from "@/lib/user-store";

interface ProfileFormProps {
  user: PublicUser;
  availableSubjects: string[];
  onSaved?: (user: PublicUser) => void;
  onSkip?: () => void;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
}

const COMPULSORY_SUBJECT = "English";
const MAX_SUBJECTS = 4;

export function ProfileForm({
  user,
  availableSubjects,
  onSaved,
  onSkip,
  title = "Complete Your Profile",
  subtitle = "Optional details — you can update these anytime in Settings.",
  submitLabel = "Save Profile",
}: ProfileFormProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    user.avatarUrl ?? null
  );
  const [avatarUploading, setAvatarUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [field, setField] = useState<StudyField | "">(user.field ?? "");
  const [extras, setExtras] = useState<string[]>(() =>
    (user.subjectCombination ?? []).filter(
      (s) => s !== COMPULSORY_SUBJECT && availableSubjects.includes(s)
    )
  );
  const [targetScore, setTargetScore] = useState<string>(
    typeof user.targetScore === "number" ? String(user.targetScore) : ""
  );
  const [leaderboardOptOut, setLeaderboardOptOut] = useState<boolean>(
    Boolean(user.leaderboardOptOut)
  );
  const [emailUpdatesConsent, setEmailUpdatesConsent] = useState<boolean>(
    Boolean(user.emailUpdatesConsent)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const optionalSubjects = useMemo(
    () => availableSubjects.filter((s) => s !== COMPULSORY_SUBJECT),
    [availableSubjects]
  );

  const toggleSubject = (subj: string) => {
    setExtras((prev) => {
      if (prev.includes(subj)) return prev.filter((s) => s !== subj);
      if (prev.length >= MAX_SUBJECTS - 1) return prev;
      return [...prev, subj];
    });
  };

  const initials = useMemo(() => {
    const parts = (displayName || user.fullName || "U")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "U";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [displayName, user.fullName]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError(null);
    setSavedNotice(null);

    if (file.size > 3 * 1024 * 1024) {
      setError("Avatar image must be smaller than 3 MB.");
      return;
    }

    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: PublicUser;
        avatarUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Unable to upload avatar image.");
        return;
      }
      setAvatarUrl(data.avatarUrl ?? data.user.avatarUrl ?? null);
      setSavedNotice("Profile photo updated.");
      onSaved?.(data.user);
    } catch {
      setError("Network error while uploading avatar.");
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setError(null);
    setSavedNotice(null);
    setAvatarUploading(true);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as {
        user?: PublicUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Unable to remove avatar.");
        return;
      }
      setAvatarUrl(null);
      setSavedNotice("Profile photo removed.");
      onSaved?.(data.user);
    } catch {
      setError("Network error while removing avatar.");
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    const parsedScore =
      targetScore.trim() === "" ? null : Number(targetScore.trim());
    if (
      parsedScore !== null &&
      (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 400)
    ) {
      setError("Target score must be between 0 and 400.");
      return;
    }

    const combination =
      extras.length > 0 ? [COMPULSORY_SUBJECT, ...extras] : [];

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim() || user.displayName,
          phone: phone.trim(),
          field: field || null,
          subjectCombination: combination,
          targetScore: parsedScore,
          leaderboardOptOut,
          emailUpdatesConsent,
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Unable to save profile.");
        return;
      }
      setSavedNotice("Profile saved.");
      onSaved?.(data.user);
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <h2 className="text-lg sm:text-xl font-extrabold text-gray-900">
          {title}
        </h2>
        <p className="text-xs sm:text-sm text-gray-500 mt-1">{subtitle}</p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
          {savedNotice}
        </div>
      )}

      {/* Profile Avatar Upload */}
      <div className="flex flex-wrap items-center gap-4 p-4 rounded-2xl bg-gray-50/90 border border-gray-200/80">
        <div className="w-16 h-16 rounded-full bg-[#1e3a8a] text-white text-lg font-extrabold flex items-center justify-center overflow-hidden shrink-0 ring-2 ring-white shadow-xs">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={`${displayName || user.fullName} avatar`}
              className="w-full h-full object-cover"
            />
          ) : (
            <span>{initials}</span>
          )}
        </div>

        <div className="flex-1 min-w-[180px] space-y-1">
          <div className="text-xs font-bold text-gray-900">Profile Photo</div>
          <p className="text-[11px] text-gray-500">
            JPG, PNG, WebP, or GIF up to 3 MB. Saved securely to Cloudinary.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleAvatarChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={avatarUploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-1.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {avatarUploading
                ? "Uploading..."
                : avatarUrl
                  ? "Change Photo"
                  : "Upload Photo"}
            </button>
            {avatarUrl && (
              <button
                type="button"
                disabled={avatarUploading}
                onClick={() => void handleRemoveAvatar()}
                className="px-3 py-1.5 rounded-full border border-gray-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-xs font-semibold text-gray-600 transition-colors cursor-pointer disabled:opacity-50"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-gray-700">
            Phone number (optional)
          </span>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 0803 123 4567"
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb]"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-gray-700">
            Target UTME score (optional, /400)
          </span>
          <input
            type="number"
            min={0}
            max={400}
            value={targetScore}
            onChange={(e) => setTargetScore(e.target.value)}
            placeholder="e.g. 320"
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb]"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-gray-700">
            Leaderboard display name
          </span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb]"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-gray-700">
            Field of study (optional)
          </span>
          <select
            value={field}
            onChange={(e) => setField(e.target.value as StudyField | "")}
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900 bg-white outline-none focus:border-[#2563eb]"
          >
            <option value="">Choose later</option>
            <option value="science">Science</option>
            <option value="arts">Arts</option>
            <option value="commercial">Commercial</option>
          </select>
        </label>
      </div>

      {/* UTME Subject Combination (English + 3) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-gray-700">
              UTME Subject Combination (English + up to 3)
            </span>
            <p className="text-[11px] text-gray-500">
              Needed before your first mock exam.
            </p>
          </div>
          <span className="text-xs font-bold text-[#1d4ed8] bg-[#eff6ff] px-2.5 py-0.5 rounded-full">
            {extras.length > 0 ? extras.length + 1 : 1} / 4
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#2563eb] text-white text-xs font-semibold">
            ✓ Use of English (Compulsory)
          </span>
          {optionalSubjects.map((subj) => {
            const active = extras.includes(subj);
            const disabled = !active && extras.length >= MAX_SUBJECTS - 1;
            return (
              <button
                key={subj}
                type="button"
                disabled={disabled}
                onClick={() => toggleSubject(subj)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? "bg-[#eff6ff] border-[#2563eb] text-[#1d4ed8] cursor-pointer"
                    : disabled
                      ? "bg-gray-50 border-gray-100 text-gray-400 cursor-not-allowed"
                      : "bg-white border-gray-200 text-gray-700 hover:border-[#93c5fd] cursor-pointer"
                }`}
              >
                {active ? "✓ " : "+ "}
                {subj}
              </button>
            );
          })}
        </div>
      </div>

      {/* Leaderboard opt-out */}
      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-gray-200 bg-gray-50/60 cursor-pointer">
        <input
          type="checkbox"
          checked={leaderboardOptOut}
          onChange={(e) => setLeaderboardOptOut(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-[#2563eb] rounded cursor-pointer"
        />
        <div>
          <div className="text-xs sm:text-sm font-semibold text-gray-900">
            Opt out of the public leaderboard
          </div>
          <p className="text-[11px] text-gray-500">
            Your scores remain private in My Results and will not be displayed
            publicly.
          </p>
        </div>
      </label>

      {/* Email updates consent */}
      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-gray-200 bg-gray-50/60 cursor-pointer">
        <input
          type="checkbox"
          checked={emailUpdatesConsent}
          onChange={(e) => setEmailUpdatesConsent(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-[#2563eb] rounded cursor-pointer"
        />
        <div>
          <div className="text-xs sm:text-sm font-semibold text-gray-900">
            Email notifications for new subjects &amp; updates
          </div>
          <p className="text-[11px] text-gray-500">
            Get a short email whenever a new subject, past-question pack, or
            study material is added.
          </p>
        </div>
      </label>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="px-4 py-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
          >
            Skip for now
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer transition-colors"
        >
          {saving ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
