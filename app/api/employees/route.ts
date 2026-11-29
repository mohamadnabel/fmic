import { accessDb, employeeScope, problem, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import crypto from "crypto";
import type { RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";
import { db } from "../../../src/prisma/db";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req);
    if (!auth.user) return auth.errorResponse;
    const scope = employeeScope(auth.user);
    const employees = await (scope ? db.orm.Employee.where(m => m.id.in(scope)).all() : db.orm.Employee.all());
    const sorted = [...employees].sort((a: any, b: any) =>
      String(a.employeeCode || "").localeCompare(String(b.employeeCode || ""), undefined, { numeric: true })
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
      !fullName ||
      !email ||
      !Number.isFinite(basicSalary) ||
      basicSalary <= 0
    ) {
      return NextResponse.json(
        {
          error:
            "Full name, email, and a positive basic salary are required.",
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

    const employee = {
      id,
      fullName,
      email,
      nationality,
      iqamaOrNationalId,
      idExpiryDate,
      jobTitle,
      department,
      iban,
      basicSalary: basicSalary.toFixed(2),
      housingAllowance: (Number.isFinite(housingAllowance) ? housingAllowance : 0).toFixed(2),
      transportAllowance: (Number.isFinite(transportAllowance) ? transportAllowance : 0).toFixed(2),
      joinDate,
      isActive: body.isActive !== false,
      createdAt: now,
      updatedAt: now,
    };

    const connection = await accessDb().getConnection();
    try {
      await connection.beginTransaction();
      const [[sequence]] = await connection.query<(RowDataPacket & { lastNumber: string })[]>(
        "SELECT CAST(lastNumber AS CHAR) AS lastNumber FROM EmployeeCodeSequence WHERE id = 1 FOR UPDATE",
      );
      if (!sequence) return problem("Employee code setup is required.", 503);

      const nextNumber = (BigInt(sequence.lastNumber) + BigInt(1)).toString();
      const employeeCode = "FMIC" + nextNumber.padStart(2, "0");

      await connection.execute(`
        INSERT INTO Employee (
          id, employeeCode, fullName, email, passwordHash, nationality, iqamaOrNationalId, idExpiryDate,
          jobTitle, department, iban, basicSalary, housingAllowance, transportAllowance, joinDate,
          isActive, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, employeeCode, fullName, email, nationality, iqamaOrNationalId, idExpiryDate,
        jobTitle, department, iban, employee.basicSalary, employee.housingAllowance,
        employee.transportAllowance, joinDate, employee.isActive, now, now]);
      await connection.execute("UPDATE EmployeeCodeSequence SET lastNumber = ? WHERE id = 1", [nextNumber]);
      await connection.commit();
      return NextResponse.json({ employee: { ...employee, employeeCode, role: "EMPLOYEE" } }, { status: 201 });
    } finally {
      try {
        await connection.rollback();
      } finally {
        connection.release();
      }
    }
  } catch (error) {
    const err = error as any;
    if (err?.code === "ER_NO_SUCH_TABLE") return problem("Employee code setup is required.", 503);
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