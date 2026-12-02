"use client";

import React from "react";

export function BrandMark({
  logoUrl,
  companyName,
  size = "md",
}: {
  logoUrl?: string | null;
  companyName?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const dim =
    size === "lg" ? "h-10 w-10" : size === "sm" ? "h-7 w-7" : "h-8 w-8";

  if (logoUrl && logoUrl.trim().length > 0) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={logoUrl}
        alt={companyName || "Workspace Logo"}
        className={`${dim} rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0`}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 36 36"
      fill="none"
      className={`${dim} shrink-0 shadow-xs rounded-xl`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ahBrandGrad" x1="4" y1="2" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0891b2" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="10" fill="url(#ahBrandGrad)" />
      <path
        d="M18 7.5L27 11.2V17.4C27 22.9 23.15 27.6 18 29C12.85 27.6 9 22.9 9 17.4V11.2L18 7.5Z"
        stroke="white"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="16.5" r="2.5" fill="white" />
      <path d="M18 19V23" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
