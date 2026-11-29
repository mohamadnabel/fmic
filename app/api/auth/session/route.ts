import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/lib/auth";

export async function GET(req: Request) {
  return NextResponse.json({ user: await getSessionUser(req) },
    { headers: { "Cache-Control": "no-store" } });
}
