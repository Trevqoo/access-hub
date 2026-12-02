import { NextResponse } from "next/server";
import { getAuthenticatedContext, SESSION_COOKIE_NAME } from "@/lib/server/auth";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx) {
      const res = NextResponse.json({ ok: false, authenticated: false }, { status: 401 });
      res.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: "",
        path: "/",
        maxAge: 0,
      });
      return res;
    }
    return NextResponse.json({
      ok: true,
      authenticated: true,
      user: ctx.user,
      workspace: ctx.workspace,
    });
  } catch (err) {
    console.error("Auth check error:", err);
    return NextResponse.json({ ok: false, authenticated: false }, { status: 500 });
  }
}
