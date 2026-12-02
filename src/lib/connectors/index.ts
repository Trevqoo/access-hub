import {
  CAPABILITY_KEYS,
  getCatalogueEntry,
  type CapabilityKey,
  type CapabilityState,
} from "@/lib/catalogue";
import type { AccessGrant, AccessLevel, Employee, Tool } from "@/lib/domain/types";
import { hasLiveServerCredential } from "@/lib/security/mask";

export interface ConnectorResult<T = string> {
  ok: boolean;
  mode: "DEMO" | "LIVE";
  data?: T;
  errorCode?: "AUTH_EXPIRED" | "UNREACHABLE" | "PROVISIONING_FAILURE" | "UNSUPPORTED_CAPABILITY" | "NOT_CONFIGURED";
  errorMessage?: string;
  requiresManualTask?: boolean;
}

export interface LicenceUsageSummary {
  supported: boolean;
  purchased: number | null;
  assigned: number;
  available: number | null;
  inactive: number;
  message: string | null;
}

export interface RemoteUserRecord {
  email: string;
  name: string;
  vendorRole: string;
  active: boolean;
}

/**
 * Reusable SaaS connector contract (Section 40).
 */
export interface SaaSConnector {
  readonly tool: Tool;
  readonly mode: "DEMO" | "LIVE";
  testConnection(): ConnectorResult<{ latencyMs: number; checkedAt: string; summary: string }>;
  getCapabilities(): Record<CapabilityKey, CapabilityState>;
  listUsers(grants: AccessGrant[], employees: Employee[]): ConnectorResult<RemoteUserRecord[]>;
  createUser(employee: Employee, level: AccessLevel, vendorRole: string | null): ConnectorResult;
  inviteUser(employee: Employee, level: AccessLevel, vendorRole: string | null): ConnectorResult;
  updateRole(employee: Employee, level: AccessLevel, vendorRole: string | null): ConnectorResult;
  disableUser(employee: Employee): ConnectorResult;
  removeUser(employee: Employee): ConnectorResult;
  assignGroup(employee: Employee, groupName: string): ConnectorResult;
  readLicenceUsage(grants: AccessGrant[]): LicenceUsageSummary;
}

/**
 * Resolves the effective capability matrix for a configured Tool, merging its verified
 * SaaS catalogue entry with any explicit admin capability confirmations/overrides.
 */
export function getEffectiveCapabilities(tool: Tool): Record<CapabilityKey, CapabilityState> {
  const cat = getCatalogueEntry(tool.catalogueId);
  const base: Record<CapabilityKey, CapabilityState> = cat
    ? { ...cat.supportedCapabilities }
    : {
        createUser: "UNKNOWN",
        inviteUser: "UNKNOWN",
        readUsers: "UNKNOWN",
        disableUser: "UNKNOWN",
        removeUser: "UNKNOWN",
        changeRole: "UNKNOWN",
        assignGroup: "UNKNOWN",
        readLicenceUsage: "UNKNOWN",
        sso: "UNKNOWN",
        scim: "UNKNOWN",
        webhooks: "UNKNOWN",
      };

  for (const key of CAPABILITY_KEYS) {
    const override = tool.capabilityOverrides[key];
    if (override) {
      base[key] = override;
    }
  }
  return base;
}

/**
 * Determines whether a tool can automatically provision a new user via connector.
 * Even when an API connector exists, admins can choose "Use Manual Provisioning Instead"
 * (`tool.provisioning === "MANUAL"`).
 */
export function canAutoProvisionTool(tool: Tool): boolean {
  if (tool.accessMode === "MANUAL" || tool.accessMode === "NOT_CONNECTED") return false;
  if (tool.provisioning === "MANUAL") return false;
  if (tool.integration.method === "MANUAL" || tool.integration.status === "NOT_CONFIGURED" || tool.integration.status === "MANUAL_ONLY") {
    return false;
  }
  const caps = getEffectiveCapabilities(tool);
  return caps.createUser === "SUPPORTED" || caps.inviteUser === "SUPPORTED";
}

export function canAutoDeprovisionTool(tool: Tool): boolean {
  if (tool.accessMode === "MANUAL" || tool.accessMode === "NOT_CONNECTED") return false;
  if (tool.provisioning === "MANUAL") return false;
  if (tool.integration.method === "MANUAL" || tool.integration.status === "NOT_CONFIGURED" || tool.integration.status === "MANUAL_ONLY") {
    return false;
  }
  const caps = getEffectiveCapabilities(tool);
  return caps.disableUser === "SUPPORTED" || caps.removeUser === "SUPPORTED";
}

export function canAutoUpdateRoleTool(tool: Tool): boolean {
  if (tool.accessMode === "MANUAL" || tool.accessMode === "NOT_CONNECTED") return false;
  if (tool.provisioning === "MANUAL") return false;
  if (tool.integration.method === "MANUAL" || tool.integration.status === "NOT_CONFIGURED" || tool.integration.status === "MANUAL_ONLY") {
    return false;
  }
  const caps = getEffectiveCapabilities(tool);
  return caps.changeRole === "SUPPORTED";
}

class ConfigurableSaaSConnector implements SaaSConnector {
  public readonly tool: Tool;
  public readonly mode: "DEMO" | "LIVE";

  constructor(tool: Tool) {
    this.tool = tool;
    this.mode =
      tool.integration.mode === "LIVE" && hasLiveServerCredential(tool.id) ? "LIVE" : "DEMO";
  }

  getCapabilities(): Record<CapabilityKey, CapabilityState> {
    return getEffectiveCapabilities(this.tool);
  }

  private checkHealth(): ConnectorResult<never> | null {
    const { integration } = this.tool;
    if (integration.method === "MANUAL" || integration.status === "MANUAL_ONLY") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "UNSUPPORTED_CAPABILITY",
        errorMessage: `${this.tool.name} is configured for Manual Provisioning only.`,
        requiresManualTask: true,
      };
    }
    if (integration.status === "NOT_CONFIGURED" || this.tool.accessMode === "NOT_CONNECTED") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "NOT_CONFIGURED",
        errorMessage: `${this.tool.name} integration has not been configured yet.`,
        requiresManualTask: true,
      };
    }
    if (integration.scenario === "AUTH_EXPIRED" || integration.status === "AUTH_EXPIRED") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "AUTH_EXPIRED",
        errorMessage: `${this.tool.name} OAuth / API authentication token has expired. Reconnect in Tool Integration settings.`,
      };
    }
    if (integration.scenario === "UNREACHABLE" || integration.status === "CONNECTION_ERROR") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "UNREACHABLE",
        errorMessage: `Could not reach ${this.tool.name} provider endpoint. Verify network or API status.`,
      };
    }
    if (integration.scenario === "PROVISIONING_FAILURE") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "PROVISIONING_FAILURE",
        errorMessage: `${this.tool.name} API returned HTTP 422: Role mapping or seat quota rejected by provider.`,
      };
    }
    return null;
  }

  testConnection(): ConnectorResult<{ latencyMs: number; checkedAt: string; summary: string }> {
    const checkedAt = new Date().toISOString();
    const healthProblem = this.checkHealth();
    if (healthProblem) {
      return healthProblem;
    }
    return {
      ok: true,
      mode: this.mode,
      data: {
        latencyMs: 68,
        checkedAt,
        summary: `Connected to ${this.tool.name} via ${this.tool.integration.method} (${this.mode} mode).`,
      },
    };
  }

  listUsers(grants: AccessGrant[], employees: Employee[]): ConnectorResult<RemoteUserRecord[]> {
    const caps = this.getCapabilities();
    if (caps.readUsers !== "SUPPORTED") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "UNSUPPORTED_CAPABILITY",
        errorMessage: `${this.tool.name} does not expose a supported user-listing endpoint.`,
      };
    }
    const healthProblem = this.checkHealth();
    if (healthProblem) return healthProblem;

    const empMap = new Map(employees.map((e) => [e.id, e]));
    const records: RemoteUserRecord[] = grants
      .filter((g) => g.toolId === this.tool.id && g.status === "ACTIVE")
      .map((g) => {
        const emp = empMap.get(g.employeeId);
        return {
          email: emp?.email ?? "unknown@company.invalid",
          name: emp ? `${emp.firstName} ${emp.lastName}` : "Unknown",
          vendorRole: g.vendorRole ?? g.level,
          active: true,
        };
      });
    return { ok: true, mode: this.mode, data: records };
  }

  createUser(employee: Employee, level: AccessLevel, vendorRole: string | null): ConnectorResult {
    const caps = this.getCapabilities();
    if (caps.createUser !== "SUPPORTED" && caps.inviteUser !== "SUPPORTED") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "UNSUPPORTED_CAPABILITY",
        errorMessage: `${this.tool.name} does not support automated account creation. Use a manual provisioning task.`,
        requiresManualTask: true,
      };
    }
    const healthProblem = this.checkHealth();
    if (healthProblem) return healthProblem;

    const roleLabel = vendorRole ?? this.tool.vendorRoleMap[level] ?? level;
    return {
      ok: true,
      mode: this.mode,
      data: `Provisioned ${employee.email} in ${this.tool.name} with role "${roleLabel}".`,
    };
  }

  inviteUser(employee: Employee, level: AccessLevel, vendorRole: string | null): ConnectorResult {
    return this.createUser(employee, level, vendorRole);
  }

  updateRole(employee: Employee, level: AccessLevel, vendorRole: string | null): ConnectorResult {
    const caps = this.getCapabilities();
    if (caps.changeRole !== "SUPPORTED") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "UNSUPPORTED_CAPABILITY",
        errorMessage: `${this.tool.name} does not support automated role changes.`,
        requiresManualTask: true,
      };
    }
    const healthProblem = this.checkHealth();
    if (healthProblem) return healthProblem;

    const roleLabel = vendorRole ?? this.tool.vendorRoleMap[level] ?? level;
    return {
      ok: true,
      mode: this.mode,
      data: `Updated ${employee.email} in ${this.tool.name} to "${roleLabel}".`,
    };
  }

  disableUser(employee: Employee): ConnectorResult {
    const caps = this.getCapabilities();
    if (caps.disableUser !== "SUPPORTED" && caps.removeUser !== "SUPPORTED") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "UNSUPPORTED_CAPABILITY",
        errorMessage: `${this.tool.name} requires manual account removal.`,
        requiresManualTask: true,
      };
    }
    const healthProblem = this.checkHealth();
    if (healthProblem) return healthProblem;

    const verb = caps.disableUser === "SUPPORTED" ? "Disabled" : "Removed";
    return {
      ok: true,
      mode: this.mode,
      data: `${verb} ${employee.email} in ${this.tool.name}.`,
    };
  }

  removeUser(employee: Employee): ConnectorResult {
    return this.disableUser(employee);
  }

  assignGroup(employee: Employee, groupName: string): ConnectorResult {
    const caps = this.getCapabilities();
    if (caps.assignGroup !== "SUPPORTED") {
      return {
        ok: false,
        mode: this.mode,
        errorCode: "UNSUPPORTED_CAPABILITY",
        errorMessage: `${this.tool.name} does not support automated group assignment.`,
        requiresManualTask: true,
      };
    }
    const healthProblem = this.checkHealth();
    if (healthProblem) return healthProblem;

    return {
      ok: true,
      mode: this.mode,
      data: `Assigned ${employee.email} to group "${groupName}" in ${this.tool.name}.`,
    };
  }

  readLicenceUsage(grants: AccessGrant[]): LicenceUsageSummary {
    const caps = this.getCapabilities();
    const activeGrants = grants.filter((g) => g.toolId === this.tool.id && g.status === "ACTIVE");
    const assigned = activeGrants.length;

    const thirtyDaysAgo = new Date("2026-09-07T00:00:00Z").getTime();
    const inactive = activeGrants.filter((g) => {
      if (!g.lastUsedAt) return false;
      return new Date(g.lastUsedAt).getTime() < thirtyDaysAgo;
    }).length;

    if (
      caps.readLicenceUsage !== "SUPPORTED" ||
      this.tool.purchasedSeats === null ||
      this.tool.integration.status === "NOT_CONFIGURED" ||
      this.tool.integration.status === "MANUAL_ONLY"
    ) {
      return {
        supported: false,
        purchased: this.tool.purchasedSeats,
        assigned,
        available:
          this.tool.purchasedSeats !== null ? Math.max(0, this.tool.purchasedSeats - assigned) : null,
        inactive,
        message: "Licence information unavailable from this integration.",
      };
    }

    return {
      supported: true,
      purchased: this.tool.purchasedSeats,
      assigned,
      available: Math.max(0, this.tool.purchasedSeats - assigned),
      inactive,
      message: null,
    };
  }
}

export function getConnector(tool: Tool): SaaSConnector {
  return new ConfigurableSaaSConnector(tool);
}
