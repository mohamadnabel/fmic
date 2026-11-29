import { requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import { NextResponse } from "next/server";
import { db } from "../../../../src/prisma/db";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireRole(req, leaders);
    if (!auth.user) return auth.errorResponse;
    const { id } = await context.params;
    const body = await req.json();
    const status = body.status as "APPROVED" | "REJECTED";

    if (!["APPROVED", "REJECTED"].includes(status)) {
      return NextResponse.json(
        { error: "Status must be APPROVED or REJECTED" },
        { status: 400 }
      );
    }

    const updated = await db.orm.LeaveRequest
      .where((model: any) => model.id.eq(id))
      .update({
        status,
        approvedBy: auth.user.id,
      });

    return NextResponse.json({ leave: updated });
  } catch (error) {
    console.error("PATCH /api/leaves/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update leave request" },
      { status: 500 }
    );
  }
}