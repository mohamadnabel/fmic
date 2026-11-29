import { employeeScope, problem, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "../../../src/prisma/db";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req);
    if (!auth.user) return auth.errorResponse;
    const scope = employeeScope(auth.user);
    const { searchParams } = new URL(req.url);
    const employeeIdFilter = searchParams.get("employeeId")?.trim();
    const statusFilter = searchParams.get("status")?.trim();

    const [rawLogs, employees] = await Promise.all([
      (scope ? db.orm.OvertimeLog.where(m => m.employeeId.in(scope)).all() : db.orm.OvertimeLog.all()),
      (scope ? db.orm.Employee.where(m => m.id.in(scope)).all() : db.orm.Employee.all()),
    ]);

    const employeeMap = new Map(
      employees.map((emp: any) => [
        emp.id,
        {
          id: emp.id,
          fullName: emp.fullName,
          employeeCode: emp.employeeCode,
          department: emp.department,
        },
      ])
    );

    const logs = [...rawLogs]
      .filter((log: any) => {
        if (employeeIdFilter && log.employeeId !== employeeIdFilter) return false;
        if (statusFilter && log.status !== statusFilter) return false;
        return true;
      })
      .sort(
        (a: any, b: any) =>
          new Date(b.date ?? b.createdAt).getTime() -
          new Date(a.date ?? a.createdAt).getTime()
      )
      .map((log: any) => ({
        ...log,
        ...(auth.user?.role === "SUPERVISOR" && log.employeeId !== auth.user.id ? { calculatedPay: null } : {}),
        employee: employeeMap.get(log.employeeId) ?? null,
      }));

    return NextResponse.json({ logs });
  } catch (error) {
    console.error("GET /api/overtime error:", error);
    return NextResponse.json(
      { error: "Failed to load overtime logs" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, [...leaders, "SUPERVISOR"]);
    if (!auth.user) return auth.errorResponse;
    const body = await req.json();

    const employeeId = String(body.employeeId || "").trim();
    if (auth.user.role === "SUPERVISOR" && !auth.user.assignmentIds.includes(employeeId)) {
      return problem("This employee is not assigned to you", 403);
    }
    const hours = Number(body.hours);
    const multiplier =
      auth.user.role !== "SUPERVISOR" && body.multiplier !== undefined && body.multiplier !== null
        ? Number(body.multiplier)
        : 1.5;
    const reason = String(body.reason || "").trim();

    if (!employeeId || !Number.isFinite(hours) || hours <= 0 || hours > 24 || !reason) {
      return NextResponse.json(
        { error: "employeeId, positive hours, and reason are required" },
        { status: 400 }
      );
    }

    if (!Number.isFinite(multiplier) || multiplier < 1) {
      return NextResponse.json(
        { error: "multiplier must be a number >= 1" },
        { status: 400 }
      );
    }

    const employees = await db.orm.Employee.where(m => m.id.eq(employeeId)).all();
    const employee: any = employees.find((emp: any) => emp.id === employeeId);

    if (!employee || (auth.user.role === "SUPERVISOR" && !employee.isActive)) {
      return NextResponse.json(
        { error: "Employee not found" },
        { status: 404 }
      );
    }

    const basicSalary = Number(employee.basicSalary ?? 0);
    const calculatedPay =
      auth.user.role !== "SUPERVISOR" && body.calculatedPay !== undefined && body.calculatedPay !== null
        ? Number(body.calculatedPay)
        : (basicSalary / 240) * hours * multiplier;

    const parsedDate = body.date ? new Date(body.date) : new Date();
    const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const id =
      typeof body.id === "string" && body.id.trim().length > 0
        ? body.id.trim()
        : crypto.randomUUID();

    const created = await db.orm.OvertimeLog.create({
      id,
      employeeId,
      date,
      hours: hours.toFixed(2),
      calculatedPay: Number.isNaN(calculatedPay)
        ? "0.00"
        : calculatedPay.toFixed(2),
      reason,
      status: "PENDING",
    });

    return NextResponse.json({ log: auth.user.role === "SUPERVISOR"
      ? { ...created, calculatedPay: null }
      : created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/overtime error:", error);
    return NextResponse.json(
      { error: "Failed to create overtime log" },
      { status: 500 }
    );
  }
}