import { employeeScope, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "../../../src/prisma/db";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req);
    if (!auth.user) return auth.errorResponse;
    const scope = employeeScope(auth.user);
    const employees = await (scope ? db.orm.Employee.where(m => m.id.in(scope)).all() : db.orm.Employee.all());
    const sorted = [...employees].sort((a: any, b: any) =>
      String(a.employeeCode || "").localeCompare(String(b.employeeCode || ""))
    );

    const safeEmployees = sorted.map((emp: any) => {
      const { passwordHash: _passwordHash, ...rest } = emp;
      if (auth.user?.role !== "SUPERVISOR" || emp.id === auth.user.id) return rest;
      const { id, employeeCode, fullName, department, jobTitle, isActive } = rest;
      return { id, employeeCode, fullName, department, jobTitle, isActive };
    });

    return NextResponse.json({ employees: safeEmployees });
  } catch (error) {
    console.error("GET /api/employees error:", error);
    return NextResponse.json(
      { error: "Failed to load employees" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, leaders);
    if (!auth.user) return auth.errorResponse;
    const body = await req.json();

    const employeeCode = String(body.employeeCode || "").trim();
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const nationality = String(body.nationality || "Saudi").trim();
    const iqamaOrNationalId = String(body.iqamaOrNationalId || "").trim();
    const jobTitle = String(body.jobTitle || "").trim();
    const department = String(body.department || "").trim();
    const iban = String(body.iban || "").trim();
    const basicSalary = Number(body.basicSalary);
    const housingAllowance = Number(body.housingAllowance ?? 0);
    const transportAllowance = Number(body.transportAllowance ?? 0);

    if (
      !employeeCode ||
      !fullName ||
      !email ||
      Number.isNaN(basicSalary) ||
      basicSalary <= 0
    ) {
      return NextResponse.json(
        {
          error:
            "employeeCode, fullName, email, and a positive basicSalary are required",
        },
        { status: 400 }
      );
    }

    const id =
      typeof body.id === "string" && body.id.trim().length > 0
        ? body.id.trim()
        : crypto.randomUUID();

    const now = new Date();
    const idExpiryDate = body.idExpiryDate ? new Date(body.idExpiryDate) : now;
    const joinDate = body.joinDate ? new Date(body.joinDate) : now;

    const created = await db.orm.Employee.create({
      id,
      employeeCode,
      fullName,
      email,
      passwordHash: "",
      nationality,
      iqamaOrNationalId,
      idExpiryDate,
      jobTitle,
      department,
      iban,
      basicSalary: basicSalary.toFixed(2),
      housingAllowance: (Number.isNaN(housingAllowance)
        ? 0
        : housingAllowance
      ).toFixed(2),
      transportAllowance: (Number.isNaN(transportAllowance)
        ? 0
        : transportAllowance
      ).toFixed(2),
      joinDate,
      isActive: body.isActive !== false,
      updatedAt: now,
    });

    const { passwordHash: _passwordHash, ...safeEmployee } = created as any;

    return NextResponse.json({ employee: safeEmployee }, { status: 201 });
  } catch (error) {
    const err = error as any;
    const sqlMsg = String(
      err?.cause?.sqlMessage || err?.sqlMessage || err?.message || ""
    );
    const isDup =
      err?.code === "ER_DUP_ENTRY" ||
      err?.cause?.code === "ER_DUP_ENTRY" ||
      err?.errno === 1062 ||
      err?.cause?.errno === 1062 ||
      err?.sqlState === "23505" ||
      sqlMsg.toLowerCase().includes("duplicate entry");

    if (isDup) {
      let fieldMessage = "An employee with that unique value already exists.";
      if (
        sqlMsg.includes("iqamaOrNationalId") ||
        sqlMsg.includes("Employee_iqamaOrNationalId_key")
      ) {
        fieldMessage =
          "An employee with this Iqama / National ID already exists.";
      } else if (
        sqlMsg.includes("email") ||
        sqlMsg.includes("Employee_email_key")
      ) {
        fieldMessage = "An employee with this email already exists.";
      } else if (
        sqlMsg.includes("employeeCode") ||
        sqlMsg.includes("Employee_employeeCode_key")
      ) {
        fieldMessage = "An employee with this employee code already exists.";
      }

      return NextResponse.json({ error: fieldMessage }, { status: 409 });
    }

    console.error("POST /api/employees error:", error);
    return NextResponse.json(
      { error: "Failed to create employee" },
      { status: 500 }
    );
  }
}