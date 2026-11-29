import { endSession, problem, sameOrigin, sessionResponse } from "@/src/lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem("Request origin rejected", 403);
  await endSession(req);
  return sessionResponse({ ok: true });
}
