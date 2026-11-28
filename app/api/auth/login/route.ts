// app/api/auth/login/route.ts
import { NextResponse } from "next/server";
import { db } from "../../../../src/prisma/db";
import {
  AppRole,
  attachSessionCookie,
  verifyPassword,
} from "../../../../src/lib/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const employees = await db.orm.Employee.all();
    const emp: any = employees.find(
      (e: any) => String(e.email || "").trim().toLowerCase() === email
    );

    if (!emp || !verifyPassword(password, String(emp.passwordHash || ""))) {
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    if (emp.isActive === false) {
      return NextResponse.json(
        { error: "Account is inactive" },
        { status: 403 }
      );
    }

    const user = {
      id: String(emp.id),
      email: String(emp.email),
      fullName: String(emp.fullName),
      role: (emp.role || "EMPLOYEE") as AppRole,
      department: emp.department ? String(emp.department) : undefined,
    };

    const res = NextResponse.json({ user });
    attachSessionCookie(res, user);
    return res;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { error: "Failed to sign in" },
      { status: 500 }
    );
  }
}