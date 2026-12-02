import { NextResponse } from "next/server";
import { getAuthenticatedContext, SESSION_COOKIE_NAME } from "@/lib/server/auth";
import { loadWorkspaceBundle } from "@/lib/server/access-hub-service";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx) {
      const res = NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
      res.cookies.set({ name: SESSION_COOKIE_NAME, value: "", path: "/", maxAge: 0 });
      return res;
    }
    const bundle = await loadWorkspaceBundle(ctx);
    return NextResponse.json({ ok: true, bundle });
  } catch (err) {
    console.error("Load workspace error:", err);
    return NextResponse.json(
      { ok: false, message: "Failed to load workspace data." },
      { status: 500 }
    );
  }
}
