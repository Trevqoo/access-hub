import { NextResponse } from "next/server";
import { LoginSchema } from "@/lib/validation/schemas";
import {
  buildSessionCookieHeaderOptions,
  loginWithPassword,
} from "@/lib/server/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          message: parsed.error.issues[0]?.message ?? "Invalid email or password.",
        },
        { status: 400 }
      );
    }

    const res = await loginWithPassword(parsed.data);
    if (!res.ok || !res.sessionToken || !res.expiresAt) {
      return NextResponse.json({ ok: false, message: res.message }, { status: 401 });
    }

    const response = NextResponse.json({
      ok: true,
      message: res.message,
      user: res.user,
    });
    response.cookies.set({
      ...buildSessionCookieHeaderOptions(res.expiresAt),
      value: res.sessionToken,
    });
    return response;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { ok: false, message: "Authentication service unavailable." },
      { status: 500 }
    );
  }
}
