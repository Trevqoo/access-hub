"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, Lock, User } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { hydrateWorkspaceFromServer } from "@/lib/db/store";

export default function AcceptInvitePage() {
  const params = useParams<{ token?: string }>();
  const router = useRouter();
  const token = String(params?.token || "");

  const [loading, setLoading] = useState(true);
  const [inviteInfo, setInviteInfo] = useState<{
    valid: boolean;
    message?: string;
    email?: string;
    name?: string;
    role?: string;
    companyName?: string;
  } | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(
          `/api/auth/invitations/accept?token=${encodeURIComponent(token)}`
        );
        const json = await res.json();
        if (!active) return;
        setInviteInfo(json);
        if (json.name) setName(json.name);
      } catch {
        if (active) setInviteInfo({ valid: false, message: "Could not verify invitation." });
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) void load();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, name, password }),
      });
      const json = (await res.json()) as { ok: boolean; message: string };
      if (!res.ok || !json.ok) {
        toast.error(json.message || "Could not accept invitation.");
        return;
      }
      await hydrateWorkspaceFromServer(true);
      toast.success("Account activated! Welcome to Access Hub.");
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Network error.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <BrandMark size="md" />
          <div>
            <div className="text-sm font-bold text-slate-900">Access Hub</div>
            <div className="text-xs text-slate-500">Team Invitation</div>
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Verifying your invitation…
          </div>
        ) : !inviteInfo?.valid ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
              {inviteInfo?.message || "This invitation link is invalid or expired."}
            </div>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Go to Sign In <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <form onSubmit={handleAccept} className="space-y-4">
            <div className="rounded-xl border border-cyan-200 bg-cyan-50/70 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-900">
                <CheckCircle2 className="h-4 w-4 text-cyan-700" />
                <span>Invited to {inviteInfo.companyName}</span>
              </div>
              <p className="text-xs text-slate-600">
                Email: <strong>{inviteInfo.email}</strong> · Role:{" "}
                <strong>{inviteInfo.role?.replace("_", " ")}</strong>
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Your Full Name
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Choose Password (min. 8 characters)
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-800 disabled:opacity-60 transition cursor-pointer"
            >
              <span>{submitting ? "Activating Account…" : "Accept Invitation & Sign In"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
