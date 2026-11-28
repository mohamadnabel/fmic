// app/api/auth/session/route.ts
import { NextResponse } from "next/server";
import { getSessionUser } from "../../../../src/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  return NextResponse.json({ user });
}