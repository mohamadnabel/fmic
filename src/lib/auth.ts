import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mysql, { type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";
import { permissions, type AppRole, type SessionUser } from "./access-policy";

type Account = RowDataPacket & {
  id: string;
  employeeCode: string;
  fullName: string;
  department: string;
  role: AppRole;
  passwordHash: string;
  mustChangePassword: number;
  version: number;
};

const secure = process.env.NODE_ENV === "production";
const cookieName = secure ? "__Host-fmic_session" : "fmic_session";
const sessionAge = 8 * 60 * 60;
let pool: ReturnType<typeof mysql.createPool> | undefined;

export function accessDb() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  return pool ??= mysql.createPool({ uri: process.env.DATABASE_URL, connectionLimit: 5 });
}

export function problem(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || req.headers.get("sec-fetch-site") === "cross-site") return false;

  const configuredOrigin = process.env.APP_ORIGIN ?? new URL(req.url).origin;
  if (origin === configuredOrigin) return true;

  // Railway may forward a request with its internal scheme or hostname.
  // Use the known public origin only in this Railway production environment.
  return process.env.RAILWAY_ENVIRONMENT_ID === "a74894de-0c0d-4b3e-ab50-cca5c64e7f5d" &&
    origin === "https://fmic.up.railway.app";
}

export async function jsonBody(req: Request): Promise<Record<string, unknown> | null> {
  if (!req.headers.get("content-type")?.split(";")[0].match(/^application\/json$/i)) return null;
  const value: unknown = await req.json().catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function validPassword(password: unknown): password is string {
  return typeof password === "string" && Buffer.byteLength(password) <= 72 && [...password].length >= 14;
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function sessionDigest(req: Request) {
  const token = req.headers.get("cookie")?.split(";").map(x => x.trim())
    .find(x => x.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  return token && /^[\w-]{43}$/.test(token) ? digest(token) : null;
}

const accountFields = `e.id, e.employeeCode, e.fullName, e.department,
  a.role, a.mustChangePassword, a.version`;

async function sessionAccount(req: Request) {
  const token = sessionDigest(req);
  if (!token) return null;
  const [[row]] = await accessDb().execute<Account[]>(`
    SELECT ${accountFields} FROM AuthSession s
    JOIN AuthAccount a ON a.employeeId = s.employeeId AND a.version = s.version
    JOIN Employee e ON e.id = a.employeeId
    WHERE s.digest = ? AND s.expiresAt > UTC_TIMESTAMP() AND a.enabled = TRUE AND e.isActive = TRUE`, [token]);
  return row ?? null;
}

export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const account = await sessionAccount(req);
  return account ? toSessionUser(account) : null;
}

async function toSessionUser(account: Account): Promise<SessionUser> {
  const { id, employeeCode, fullName, department, role, mustChangePassword } = account;
  const [assignments] = role === "SUPERVISOR" && !mustChangePassword
    ? await accessDb().execute<(RowDataPacket & { employeeId: string })[]>(
      "SELECT employeeId FROM AuthAssignment WHERE supervisorId = ?", [id])
    : [[]];
  return { id, employeeCode, fullName, department, role, mustChangePassword: Boolean(mustChangePassword),
    assignmentIds: assignments.map(row => row.employeeId) };
}

export async function requireRole(req: Request, allowed?: readonly AppRole[]) {
  if (!["GET", "HEAD"].includes(req.method) && !sameOrigin(req)) {
    return { errorResponse: problem("Request origin rejected", 403) };
  }
  const user = await getSessionUser(req);
  if (!user) return { errorResponse: problem("Authentication required", 401) };
  if (user.mustChangePassword) return { errorResponse: problem("Change your temporary password first", 403) };
  if (allowed && !allowed.includes(user.role)) return { errorResponse: problem("Permission denied", 403) };
  return { user };
}

export function employeeScope(user: SessionUser) {
  if (permissions(user.role).readAll) return null;
  return [user.id, ...user.assignmentIds];
}

async function takeLoginAttempt(key: string, limit: number, seconds: number) {
  const db = await accessDb().getConnection();
  try {
    await db.beginTransaction();
    await db.execute(`INSERT INTO AuthThrottle (digest, attempts, expiresAt)
      VALUES (?, 1, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP()))
      ON DUPLICATE KEY UPDATE
        attempts = IF(expiresAt <= UTC_TIMESTAMP(), 1, LEAST(attempts + 1, ?)),
        expiresAt = IF(expiresAt <= UTC_TIMESTAMP(), TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP()), expiresAt)`,
    [digest(key), seconds, limit + 1, seconds]);
    const [[row]] = await db.execute<(RowDataPacket & { attempts: number })[]>(
      "SELECT attempts FROM AuthThrottle WHERE digest = ?", [digest(key)]);
    await db.commit();
    return row.attempts <= limit;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

// A cost-matched hash keeps unknown employees on the same verification path.
const dummyHash = "$2b$12$VcN.h6oBCFpdEmtYR0Sa5OR6KN4UFsHQFbD6RrYQtSMefwoNuZI6O";

export async function login(req: Request, code: string, password: string) {
  const [[employee]] = await accessDb().execute<Account[]>(`
    SELECT ${accountFields}, a.passwordHash FROM Employee e
    LEFT JOIN AuthAccount a ON a.employeeId = e.id AND a.enabled = TRUE AND e.isActive = TRUE
    WHERE e.employeeCode = ?`, [code]);
  // Only canonical employee IDs create persistent per-employee rate-limit rows.
  const sourceHeader = process.env.AUTH_CLIENT_IP_HEADER;
  const source = sourceHeader ? req.headers.get(sourceHeader)?.trim() : null;
  if (!await takeLoginAttempt(source ? `source:${source.slice(0, 128)}` : "shared", source ? 60 : 180, 60) ||
      (employee && !await takeLoginAttempt(`account:${employee.id}`, 8, 600))) {
    return problem("Too many sign-in attempts. Try again later.", 429);
  }
  const matches = await bcrypt.compare(password, employee?.passwordHash ?? dummyHash);
  if (!matches || !employee?.passwordHash) return problem("Invalid employee ID or password", 401);
  await endSession(req);
  const token = randomBytes(32).toString("base64url");
  await accessDb().execute(`
    INSERT INTO AuthSession (digest, employeeId, version, expiresAt)
    VALUES (?, ?, ?, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP()))`,
    [digest(token), employee.id, employee.version, sessionAge]);
  return sessionResponse({ user: await toSessionUser(employee) }, token);
}

export async function endSession(req: Request) {
  const token = sessionDigest(req);
  if (token) await accessDb().execute("DELETE FROM AuthSession WHERE digest = ?", [token]);
}

export function sessionResponse(body: unknown, token = "") {
  const response = NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(cookieName, token, {
    httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: token ? sessionAge : 0,
  });
  return response;
}

export async function changePassword(req: Request, current: string, password: string) {
  const account = await sessionAccount(req);
  if (!account) return problem("Authentication required", 401);
  if (!await takeLoginAttempt(`password:${account.id}`, 8, 600)) {
    return problem("Too many attempts. Try again later.", 429);
  }
  const [[stored]] = await accessDb().execute<Account[]>(
    "SELECT passwordHash FROM AuthAccount WHERE employeeId = ? AND version = ?", [account.id, account.version]);
  if (!stored || !await bcrypt.compare(current, stored.passwordHash)) return problem("Current password is incorrect", 400);
  if (current === password) return problem("Choose a different password", 400);
  const [result] = await accessDb().execute<ResultSetHeader>(`
    UPDATE AuthAccount SET passwordHash = ?, mustChangePassword = FALSE, version = version + 1
    WHERE employeeId = ? AND version = ? AND enabled = TRUE`,
    [await hashPassword(password), account.id, account.version]);
  if (!result.affectedRows) return problem("Your account changed. Sign in again.", 409);
  return sessionResponse({ ok: true });
}
