import { requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import { NextResponse } from "next/server";
import { db } from "../../../../src/prisma/db";

const VALID_CUSTODY_STATUSES = ["APPROVED", "REJECTED", "SETTLED"] as const;
type CustodyStatus = (typeof VALID_CUSTODY_STATUSES)[number];

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireRole(req, leaders);
    if (!auth.user) return auth.errorResponse;
    const { id } = await context.params;
    const body = await req.json();
    const rawStatus = String(body.status || "").trim().toUpperCase();

    if (!VALID_CUSTODY_STATUSES.includes(rawStatus as CustodyStatus)) {
      return NextResponse.json(
        { error: "Status must be APPROVED, REJECTED, or SETTLED" },
        { status: 400 }
      );
    }

    const status = rawStatus as CustodyStatus;

    const allTransactions = await db.orm.CustodyTransaction.all();
    const existing: any = allTransactions.find((tx: any) => tx.id === id);

    if (!existing) {
      return NextResponse.json(
        { error: "Custody transaction not found" },
        { status: 404 }
      );
    }

    const currentStatus = String(existing.status || "").trim().toUpperCase();
    if (status === "SETTLED" && currentStatus !== "APPROVED") {
      return NextResponse.json(
        { error: "Only APPROVED custody transactions can be settled" },
        { status: 400 }
      );
    }

    const updated = await db.orm.CustodyTransaction
      .where((model: any) => model.id.eq(id))
      .update({
        status: status as any,
        reviewedBy: auth.user.id,
        rejectionReason:
          status === "REJECTED"
            ? body.rejectionReason
              ? String(body.rejectionReason).trim()
              : null
            : null,
      });

    return NextResponse.json({ transaction: updated });
  } catch (error) {
    console.error("PATCH /api/custody/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update custody transaction" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireRole(req, leaders);
    if (!auth.user) return auth.errorResponse;
    const { id } = await context.params;

    if (!id || !id.trim()) {
      return NextResponse.json(
        { error: "Custody transaction id is required" },
        { status: 400 }
      );
    }

    const deleted = await db.orm.CustodyTransaction
      .where((model: any) => model.id.eq(id))
      .delete();

    return NextResponse.json({ deleted, id });
  } catch (error) {
    console.error("DELETE /api/custody/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete custody transaction" },
      { status: 500 }
    );
  }
}