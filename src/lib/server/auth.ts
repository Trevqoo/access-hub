import "server-only";
import { cookies } from "next/headers";
import type { AppUser, Database, InvitationSummary, SystemRole, WorkspaceSummary } from "@/lib/domain/types";
import { createEmptyAccessHubDatabase } from "@/lib/db/seed";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  slugifyWorkspaceName,
  verifyPassword,
} from "@/lib/server/crypto";
import { queryRows, withTransaction } from "@/lib/server/pg";

export const SESSION_COOKIE_NAME = "access_hub_session";
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthenticatedContext {
  user: AppUser;
  workspace: WorkspaceSummary;
  sessionId: string;
}

interface SessionUserRow {
  session_id: string;
  user_id: string;
  workspace_id: string;
  email: string;
  name: string;
  title: string;
  avatar_url: string | null;
  role: SystemRole;
  status: "ACTIVE" | "DISABLED";
  is_primary_global_admin: boolean;
  last_login_at: string | null;
  added_by_id: string | null;
  created_at: string;
  employee_id: string | null;
  ws_name: string;
  ws_slug: string;
  ws_domain: string;
  ws_logo_url: string | null;
  ws_brand_color: string;
  ws_created_at: string;
}

function mapUserRow(row: {
  id?: string;
  user_id?: string;
  name: string;
  email: string;
  title: string;
  avatar_url: string | null;
  role: SystemRole;
  status: "ACTIVE" | "DISABLED";
  is_primary_global_admin: boolean;
  last_login_at: string | Date | null;
  added_by_id: string | null;
  created_at: string | Date;
  employee_id: string | null;
}): AppUser {
  return {
    id: row.id ?? row.user_id ?? "",
    name: row.name,
    email: row.email,
    title: row.title,
    avatarUrl: row.avatar_url,
    role: row.role,
    status: row.status,
    isPrimaryGlobalAdmin: Boolean(row.is_primary_global_admin),
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
    addedById: row.added_by_id,
    addedAt: new Date(row.created_at).toISOString(),
    employeeId: row.employee_id,
  };
}

export async function getAuthenticatedContextFromToken(
  rawToken: string | undefined | null
): Promise<AuthenticatedContext | null> {
  if (!rawToken || rawToken.trim().length < 16) return null;
  const tokenHash = hashOpaqueToken(rawToken);
  const rows = await queryRows<SessionUserRow>(
    `SELECT
       s.id AS session_id,
       u.id AS user_id,
       u.workspace_id,
       u.email,
       u.name,
       u.title,
       u.avatar_url,
       u.role,
       u.status,
       u.is_primary_global_admin,
       u.last_login_at,
       u.added_by_id,
       u.created_at,
       u.employee_id,
       w.name AS ws_name,
       w.slug AS ws_slug,
       w.work_email_domain AS ws_domain,
       w.logo_url AS ws_logo_url,
       w.brand_color AS ws_brand_color,
       w.created_at AS ws_created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN workspaces w ON w.id = s.workspace_id
     WHERE s.token_hash = $1
       AND s.expires_at > NOW()
       AND u.status = 'ACTIVE'
     LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    sessionId: row.session_id,
    user: mapUserRow(row),
    workspace: {
      id: row.workspace_id,
      name: row.ws_name,
      slug: row.ws_slug,
      workEmailDomain: row.ws_domain,
      logoUrl: row.ws_logo_url,
      brandColor: row.ws_brand_color,
      createdAt: new Date(row.ws_created_at).toISOString(),
    },
  };
}

export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getAuthenticatedContextFromToken(token);
}

export function buildSessionCookieHeaderOptions(expiresAt: Date) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

export async function signupWorkspaceAndAdmin(input: {
  companyName: string;
  workEmailDomain?: string;
  name: string;
  title?: string;
  email: string;
  password: string;
}): Promise<{
  ok: boolean;
  message: string;
  sessionToken?: string;
  expiresAt?: Date;
  user?: AppUser;
  workspace?: WorkspaceSummary;
}> {
  const email = input.email.trim().toLowerCase();
  const existing = await queryRows<{ id: string }>(
    `SELECT id FROM users WHERE email = $1 LIMIT 1`,
    [email]
  );
  if (existing.length > 0) {
    return {
      ok: false,
      message: "An account with this work email already exists. Please sign in instead.",
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
  const workspaceId = `ws_${generateOpaqueToken(12)}`;
  const userId = `usr_${generateOpaqueToken(12)}`;
  const sessionId = `ses_${generateOpaqueToken(12)}`;
  const rawSessionToken = generateOpaqueToken(32);
  const sessionTokenHash = hashOpaqueToken(rawSessionToken);
  const passwordHash = hashPassword(input.password);
  const slug = slugifyWorkspaceName(input.companyName);
  const domainFromEmail = email.includes("@") ? email.split("@")[1] : "";
  const workEmailDomain = input.workEmailDomain?.trim() || domainFromEmail;

  const adminUser: AppUser = {
    id: userId,
    name: input.name.trim(),
    email,
    title: input.title?.trim() || "Global Administrator",
    avatarUrl: null,
    role: "GLOBAL_ADMIN",
    status: "ACTIVE",
    isPrimaryGlobalAdmin: true,
    lastLoginAt: nowIso,
    addedById: null,
    addedAt: nowIso,
    employeeId: null,
  };

  const initialDb: Database = createEmptyAccessHubDatabase({
    companyName: input.companyName.trim(),
    workEmailDomain,
    adminUser,
  });

  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO workspaces (id, name, slug, work_email_domain, logo_url, brand_color, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NULL, '#0e7490', $5, $5)`,
      [workspaceId, input.companyName.trim(), slug, workEmailDomain, nowIso]
    );

    await tx.query(
      `INSERT INTO users (id, workspace_id, email, password_hash, name, title, avatar_url, role, status, is_primary_global_admin, employee_id, added_by_id, last_login_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, 'GLOBAL_ADMIN', 'ACTIVE', TRUE, NULL, NULL, $7, $7)`,
      [userId, workspaceId, email, passwordHash, adminUser.name, adminUser.title, nowIso]
    );

    await tx.query(
      `INSERT INTO workspace_data (workspace_id, schema_version, data, revision, updated_at)
       VALUES ($1, $2, $3::jsonb, 1, $4)`,
      [workspaceId, initialDb.schemaVersion, JSON.stringify(initialDb), nowIso]
    );

    await tx.query(
      `INSERT INTO sessions (id, user_id, workspace_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [sessionId, userId, workspaceId, sessionTokenHash, expiresAt.toISOString(), nowIso]
    );
  });

  return {
    ok: true,
    message: `Workspace "${input.companyName.trim()}" created.`,
    sessionToken: rawSessionToken,
    expiresAt,
    user: adminUser,
    workspace: {
      id: workspaceId,
      name: input.companyName.trim(),
      slug,
      workEmailDomain,
      logoUrl: null,
      brandColor: "#0e7490",
      createdAt: nowIso,
    },
  };
}

export async function loginWithPassword(input: {
  email: string;
  password: string;
}): Promise<{
  ok: boolean;
  message: string;
  sessionToken?: string;
  expiresAt?: Date;
  user?: AppUser;
}> {
  const email = input.email.trim().toLowerCase();
  const rows = await queryRows<{
    id: string;
    workspace_id: string;
    email: string;
    password_hash: string;
    name: string;
    title: string;
    avatar_url: string | null;
    role: SystemRole;
    status: "ACTIVE" | "DISABLED";
    is_primary_global_admin: boolean;
    last_login_at: string | null;
    added_by_id: string | null;
    created_at: string;
    employee_id: string | null;
  }>(`SELECT * FROM users WHERE email = $1 LIMIT 1`, [email]);

  if (rows.length === 0) {
    return { ok: false, message: "Invalid email or password." };
  }

  const row = rows[0];
  if (!verifyPassword(input.password, row.password_hash)) {
    return { ok: false, message: "Invalid email or password." };
  }

  if (row.status !== "ACTIVE") {
    return {
      ok: false,
      message: "This administrator account has been disabled. Contact your workspace Global Admin.",
    };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const sessionId = `ses_${generateOpaqueToken(12)}`;

  await withTransaction(async (tx) => {
    await tx.query(`UPDATE users SET last_login_at = $1 WHERE id = $2`, [
      now.toISOString(),
      row.id,
    ]);
    await tx.query(
      `INSERT INTO sessions (id, user_id, workspace_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [sessionId, row.id, row.workspace_id, tokenHash, expiresAt.toISOString(), now.toISOString()]
    );
  });

  return {
    ok: true,
    message: "Signed in successfully.",
    sessionToken: rawToken,
    expiresAt,
    user: mapUserRow({ ...row, last_login_at: now.toISOString() }),
  };
}

export async function logoutByToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashOpaqueToken(rawToken);
  await queryRows(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
}

export async function listWorkspaceUsers(workspaceId: string): Promise<AppUser[]> {
  const rows = await queryRows<{
    id: string;
    name: string;
    email: string;
    title: string;
    avatar_url: string | null;
    role: SystemRole;
    status: "ACTIVE" | "DISABLED";
    is_primary_global_admin: boolean;
    last_login_at: string | null;
    added_by_id: string | null;
    created_at: string;
    employee_id: string | null;
  }>(`SELECT * FROM users WHERE workspace_id = $1 ORDER BY created_at ASC`, [workspaceId]);

  return rows.map(mapUserRow);
}

export async function listWorkspaceInvitations(
  workspaceId: string
): Promise<InvitationSummary[]> {
  const rows = await queryRows<{
    id: string;
    email: string;
    name: string;
    title: string;
    role: SystemRole;
    expires_at: string;
    accepted_at: string | null;
    created_at: string;
  }>(
    `SELECT id, email, name, title, role, expires_at, accepted_at, created_at
     FROM invitations
     WHERE workspace_id = $1 AND accepted_at IS NULL
     ORDER BY created_at DESC`,
    [workspaceId]
  );

  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    title: r.title,
    role: r.role,
    expiresAt: new Date(r.expires_at).toISOString(),
    acceptedAt: r.accepted_at ? new Date(r.accepted_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function createWorkspaceInvitation(params: {
  workspaceId: string;
  invitedById: string;
  email: string;
  name: string;
  title: string;
  role: SystemRole;
}): Promise<{ ok: boolean; message: string; inviteToken?: string; invitation?: InvitationSummary }> {
  const email = params.email.trim().toLowerCase();
  const existing = await queryRows<{ id: string }>(
    `SELECT id FROM users WHERE email = $1 LIMIT 1`,
    [email]
  );
  if (existing.length > 0) {
    return {
      ok: false,
      message: "A user with this email already has an account.",
    };
  }

  const rawToken = generateOpaqueToken(24);
  const tokenHash = hashOpaqueToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const id = `inv_${generateOpaqueToken(10)}`;

  await queryRows(
    `INSERT INTO invitations (id, workspace_id, email, name, title, role, token_hash, invited_by_id, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      id,
      params.workspaceId,
      email,
      params.name.trim(),
      params.title.trim(),
      params.role,
      tokenHash,
      params.invitedById,
      expiresAt.toISOString(),
      now.toISOString(),
    ]
  );

  return {
    ok: true,
    message: `Invitation created for ${email}.`,
    inviteToken: rawToken,
    invitation: {
      id,
      email,
      name: params.name.trim(),
      title: params.title.trim(),
      role: params.role,
      expiresAt: expiresAt.toISOString(),
      acceptedAt: null,
      createdAt: now.toISOString(),
    },
  };
}

export async function getInvitationPreview(rawToken: string): Promise<{
  valid: boolean;
  message?: string;
  email?: string;
  name?: string;
  title?: string;
  role?: SystemRole;
  companyName?: string;
}> {
  if (!rawToken || rawToken.length < 10) {
    return { valid: false, message: "Invalid invitation link." };
  }
  const tokenHash = hashOpaqueToken(rawToken);
  const rows = await queryRows<{
    email: string;
    name: string;
    title: string;
    role: SystemRole;
    expires_at: string;
    accepted_at: string | null;
    company_name: string;
  }>(
    `SELECT i.email, i.name, i.title, i.role, i.expires_at, i.accepted_at, w.name AS company_name
     FROM invitations i
     JOIN workspaces w ON w.id = i.workspace_id
     WHERE i.token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0) {
    return { valid: false, message: "Invitation not found." };
  }
  const inv = rows[0];
  if (inv.accepted_at) {
    return { valid: false, message: "This invitation has already been accepted." };
  }
  if (new Date(inv.expires_at).getTime() <= Date.now()) {
    return { valid: false, message: "This invitation has expired." };
  }
  return {
    valid: true,
    email: inv.email,
    name: inv.name,
    title: inv.title,
    role: inv.role,
    companyName: inv.company_name,
  };
}

export async function acceptWorkspaceInvitation(input: {
  token: string;
  name: string;
  password: string;
}): Promise<{
  ok: boolean;
  message: string;
  sessionToken?: string;
  expiresAt?: Date;
}> {
  const tokenHash = hashOpaqueToken(input.token);
  const rows = await queryRows<{
    id: string;
    workspace_id: string;
    email: string;
    title: string;
    role: SystemRole;
    invited_by_id: string | null;
    expires_at: string;
    accepted_at: string | null;
  }>(`SELECT * FROM invitations WHERE token_hash = $1 LIMIT 1`, [tokenHash]);

  if (rows.length === 0) {
    return { ok: false, message: "Invitation not found." };
  }
  const inv = rows[0];
  if (inv.accepted_at) {
    return { ok: false, message: "This invitation has already been accepted." };
  }
  if (new Date(inv.expires_at).getTime() <= Date.now()) {
    return { ok: false, message: "This invitation has expired." };
  }

  const existing = await queryRows<{ id: string }>(
    `SELECT id FROM users WHERE email = $1 LIMIT 1`,
    [inv.email]
  );
  if (existing.length > 0) {
    return { ok: false, message: "An account with this email already exists." };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
  const userId = `usr_${generateOpaqueToken(12)}`;
  const sessionId = `ses_${generateOpaqueToken(12)}`;
  const rawSessionToken = generateOpaqueToken(32);
  const sessionTokenHash = hashOpaqueToken(rawSessionToken);
  const passwordHash = hashPassword(input.password);

  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO users (id, workspace_id, email, password_hash, name, title, avatar_url, role, status, is_primary_global_admin, employee_id, added_by_id, last_login_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, 'ACTIVE', FALSE, NULL, $8, $9, $9)`,
      [
        userId,
        inv.workspace_id,
        inv.email,
        passwordHash,
        input.name.trim(),
        inv.title,
        inv.role,
        inv.invited_by_id,
        nowIso,
      ]
    );
    await tx.query(`UPDATE invitations SET accepted_at = $1 WHERE id = $2`, [
      nowIso,
      inv.id,
    ]);
    await tx.query(
      `INSERT INTO sessions (id, user_id, workspace_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [sessionId, userId, inv.workspace_id, sessionTokenHash, expiresAt.toISOString(), nowIso]
    );
  });

  return {
    ok: true,
    message: "Welcome aboard! Your account has been activated.",
    sessionToken: rawSessionToken,
    expiresAt,
  };
}
