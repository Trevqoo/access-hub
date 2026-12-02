import { NextResponse } from "next/server";
import {
  acceptWorkspaceInvitation,
  buildSessionCookieHeaderOptions,
  getInvitationPreview,
} from "@/lib/server/auth";
import { AcceptInvitationSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token") || "";
  const preview = await getInvitationPreview(token);
  if (!preview.valid) {
    return NextResponse.json({ ok: false, ...preview }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ...preview });
}

export async function POST(req: Request) {
  const body = await req.json();
  const parsed = AcceptInvitationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid details." },
      { status: 400 }
    );
  }
  const out = await acceptWorkspaceInvitation(parsed.data);
  if (!out.ok || !out.sessionToken || !out.expiresAt) {
    return NextResponse.json({ ok: false, message: out.message }, { status: 400 });
  }
  const response = NextResponse.json({ ok: true, message: out.message });
  response.cookies.set({
    ...buildSessionCookieHeaderOptions(out.expiresAt),
    value: out.sessionToken,
  });
  return response;
}
