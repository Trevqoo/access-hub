"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Building2, Globe, Lock, Mail, User } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { hydrateWorkspaceFromServer } from "@/lib/db/store";

export default function SignupPage() {
  const router = useRouter();
  const [companyName, setCompanyName] = useState("");
  const [workEmailDomain, setWorkEmailDomain] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("IT & Security Lead");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          companyName,
          workEmailDomain,
          name,
          title,
          email,
          password,
        }),
      });
      const json = (await res.json()) as { ok: boolean; message: string };
      if (!res.ok || !json.ok) {
        setError(json.message || "Could not create workspace.");
        return;
      }
      await hydrateWorkspaceFromServer(true);
      toast.success("Workspace created! Welcome to Access Hub.");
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
      <div className="lg:w-[44%] bg-slate-900 text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(14,116,144,0.35),transparent_55%)] pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <BrandMark size="lg" />
            <div>
              <div className="text-base font-bold tracking-tight">Access Hub</div>
              <div className="text-xs text-cyan-300 font-medium">
                Workspace Onboarding
              </div>
            </div>
          </div>

          <h1 className="mt-12 text-3xl font-semibold tracking-tight leading-tight">
            Launch your company’s dedicated Access Hub in 30 seconds.
          </h1>
          <p className="mt-4 text-sm text-slate-300 max-w-md leading-relaxed">
            Your workspace starts completely clean—ready to connect your SaaS catalogue, configure role access profiles, and onboard your team.
          </p>
        </div>

        <div className="relative z-10 mt-10 rounded-2xl border border-slate-800 bg-slate-800/50 p-5 text-xs text-slate-300 space-y-2">
          <div className="font-semibold text-white">What you get immediately:</div>
          <p>• Dedicated multi-tenant PostgreSQL workspace</p>
          <p>• 95+ SaaS connector blueprints &amp; custom internal tool support</p>
          <p>• Role-based permissions for IT, HR, Tool Owners, Managers &amp; Auditors</p>
        </div>
      </div>

      {/* Right Signup Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-lg space-y-6">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Create your company workspace
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              You’ll be set up as the Primary Global Admin and can invite your team afterwards.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {error}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Company Name
                </label>
                <div className="relative">
                  <Building2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Acme Corp"
                    className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Company Email Domain
                </label>
                <div className="relative">
                  <Globe className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={workEmailDomain}
                    onChange={(e) => setWorkEmailDomain(e.target.value)}
                    placeholder="acme.com"
                    className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    placeholder="Jordan Taylor"
                    className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Job Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Head of IT"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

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
                  placeholder="jordan@acme.com"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password (min. 8 characters)
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-cyan-800 disabled:opacity-60 transition cursor-pointer"
            >
              <span>{submitting ? "Creating Workspace…" : "Create Workspace & Continue"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
            Already have a workspace account?{" "}
            <Link
              href="/login"
              className="font-semibold text-cyan-700 hover:text-cyan-900"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
