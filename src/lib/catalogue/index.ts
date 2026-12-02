import { CATALOGUE_PART_A } from "./data/part-a";
import { CATALOGUE_PART_B } from "./data/part-b";
import { CATALOGUE_PART_C } from "./data/part-c";
import {
  CAPABILITY_KEYS,
  CAPABILITY_LABELS,
  CAPABILITY_STATE_INFO,
  CATALOGUE_CATEGORIES,
  CONNECTION_METHOD_INFO,
  VERIFICATION_STATUS_INFO,
  type Availability,
  type CapabilityKey,
  type CapabilityState,
  type CatalogueCategory,
  type CatalogueEntry,
  type ConnectionMethod,
  type ProvisioningMethod,
  type VerificationStatus,
} from "./types";

export {
  CAPABILITY_KEYS,
  CAPABILITY_LABELS,
  CAPABILITY_STATE_INFO,
  CATALOGUE_CATEGORIES,
  CONNECTION_METHOD_INFO,
  VERIFICATION_STATUS_INFO,
  type Availability,
  type CapabilityKey,
  type CapabilityState,
  type CatalogueCategory,
  type CatalogueEntry,
  type ConnectionMethod,
  type ProvisioningMethod,
  type VerificationStatus,
};

export const SAAS_CATALOGUE: CatalogueEntry[] = [
  ...CATALOGUE_PART_A,
  ...CATALOGUE_PART_B,
  ...CATALOGUE_PART_C,
];

const BY_ID = new Map<string, CatalogueEntry>(
  SAAS_CATALOGUE.map((entry) => [entry.id, entry])
);

export function getCatalogueEntry(id: string | null | undefined): CatalogueEntry | null {
  if (!id) return null;
  return BY_ID.get(id) ?? null;
}

export interface CatalogueSearchResult {
  entry: CatalogueEntry;
  matchedAlias: string | null;
  score: number;
}

/**
 * Autocomplete / search across product names, vendor names, aliases, and categories.
 * Supports queries like:
 * - "goo" -> Google Workspace, Google Drive, Google Cloud, Google Antigravity, Google AI Studio, Gemini
 * - "G Suite" -> Google Workspace
 * - "Jira Software" -> Jira
 * - "Stripe Dashboard" -> Stripe
 */
export function searchCatalogue(
  query: string,
  options?: { category?: CatalogueCategory | "ALL"; limit?: number }
): CatalogueSearchResult[] {
  const q = query.trim().toLowerCase();
  const categoryFilter = options?.category && options.category !== "ALL" ? options.category : null;

  const results: CatalogueSearchResult[] = [];

  for (const entry of SAAS_CATALOGUE) {
    if (categoryFilter && entry.category !== categoryFilter) continue;

    if (!q) {
      results.push({ entry, matchedAlias: null, score: 1 });
      continue;
    }

    const nameLower = entry.productName.toLowerCase();
    const vendorLower = entry.vendorName.toLowerCase();
    const idLower = entry.id.toLowerCase();

    let score = 0;
    let matchedAlias: string | null = null;

    if (nameLower === q || idLower === q) {
      score = 100;
    } else if (nameLower.startsWith(q)) {
      score = 90;
    } else if (vendorLower.startsWith(q)) {
      score = 82;
    } else if (nameLower.includes(q)) {
      score = 75;
    } else if (vendorLower.includes(q)) {
      score = 70;
    }

    for (const alias of entry.aliases) {
      const aliasLower = alias.toLowerCase();
      if (aliasLower === q) {
        if (score < 95) {
          score = 95;
          matchedAlias = alias;
        }
      } else if (aliasLower.startsWith(q)) {
        if (score < 85) {
          score = 85;
          matchedAlias = alias;
        }
      } else if (aliasLower.includes(q)) {
        if (score < 68) {
          score = 68;
          matchedAlias = alias;
        }
      }
    }

    if (score === 0 && entry.category.toLowerCase().includes(q)) {
      score = 40;
    }

    if (score > 0) {
      results.push({ entry, matchedAlias, score });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.productName.localeCompare(b.entry.productName);
  });

  if (options?.limit && options.limit > 0) {
    return results.slice(0, options.limit);
  }
  return results;
}

export interface IntegrationGuide {
  title: string;
  recommendedConnection: ConnectionMethod;
  methodLabel: string;
  methodExplanation: string;
  beforeYouConnect: string[];
  steps: string[];
  requiredFields: Array<"apiUrl" | "apiToken" | "oauth" | "scimToken">;
  officialDocsUrl: string | null;
  fallbackNote: string;
}

/**
 * Generates a realistic step-by-step integration guide for any catalogue entry and connection method.
 */
export function buildIntegrationGuide(
  entryOrName: CatalogueEntry | string,
  methodArg?: ConnectionMethod,
  recommendedConnectionArg?: ConnectionMethod
): IntegrationGuide {
  const isEntry = typeof entryOrName !== "string";
  const productName = isEntry ? entryOrName.productName : entryOrName;
  const method: ConnectionMethod =
    methodArg ?? (isEntry ? entryOrName.recommendedConnection : "MANUAL");
  const rec: ConnectionMethod =
    recommendedConnectionArg ??
    (isEntry ? entryOrName.recommendedConnection : method);
  const info = CONNECTION_METHOD_INFO[method];
  const officialDocsUrl = isEntry
    ? entryOrName.officialApiDocumentation ??
      entryOrName.officialAdminDocumentation ??
      entryOrName.officialHomepage
    : null;
  const beforeYouConnect = [
    `Confirm administrator access in ${productName}.`,
    ...(isEntry && entryOrName.planRestrictions
      ? [`Plan note: ${entryOrName.planRestrictions}`]
      : ["Verify your subscription tier supports the chosen connection method."]),
  ];
  const fallbackNote =
    "Manual Provisioning is always available as a fallback if your subscription plan or security policy does not use automated connectors.";

  switch (method) {
    case "OAUTH2":
      return {
        title: `Connect ${productName}`,
        recommendedConnection: rec,
        methodLabel: info.label,
        methodExplanation: info.help,
        beforeYouConnect,
        steps: [
          `Open ${productName} administration.`,
          "Authorise Access Hub via OAuth 2.0.",
          "Grant required least-privilege user management scopes.",
          "Return to Access Hub.",
          "Test Connection.",
        ],
        requiredFields: ["oauth"],
        officialDocsUrl,
        fallbackNote,
      };
    case "SCIM":
      return {
        title: `Connect ${productName} (SCIM 2.0)`,
        recommendedConnection: rec,
        methodLabel: info.label,
        methodExplanation: info.help,
        beforeYouConnect,
        steps: [
          `Open ${productName} Admin Settings > Provisioning / SCIM.`,
          "Copy the SCIM 2.0 Base URL and generate a SCIM Bearer Token.",
          "Paste the SCIM Base URL and secret token below (stored server-side).",
          "Map standard Access Hub levels to vendor groups or roles.",
          "Test Connection.",
        ],
        requiredFields: ["apiUrl", "scimToken"],
        officialDocsUrl,
        fallbackNote,
      };
    case "API_TOKEN":
      return {
        title: `Connect ${productName} (API Token)`,
        recommendedConnection: rec,
        methodLabel: info.label,
        methodExplanation: info.help,
        beforeYouConnect,
        steps: [
          `Open ${productName} administrator or developer console.`,
          "Create a dedicated least-privilege API Token for Access Hub.",
          "Enter the API Endpoint URL and secret API Token below.",
          "Save credentials to the server vault.",
          "Test Connection.",
        ],
        requiredFields: ["apiUrl", "apiToken"],
        officialDocsUrl,
        fallbackNote,
      };
    case "SERVICE_ACCOUNT":
      return {
        title: `Connect ${productName} (Service Account)`,
        recommendedConnection: rec,
        methodLabel: info.label,
        methodExplanation: info.help,
        beforeYouConnect,
        steps: [
          `Create a dedicated non-human Service Account in ${productName}.`,
          "Grant only directory read and user-lifecycle roles.",
          "Provide the Service Account endpoint and credential below.",
          "Test Connection.",
        ],
        requiredFields: ["apiUrl", "apiToken"],
        officialDocsUrl,
        fallbackNote,
      };
    case "SAML_SSO":
      return {
        title: `Connect ${productName} (SSO / SAML)`,
        recommendedConnection: rec,
        methodLabel: info.label,
        methodExplanation: info.help,
        beforeYouConnect,
        steps: [
          `Open ${productName} Single Sign-On settings.`,
          "Configure your corporate Identity Provider metadata.",
          "Enable Just-in-Time (JIT) account creation if supported, or pair with Manual Tasks for role assignment.",
          "Verify SSO sign-in.",
        ],
        requiredFields: [],
        officialDocsUrl,
        fallbackNote,
      };
    case "WEBHOOK":
      return {
        title: `Connect ${productName} (Webhook)`,
        recommendedConnection: rec,
        methodLabel: info.label,
        methodExplanation: info.help,
        beforeYouConnect,
        steps: [
          `Open ${productName} webhook or outbound integration settings.`,
          "Register the Access Hub webhook receiver URL and signing secret.",
          "Send a test ping from the provider.",
        ],
        requiredFields: ["apiUrl", "apiToken"],
        officialDocsUrl,
        fallbackNote,
      };
    case "MANUAL":
    default:
      return {
        title: `Manual Provisioning for ${productName}`,
        recommendedConnection: rec,
        methodLabel: info.label,
        methodExplanation: info.help,
        beforeYouConnect,
        steps: [
          "Assign a Primary Tool Admin and Backup Admin in Access Hub.",
          "Document clear step-by-step setup and removal instructions.",
          "When an employee joins, changes role, or leaves, Access Hub automatically creates a tracked task for the Tool Admin.",
        ],
        requiredFields: [],
        officialDocsUrl,
        fallbackNote,
      };
  }
}
