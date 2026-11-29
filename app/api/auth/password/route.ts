import { changePassword, jsonBody, problem, sameOrigin, validPassword } from "@/src/lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem("Request origin rejected", 403);
  const body = await jsonBody(req);
  const current = body?.currentPassword;
  const password = body?.password;
  if (typeof current !== "string" || !current || Buffer.byteLength(current) > 72 || !validPassword(password)) {
    return problem("Enter your current password and a new password with at least 14 characters and at most 72 UTF-8 bytes.", 400);
  }
  return changePassword(req, current, password);
}
