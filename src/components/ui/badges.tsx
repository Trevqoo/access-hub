"use client";

import React, { useState } from "react";
import {
  ACCESS_LEVEL_INFO,
  CONNECTION_STATUS_INFO,
  EMPLOYEE_STATUS_INFO,
  GRANT_STATUS_INFO,
  initialsFromName,
  SYSTEM_ROLE_INFO,
  TASK_STATUS_INFO,
  TECHNICAL_CONCEPTS,
} from "@/lib/domain/helpers";
import type {
  AccessLevel,
  ConnectionStatus,
  EmployeeStatus,
  GrantStatus,
  SystemRole,
  TaskStatus,
} from "@/lib/domain/types";
import { AlertTriangle, HelpCircle, X } from "lucide-react";

export type BadgeTone = "ok" | "warn" | "bad" | "info" | "off" | "brand";

const TONE_CLASSES: Record<BadgeTone, string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
  warn: "bg-amber-50 text-amber-800 border-amber-200/90",
  bad: "bg-red-50 text-red-800 border-red-200/90",
  info: "bg-sky-50 text-sky-800 border-sky-200/90",
  off: "bg-slate-100 text-slate-600 border-slate-200/90",
  brand: "bg-cyan-50 text-cyan-900 border-cyan-200/90",
};

export function ToneBadge({
  tone,
  symbol,
  label,
  title,
  className = "",
}: {
  tone: BadgeTone;
  symbol?: string;
  label: string;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5 whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {symbol ? (
        <span aria-hidden="true" className="font-semibold leading-none">
          {symbol}
        </span>
      ) : null}
      <span>{label}</span>
    </span>
  );
}

export function GrantStatusBadge({ status }: { status: GrantStatus }) {
  const info = GRANT_STATUS_INFO[status];
  return <ToneBadge tone={info.tone} symbol={info.symbol} label={info.label} />;
}

export function EmployeeStatusBadge({ status }: { status: EmployeeStatus }) {
  const info = EMPLOYEE_STATUS_INFO[status];
  return <ToneBadge tone={info.tone} symbol={info.symbol} label={info.label} />;
}

export function ConnectionStatusBadge({ status }: { status: ConnectionStatus }) {
  const info = CONNECTION_STATUS_INFO[status];
  return <ToneBadge tone={info.tone} symbol={info.symbol} label={info.label} />;
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const info = TASK_STATUS_INFO[status];
  return <ToneBadge tone={info.tone} symbol={info.symbol} label={info.label} />;
}

export function AccessLevelBadge({
  level,
  vendorRole,
  showVendorRole = false,
}: {
  level: AccessLevel;
  vendorRole?: string | null;
  showVendorRole?: boolean;
}) {
  const info = ACCESS_LEVEL_INFO[level];
  const symbolMap: Record<AccessLevel, string> = {
    NO_ACCESS: "—",
    VIEW_ONLY: "👁",
    STANDARD: "•",
    ELEVATED: "▲",
    ADMIN: "★",
  };
  return (
    <span className="inline-flex items-center gap-1.5" title={info.description}>
      <ToneBadge
        tone={info.tone}
        symbol={symbolMap[level]}
        label={info.shortLabel}
        title={info.description}
      />
      {showVendorRole && vendorRole ? (
        <span className="text-xs text-slate-500">({vendorRole})</span>
      ) : null}
    </span>
  );
}

export function SystemRoleBadge({ role }: { role: SystemRole }) {
  const info = SYSTEM_ROLE_INFO[role];
  return (
    <ToneBadge
      tone={info.badgeTone}
      symbol="◆"
      label={info.label}
      title={info.description}
    />
  );
}

const AVATAR_PALETTE = [
  "bg-cyan-100 text-cyan-900 border-cyan-200",
  "bg-emerald-100 text-emerald-900 border-emerald-200",
  "bg-sky-100 text-sky-900 border-sky-200",
  "bg-indigo-100 text-indigo-900 border-indigo-200",
  "bg-amber-100 text-amber-900 border-amber-200",
  "bg-teal-100 text-teal-900 border-teal-200",
];

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function UserAvatar({
  name,
  photoUrl,
  size = "md",
}: {
  name: string;
  photoUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
}) {
  const dims: Record<string, string> = {
    xs: "h-6 w-6 text-[10px]",
    sm: "h-8 w-8 text-xs",
    md: "h-9 w-9 text-xs",
    lg: "h-12 w-12 text-sm",
    xl: "h-16 w-16 text-lg",
  };
  const paletteClass = AVATAR_PALETTE[hashString(name) % AVATAR_PALETTE.length];

  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        className={`${dims[size]} rounded-full object-cover border border-slate-200 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${dims[size]} ${paletteClass} rounded-full border font-semibold inline-flex items-center justify-center shrink-0 select-none`}
    >
      {initialsFromName(name)}
    </div>
  );
}

export function ToolMark({
  name,
  category,
  size = "md",
}: {
  name: string;
  category?: string;
  size?: "sm" | "md" | "lg";
}) {
  const dims =
    size === "sm"
      ? "h-8 w-8 text-xs rounded-lg"
      : size === "lg"
        ? "h-11 w-11 text-base rounded-xl"
        : "h-9 w-9 text-xs rounded-xl";
  const letters = name
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || name.slice(0, 2).toUpperCase();

  const catTone =
    category?.includes("AI")
      ? "bg-teal-50 text-teal-800 border-teal-200"
      : category?.includes("Payments") || category?.includes("Finance")
        ? "bg-indigo-50 text-indigo-800 border-indigo-200"
        : category?.includes("Development") || category?.includes("Identity")
          ? "bg-slate-100 text-slate-800 border-slate-300"
          : "bg-sky-50 text-sky-900 border-sky-200";

  return (
    <div
      className={`${dims} ${catTone} border font-semibold inline-flex items-center justify-center shrink-0 select-none`}
    >
      {letters}
    </div>
  );
}

export function TechnicalTermBadge({
  conceptKey,
  labelOverride,
}: {
  conceptKey: keyof typeof TECHNICAL_CONCEPTS | string;
  labelOverride?: string;
}) {
  const info = TECHNICAL_CONCEPTS[conceptKey] ?? {
    term: labelOverride ?? conceptKey,
    explanation: "Standard connector method for managing user accounts.",
  };
  return (
    <span
      title={info.explanation}
      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 cursor-help"
    >
      <span>{labelOverride ?? info.term}</span>
      <HelpCircle className="h-3 w-3 text-slate-400" />
    </span>
  );
}

export function ConfirmActionModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  warningItems,
  confirmLabel = "Confirm Action",
  destructive = true,
  requireTypedText,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  warningItems?: string[];
  confirmLabel?: string;
  destructive?: boolean;
  requireTypedText?: string;
  busy?: boolean;
}) {
  const [typed, setTyped] = useState("");
  if (!open) return null;

  const canSubmit =
    !busy &&
    (!requireTypedText ||
      typed.trim().toLowerCase() === requireTypedText.trim().toLowerCase());

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                destructive
                  ? "bg-red-50 text-red-600 border border-red-200"
                  : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-600 leading-relaxed">{description}</p>

        {warningItems && warningItems.length > 0 ? (
          <ul className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            {warningItems.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="font-semibold text-slate-500">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {requireTypedText ? (
          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-700">
              Type <span className="font-mono font-semibold text-slate-900">{requireTypedText}</span> to confirm:
            </label>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requireTypedText}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
            />
          </div>
        ) : null}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-40 ${
              destructive
                ? "bg-red-600 hover:bg-red-700"
                : "bg-cyan-700 hover:bg-cyan-800"
            }`}
          >
            {busy ? "Processing…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
