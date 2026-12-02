import "server-only";
import { decryptSecret, encryptSecret, generateOpaqueToken } from "@/lib/server/crypto";
import { queryRows, type QueryExecutor } from "@/lib/server/pg";
import { maskSecretValue, scrubAuditDetails, hasLiveServerCredential } from "./mask";

export { maskSecretValue, scrubAuditDetails, hasLiveServerCredential };

/**
 * Encrypted Server-Side Secret Vault backed by PostgreSQL (`workspace_secrets`).
 * Raw API tokens, OAuth client secrets, and SCIM bearer tokens are encrypted with
 * AES-256-GCM before storage and are NEVER returned to the browser or stored in JSONB.
 */

export async function storeWorkspaceSecret(
  workspaceId: string,
  toolId: string,
  rawSecret: string,
  executor?: QueryExecutor
): Promise<{ credentialHint: string; storedAt: string }> {
  const hint = maskSecretValue(rawSecret);
  const encrypted = encryptSecret(rawSecret.trim());
  const storedAt = new Date().toISOString();
  const id = `sec_${generateOpaqueToken(12)}`;

  const sql = `
    INSERT INTO workspace_secrets (id, workspace_id, tool_id, encrypted_value, credential_hint, rotated_at)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (workspace_id, tool_id)
    DO UPDATE SET encrypted_value = EXCLUDED.encrypted_value,
                  credential_hint = EXCLUDED.credential_hint,
                  rotated_at = EXCLUDED.rotated_at
  `;
  const params = [id, workspaceId, toolId, encrypted, hint, storedAt];

  if (executor) {
    await executor.query(sql, params);
  } else {
    await queryRows(sql, params);
  }

  return { credentialHint: hint, storedAt };
}

export async function rotateWorkspaceSecret(
  workspaceId: string,
  toolId: string,
  newSecret?: string,
  executor?: QueryExecutor
): Promise<{ credentialHint: string; rotatedAt: string }> {
  const effective =
    newSecret && newSecret.trim().length >= 4
      ? newSecret.trim()
      : `rot_${generateOpaqueToken(18)}`;
  const res = await storeWorkspaceSecret(workspaceId, toolId, effective, executor);
  return { credentialHint: res.credentialHint, rotatedAt: res.storedAt };
}

export async function removeWorkspaceSecret(
  workspaceId: string,
  toolId: string,
  executor?: QueryExecutor
): Promise<void> {
  const sql = `DELETE FROM workspace_secrets WHERE workspace_id = $1 AND tool_id = $2`;
  if (executor) {
    await executor.query(sql, [workspaceId, toolId]);
  } else {
    await queryRows(sql, [workspaceId, toolId]);
  }
}

export async function getDecryptedWorkspaceSecret(
  workspaceId: string,
  toolId: string
): Promise<string | null> {
  const rows = await queryRows<{ encrypted_value: string }>(
    `SELECT encrypted_value FROM workspace_secrets WHERE workspace_id = $1 AND tool_id = $2`,
    [workspaceId, toolId]
  );
  if (rows.length === 0) return null;
  return decryptSecret(rows[0].encrypted_value);
}
