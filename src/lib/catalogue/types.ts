/**
 * SaaS catalogue data model.
 *
 * IMPORTANT — Verified Information Rule:
 * Capabilities must never be inferred from the category. Every product carries its
 * own capability metadata. A capability may only be marked SUPPORTED / PLAN_DEPENDENT
 * when it is backed by official vendor documentation (stored in the doc URL fields).
 * When unsure, use UNKNOWN and verificationStatus NEEDS_REVIEW.
 */

export const CATALOGUE_CATEGORIES = [
  "Identity & Security",
  "Cloud & Productivity",
  "Communication",
  "Project & Work Management",
  "Development",
  "CRM & Sales",
  "Customer Support",
  "Payments & Finance",
  "Design & Creative",
  "Marketing",
  "HR & People",
  "Data & Analytics",
  "AI & AI Development",
  "Automation",
  "E-commerce & Business",
  "Other",
] as const;

export type CatalogueCategory = (typeof CATALOGUE_CATEGORIES)[number];

/** How Access Hub can connect to a provider. */
export type ConnectionMethod =
  | "OAUTH2"
  | "API_TOKEN"
  | "SERVICE_ACCOUNT"
  | "SCIM"
  | "SAML_SSO"
  | "WEBHOOK"
  | "MANUAL";

/** Lifecycle capabilities Access Hub cares about. */
export type CapabilityKey =
  | "createUser"
  | "inviteUser"
  | "readUsers"
  | "disableUser"
  | "removeUser"
  | "changeRole"
  | "assignGroup"
  | "readLicenceUsage"
  | "sso"
  | "scim"
  | "webhooks";

/**
 * Vendor-level capability state.
 * - SUPPORTED: documented by the vendor and generally available.
 * - PLAN_DEPENDENT: documented, but only on certain subscription tiers.
 * - LIMITED: partially supported (e.g. invite only, no role change).
 * - UNSUPPORTED: vendor documentation states it is not available.
 * - UNKNOWN: not verified — never present as supported.
 */
export type CapabilityState =
  | "SUPPORTED"
  | "PLAN_DEPENDENT"
  | "LIMITED"
  | "MANUAL"
  | "UNSUPPORTED"
  | "UNKNOWN";

export type Availability = "AVAILABLE" | "PLAN_DEPENDENT" | "LIMITED" | "UNAVAILABLE" | "UNKNOWN";

export type ProvisioningMethod = "SCIM" | "API" | "IDP_PUSH" | "MANUAL";

export type VerificationStatus =
  | "VERIFIED"
  | "PLAN_DEPENDENT"
  | "LIMITED"
  | "MANUAL"
  | "MANUAL_ONLY"
  | "NEEDS_REVIEW";

export interface CatalogueEntry {
  /** kebab-case unique id, e.g. "google-workspace" */
  id: string;
  productName: string;
  vendorName: string;
  /** Alternative names used by search, e.g. ["G Suite", "GSuite"] */
  aliases: string[];
  /** We never hot-link vendor logos; a neutral monogram tile is rendered instead. */
  logo: { monogram: string; color: string };
  category: CatalogueCategory;
  /** One plain-English sentence describing the product. */
  description: string;
  officialHomepage: string;
  /** Official vendor API docs. null when none exists or not yet confirmed. */
  officialApiDocumentation: string | null;
  /** Official vendor admin / user-management / SSO / SCIM docs. null when not confirmed. */
  officialAdminDocumentation: string | null;
  connectionMethods: ConnectionMethod[];
  recommendedConnection: ConnectionMethod;
  supportedCapabilities: Record<CapabilityKey, CapabilityState>;
  provisioningMethods: ProvisioningMethod[];
  ssoAvailability: Availability;
  scimAvailability: Availability;
  apiAvailability: Availability;
  /** Plain English, e.g. "Owner, Admin, Member and Guest roles in the workspace." */
  roleManagement: string;
  /** Plain English, e.g. "Seat counts visible in admin console; API exposure unknown." */
  licenceManagement: string;
  webhooks: Availability;
  /** Manual provisioning is ALWAYS possible as a fallback. */
  manualFallback: true;
  /** e.g. "SCIM requires Business+ or Enterprise Grid." null if none known. */
  planRestrictions: string | null;
  verificationStatus: VerificationStatus;
  /** ISO date (YYYY-MM-DD) of last documentation review, null if never reviewed. */
  lastDocumentationReview: string | null;
  /** Vendor role names known from official docs, e.g. ["Administrator", "Analyst"]. */
  vendorRoles: string[];
  /** Optional reviewer notes (what was / was not confirmed). */
  notes?: string;
}

export const CAPABILITY_KEYS: CapabilityKey[] = [
  "createUser",
  "inviteUser",
  "readUsers",
  "disableUser",
  "removeUser",
  "changeRole",
  "assignGroup",
  "readLicenceUsage",
  "sso",
  "scim",
  "webhooks",
];

export const CAPABILITY_LABELS: Record<CapabilityKey, string> = {
  createUser: "Create User",
  inviteUser: "Invite User",
  readUsers: "Read Users",
  disableUser: "Disable User",
  removeUser: "Remove User",
  changeRole: "Change Role",
  assignGroup: "Assign Group",
  readLicenceUsage: "Read Licence Usage",
  sso: "SSO",
  scim: "SCIM",
  webhooks: "Webhooks",
};

export const CONNECTION_METHOD_INFO: Record<ConnectionMethod, { label: string; help: string }> = {
  OAUTH2: {
    label: "OAuth 2.0",
    help: "Connects Access Hub securely to another service without sharing the administrator’s password.",
  },
  API_TOKEN: {
    label: "API Key / API Token",
    help: "A secret credential used by Access Hub to communicate with a provider.",
  },
  SERVICE_ACCOUNT: {
    label: "Service Account",
    help: "A dedicated non-human account with limited permissions that Access Hub uses to act on the provider.",
  },
  SCIM: {
    label: "SCIM",
    help: "Automatically creates, updates and disables employee accounts.",
  },
  SAML_SSO: {
    label: "SSO / SAML",
    help: "Lets employees sign in using their company identity.",
  },
  WEBHOOK: {
    label: "Webhook",
    help: "The provider notifies Access Hub when something changes, such as a user being removed.",
  },
  MANUAL: {
    label: "Manual",
    help: "An administrator completes this access change manually.",
  },
};

export type BadgeTone = "ok" | "warn" | "bad" | "info" | "off" | "brand";

export const CAPABILITY_STATE_INFO: Record<
  CapabilityKey extends never ? never : CapabilityState,
  { label: string; tone: BadgeTone; description: string }
> = {
  SUPPORTED: {
    label: "Supported",
    tone: "ok",
    description: "Documented by the vendor and available via official integration.",
  },
  PLAN_DEPENDENT: {
    label: "Plan-Dependent",
    tone: "info",
    description: "Supported only on specific vendor subscription tiers (e.g. Enterprise).",
  },
  LIMITED: {
    label: "Limited",
    tone: "warn",
    description: "Partially supported by vendor APIs or requires complementary manual steps.",
  },
  MANUAL: {
    label: "Manual",
    tone: "warn",
    description: "Handled via tracked manual administrator tasks.",
  },
  UNSUPPORTED: {
    label: "Not Supported",
    tone: "off",
    description: "Vendor documentation states this capability is not exposed via API/SCIM.",
  },
  UNKNOWN: {
    label: "Unknown",
    tone: "off",
    description: "Not yet verified against official vendor documentation.",
  },
};

export const VERIFICATION_STATUS_INFO: Record<
  VerificationStatus,
  { label: string; tone: BadgeTone; description: string }
> = {
  VERIFIED: {
    label: "Verified",
    tone: "ok",
    description: "Capabilities verified against official vendor documentation.",
  },
  PLAN_DEPENDENT: {
    label: "Plan-Dependent",
    tone: "info",
    description: "SCIM/API capabilities depend on the active subscription plan.",
  },
  LIMITED: {
    label: "Limited API",
    tone: "warn",
    description: "Partial automation supported; some actions require manual tasks.",
  },
  MANUAL: {
    label: "Manual",
    tone: "off",
    description: "Managed through tracked manual provisioning tasks.",
  },
  MANUAL_ONLY: {
    label: "Manual Only",
    tone: "off",
    description: "Managed through tracked manual provisioning tasks.",
  },
  NEEDS_REVIEW: {
    label: "Needs Review",
    tone: "warn",
    description: "Documentation requires administrator verification before enabling automation.",
  },
};

