import { NextResponse } from "next/server";
import { getAuthenticatedContext, SESSION_COOKIE_NAME } from "@/lib/server/auth";
import { dispatchAccessHubAction } from "@/lib/server/access-hub-service";

export async function POST(req: Request) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx) {
      const res = NextResponse.json({ ok: false, message: "Session expired. Please sign in again." }, { status: 401 });
      res.cookies.set({ name: SESSION_COOKIE_NAME, value: "", path: "/", maxAge: 0 });
      return res;
    }

    const body = (await req.json()) as { action?: string; args?: unknown[] };
    if (!body?.action || typeof body.action !== "string") {
      return NextResponse.json({ ok: false, message: "Missing action name." }, { status: 400 });
    }

    const { result, bundle } = await dispatchAccessHubAction(
      ctx,
      body.action,
      Array.isArray(body.args) ? body.args : []
    );

    return NextResponse.json({
      ok: result.ok,
      message: result.message,
      data: result.data,
      bundle,
    });
  } catch (err) {
    console.error("Action execution error:", err);
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Action failed." },
      { status: 500 }
    );
  }
}
