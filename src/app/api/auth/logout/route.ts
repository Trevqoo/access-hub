import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { logoutByToken, SESSION_COOKIE_NAME } from "@/lib/server/auth";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    await logoutByToken(token);
  } catch {
    // Continue clearing cookie
  }
  const response = NextResponse.json({ ok: true, message: "Signed out." });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
