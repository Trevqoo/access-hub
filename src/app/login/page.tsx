"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { hydrateWorkspaceFromServer } from "@/lib/db/store";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as { ok: boolean; message: string };
      if (!res.ok || !json.ok) {
        setError(json.message || "Invalid email or password.");
        return;
      }
      await hydrateWorkspaceFromServer(true);
      toast.success("Welcome back to Access Hub.");
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-cyan-50/50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-[46%] bg-slate-900 text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(14,116,144,0.35),transparent_55%)] pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <BrandMark size="lg" />
            <div>
              <div className="text-base font-bold tracking-tight">Access Hub</div>
              <div className="text-xs text-cyan-300 font-medium">
                SaaS Identity &amp; Access Governance
              </div>
            </div>
          </div>

          <h1 className="mt-12 text-3xl lg:text-4xl font-semibold tracking-tight leading-tight">
            Clean, automated employee software access for your company.
          </h1>
          <p className="mt-4 text-sm text-slate-300 max-w-md leading-relaxed">
            Centralize SaaS onboarding, role changes, offboarding, approvals, and quarterly compliance reviews in one isolated workspace for your organization.
          </p>
        </div>

        <div className="relative z-10 mt-10 space-y-3 border-t border-slate-800 pt-8 text-xs text-slate-300">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>Isolated multi-tenant workspace per company</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>Encrypted connector secret vault &amp; full audit log</span>
          </div>
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>Joiner, Mover &amp; Leaver workflows with manual fallback</span>
          </div>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Sign in to your workspace
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Enter your work email and password to access your organization.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {error}
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-cyan-800 disabled:opacity-60 transition cursor-pointer"
            >
              <span>{submitting ? "Signing in…" : "Sign In"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="border-t border-slate-200 pt-6 text-center text-sm text-slate-600">
            New organization?{" "}
            <Link
              href="/signup"
              className="font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Create a company workspace
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
