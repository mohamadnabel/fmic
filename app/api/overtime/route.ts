import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "../../../src/prisma/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeIdFilter = searchParams.get("employeeId")?.trim();
    const statusFilter = searchParams.get("status")?.trim();

    const [rawLogs, employees] = await Promise.all([
      db.orm.OvertimeLog.all(),
      db.orm.Employee.all(),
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
    const body = await req.json();

    const employeeId = String(body.employeeId || "").trim();
    const hours = Number(body.hours);
    const multiplier =
      body.multiplier !== undefined && body.multiplier !== null
        ? Number(body.multiplier)
        : 1.5;
    const reason = String(body.reason || "").trim();

    if (!employeeId || Number.isNaN(hours) || hours <= 0 || !reason) {
      return NextResponse.json(
        { error: "employeeId, positive hours, and reason are required" },
        { status: 400 }
      );
    }

    if (Number.isNaN(multiplier) || multiplier < 1) {
      return NextResponse.json(
        { error: "multiplier must be a number >= 1" },
        { status: 400 }
      );
    }

    const employees = await db.orm.Employee.all();
    const employee: any = employees.find((emp: any) => emp.id === employeeId);

    if (!employee) {
      return NextResponse.json(
        { error: "Employee not found" },
        { status: 404 }
      );
    }

    const basicSalary = Number(employee.basicSalary ?? 0);
    const calculatedPay =
      body.calculatedPay !== undefined && body.calculatedPay !== null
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

    return NextResponse.json({ log: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/overtime error:", error);
    return NextResponse.json(
      { error: "Failed to create overtime log" },
      { status: 500 }
    );
  }
}