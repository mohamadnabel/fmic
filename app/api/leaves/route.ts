import { employeeScope, problem, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "../../../src/prisma/db";

type LeaveType = "ANNUAL" | "SICK" | "UNPAID" | "EMERGENCY";

const VALID_LEAVE_TYPES: LeaveType[] = [
  "ANNUAL",
  "SICK",
  "EMERGENCY",
  "UNPAID",
];

function calculateLeaveDays(startDate: Date, endDate: Date): number {
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.max(
    1,
    Math.floor((endDate.getTime() - startDate.getTime()) / msPerDay) + 1
  );
}

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req);
    if (!auth.user) return auth.errorResponse;
    const scope = employeeScope(auth.user);
    const { searchParams } = new URL(req.url);
    const employeeIdFilter = searchParams.get("employeeId")?.trim();
    const statusFilter = searchParams.get("status")?.trim();

    const [rawLeaves, employees] = await Promise.all([
      (scope ? db.orm.LeaveRequest.where(m => m.employeeId.in(scope)).all() : db.orm.LeaveRequest.all()),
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

    const leaves = [...rawLeaves]
      .filter((leave: any) => {
        if (employeeIdFilter && leave.employeeId !== employeeIdFilter) return false;
        if (statusFilter && leave.status !== statusFilter) return false;
        return true;
      })
      .sort(
        (a: any, b: any) =>
          new Date(b.startDate ?? b.createdAt).getTime() -
          new Date(a.startDate ?? a.createdAt).getTime()
      )
      .map((leave: any) => ({
        ...leave,
        employee: employeeMap.get(leave.employeeId) ?? null,
      }));

    return NextResponse.json({ leaves });
  } catch (error) {
    console.error("GET /api/leaves error:", error);
    return NextResponse.json(
      { error: "Failed to load leave requests" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, [...leaders, "TECHNICIAN"]);
    if (!auth.user) return auth.errorResponse;
    const body = await req.json();

    const employeeId = String(body.employeeId || "").trim();
    if (auth.user.role === "TECHNICIAN" && employeeId !== auth.user.id) {
      return problem("You can only submit your own leave requests", 403);
    }
    const rawType = String(body.type || "ANNUAL").trim().toUpperCase();
    const reason = String(body.reason || "").trim();

    if (!employeeId || !body.startDate || !body.endDate || !reason) {
      return NextResponse.json(
        { error: "employeeId, startDate, endDate, and reason are required" },
        { status: 400 }
      );
    }

    if (!VALID_LEAVE_TYPES.includes(rawType as LeaveType)) {
      return NextResponse.json(
        { error: "Invalid leave type" },
        { status: 400 }
      );
    }

    const type = rawType as LeaveType;

    const startDate = new Date(body.startDate);
    const endDate = new Date(body.endDate);

    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate < startDate
    ) {
      return NextResponse.json(
        { error: "endDate must be on or after startDate" },
        { status: 400 }
      );
    }

    const totalDays = calculateLeaveDays(startDate, endDate);

    const id =
      typeof body.id === "string" && body.id.trim().length > 0
        ? body.id.trim()
        : crypto.randomUUID();

    const created = await db.orm.LeaveRequest.create({
      id,
      employeeId,
      type,
      startDate,
      endDate,
      totalDays,
      reason,
      status: "PENDING",
    });

    return NextResponse.json({ leave: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/leaves error:", error);
    return NextResponse.json(
      { error: "Failed to create leave request" },
      { status: 500 }
    );
  }
}