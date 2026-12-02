import { NextResponse } from "next/server";
import { SignupSchema } from "@/lib/validation/schemas";
import {
  buildSessionCookieHeaderOptions,
  signupWorkspaceAndAdmin,
} from "@/lib/server/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          message: parsed.error.issues[0]?.message ?? "Invalid registration details.",
        },
        { status: 400 }
      );
    }

    const res = await signupWorkspaceAndAdmin(parsed.data);
    if (!res.ok || !res.sessionToken || !res.expiresAt) {
      return NextResponse.json({ ok: false, message: res.message }, { status: 409 });
    }

    const response = NextResponse.json(
      {
        ok: true,
        message: res.message,
        user: res.user,
        workspace: res.workspace,
      },
      { status: 201 }
    );
    response.cookies.set({
      ...buildSessionCookieHeaderOptions(res.expiresAt),
      value: res.sessionToken,
    });
    return response;
  } catch (err) {
    console.error("Signup error:", err);
    return NextResponse.json(
      { ok: false, message: "Could not create workspace. Please verify database configuration." },
      { status: 500 }
    );
  }
}
