import type { AuditDetails } from "@/lib/domain/types";

const SENSITIVE_KEY_PATTERN =
  /(secret|token|password|private_?key|api_?key|credential|authorization|bearer)/i;
const RAW_TOKEN_VALUE_PATTERN =
  /(sk_live_[A-Za-z0-9]+|sk_test_[A-Za-z0-9]+|xox[baprs]-[A-Za-z0-9-]+|ghp_[A-Za-z0-9]+|glpat-[A-Za-z0-9_-]+|Bearer\s+[A-Za-z0-9._-]+)/g;

export function maskSecretValue(rawSecret: string): string {
  const trimmed = rawSecret.trim();
  if (!trimmed) return "••••••••";
  const tail = trimmed.slice(-4).toUpperCase();
  return `••••••••${tail}`;
}

export function scrubAuditDetails(details: AuditDetails | undefined): AuditDetails {
  if (!details) return {};
  const clean: AuditDetails = {};
  for (const [key, value] of Object.entries(details)) {
    if (value === undefined) continue;
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = "[REDACTED]";
      continue;
    }
    clean[key] = String(value).replace(RAW_TOKEN_VALUE_PATTERN, "[REDACTED]");
  }
  return clean;
}

export function hasLiveServerCredential(toolId: string): boolean {
  if (typeof window !== "undefined" || typeof process === "undefined") {
    return false;
  }
  const envKey = `ACCESS_HUB_LIVE_${toolId.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_SECRET`;
  const val = process.env?.[envKey];
  return Boolean(val && val.trim().length > 0);
}
