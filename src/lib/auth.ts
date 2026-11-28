import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "../prisma/db";

export type AppRole = "ADMIN" | "MANAGER" | "ACCOUNTANT" | "EMPLOYEE";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  department?: string;
}

const COOKIE_NAME = "erp_session";
const VALID_ROLES: AppRole[] = ["ADMIN", "MANAGER", "ACCOUNTANT", "EMPLOYEE"];

function getSecret(): string {
  return process.env.SESSION_SECRET || "dev-erp-session-secret-change-in-prod";
}

export function verifyPassword(rawPassword: string, storedHash: string): boolean {
  if (!rawPassword || !storedHash) return false;

  // Support `salt:derivedHex` (scrypt)
  if (storedHash.includes(":")) {
    const [salt, keyHex] = storedHash.split(":");
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(rawPassword, salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }

  // Support legacy/direct SHA-256 hex hash
  const sha256Hex = crypto
    .createHash("sha256")
    .update(rawPassword)
    .digest("hex");
  const a = Buffer.from(sha256Hex, "utf8");
  const b = Buffer.from(storedHash.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({ ...user, exp: Date.now() + 1000 * 60 * 60 * 24 * 7 })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token?: string | null): SessionUser | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    const role = VALID_ROLES.includes(parsed.role) ? parsed.role : "EMPLOYEE";
    return {
      id: String(parsed.id),
      email: String(parsed.email),
      fullName: String(parsed.fullName),
      role,
      department: parsed.department ? String(parsed.department) : undefined,
    };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  return cookieHeader.split(";").reduce<Record<string, string>>((acc, part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return acc;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    acc[key] = decodeURIComponent(val);
    return acc;
  }, {});
}

export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const cookies = parseCookies(req.headers.get("cookie"));
  const fromCookie = verifySessionToken(cookies[COOKIE_NAME]);
  if (fromCookie) return fromCookie;

  // Optional dev/testing header fallback if x-actor-id is supplied
  const actorId = req.headers.get("x-actor-id")?.trim();
  if (actorId) {
    const employees = await db.orm.Employee.all();
    const emp: any = employees.find((e: any) => e.id === actorId);
    if (emp) {
      const headerRole = req.headers.get("x-actor-role")?.trim().toUpperCase();
      const role: AppRole = VALID_ROLES.includes(headerRole as AppRole)
        ? (headerRole as AppRole)
        : VALID_ROLES.includes(emp.role)
        ? emp.role
        : "EMPLOYEE";
      return {
        id: String(emp.id),
        email: String(emp.email),
        fullName: String(emp.fullName),
        role,
        department: emp.department ? String(emp.department) : undefined,
      };
    }
  }

  return null;
}

export async function requireRole(
  req: Request,
  allowedRoles?: AppRole[]
): Promise<{ user: SessionUser } | { errorResponse: NextResponse }> {
  const user = await getSessionUser(req);
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: "Forbidden: insufficient role permissions" },
        { status: 403 }
      ),
    };
  }

  return { user };
}

export function attachSessionCookie(res: NextResponse, user: SessionUser): void {
  const token = createSessionToken(user);
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}