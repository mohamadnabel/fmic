import { requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import { NextResponse } from "next/server";
import { db } from "../../../../src/prisma/db";

const ALLOWED_STATUSES = ["APPROVED", "REJECTED", "PAID"] as const;
type OvertimeStatus = (typeof ALLOWED_STATUSES)[number];

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireRole(req, leaders);
    if (!auth.user) return auth.errorResponse;
    const { id } = await context.params;
    const body = await req.json();
    const status = String(body.status || "").trim().toUpperCase() as OvertimeStatus;

    if (!ALLOWED_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: "Status must be APPROVED, REJECTED, or PAID" },
        { status: 400 }
      );
    }

    const updated = await db.orm.OvertimeLog
      .where((model: any) => model.id.eq(id))
      .update({
        status: status as any,
        approvedBy: auth.user.id,
      });

    return NextResponse.json({ log: updated });
  } catch (error) {
    console.error("PATCH /api/overtime/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update overtime log" },
      { status: 500 }
    );
  }
}