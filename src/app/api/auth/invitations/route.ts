import { NextResponse } from "next/server";
import { canManageSystemAdmins } from "@/lib/rbac/permissions";
import {
  createWorkspaceInvitation,
  getAuthenticatedContext,
  listWorkspaceInvitations,
} from "@/lib/server/auth";
import { queryRows } from "@/lib/server/pg";
import { CreateInvitationSchema } from "@/lib/validation/schemas";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }
  const invitations = await listWorkspaceInvitations(ctx.workspace.id);
  return NextResponse.json({ ok: true, invitations });
}

export async function POST(req: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }
  if (!canManageSystemAdmins(ctx.user)) {
    return NextResponse.json(
      { ok: false, message: "Only Global Admins can invite colleagues." },
      { status: 403 }
    );
  }
  const body = await req.json();
  const parsed = CreateInvitationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid invitation details." },
      { status: 400 }
    );
  }
  const out = await createWorkspaceInvitation({
    workspaceId: ctx.workspace.id,
    invitedById: ctx.user.id,
    ...parsed.data,
  });
  if (!out.ok || !out.inviteToken) {
    return NextResponse.json({ ok: false, message: out.message }, { status: 409 });
  }
  const origin = new URL(req.url).origin;
  const inviteUrl = `${origin}/accept-invite/${out.inviteToken}`;
  return NextResponse.json(
    {
      ok: true,
      message: out.message,
      inviteUrl,
      invitation: out.invitation,
    },
    { status: 201 }
  );
}

export async function DELETE(req: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }
  if (!canManageSystemAdmins(ctx.user)) {
    return NextResponse.json(
      { ok: false, message: "Only Global Admins can revoke invitations." },
      { status: 403 }
    );
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ ok: false, message: "Invitation ID required." }, { status: 400 });
  }
  await queryRows(
    `DELETE FROM invitations WHERE id = $1 AND workspace_id = $2`,
    [id, ctx.workspace.id]
  );
  return NextResponse.json({ ok: true, message: "Invitation revoked." });
}
