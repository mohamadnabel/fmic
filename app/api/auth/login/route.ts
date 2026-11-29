import { jsonBody, login, problem, sameOrigin } from "@/src/lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem("Request origin rejected", 403);
  const body = await jsonBody(req);
  const code = typeof body?.employeeCode === "string" ? body.employeeCode.trim() : "";
  const password = body?.password;
  if (!code || code.length > 191 || typeof password !== "string" || !password || Buffer.byteLength(password) > 72) {
    return problem("Employee ID and password are required", 400);
  }
  return login(req, code, password);
}
