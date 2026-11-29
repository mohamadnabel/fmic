import type { RowDataPacket } from "mysql2/promise";
import { accessDb, problem, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import { NextResponse } from "next/server";
import { db } from "../../../../src/prisma/db";

async function guardEmployeeRemoval(id: string, remove: (db: Awaited<ReturnType<ReturnType<typeof accessDb>["getConnection"]>>) => Promise<NextResponse>) {
  const connection = await accessDb().getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("SELECT id FROM AuthSetup WHERE id = 1 FOR UPDATE");
    const [[account]] = await connection.execute<RowDataPacket[]>(
      "SELECT role, enabled FROM AuthAccount WHERE employeeId = ? FOR UPDATE", [id]);
    if (account?.enabled && leaders.includes(account.role)) {
      return problem("Disable or change this administrator’s account before removing employee access.", 409);
    }
    const response = await remove(connection);
    await connection.commit();
    return response;
  } finally {
    try {
      await connection.rollback();
    } finally {
      connection.release();
    }
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireRole(req, leaders);
    if (!auth.user) return auth.errorResponse;
    const { id } = await context.params;
    const body = await req.json();
    if (Object.hasOwn(body, "employeeCode")) return problem("Employee codes cannot be changed.", 400);

    const updateData: Record<string, string | boolean | Date> = {
      updatedAt: new Date(),
    };

    if (body.fullName !== undefined) {
      updateData.fullName = String(body.fullName).trim();
    }
    if (body.email !== undefined) {
      updateData.email = String(body.email).trim().toLowerCase();
    }
    if (body.nationality !== undefined) {
      updateData.nationality = String(body.nationality).trim();
    }
    if (body.iqamaOrNationalId !== undefined) {
      updateData.iqamaOrNationalId = String(body.iqamaOrNationalId).trim();
    }
    if (body.jobTitle !== undefined) {
      updateData.jobTitle = String(body.jobTitle).trim();
    }
    if (body.department !== undefined) {
      updateData.department = String(body.department).trim();
    }
    if (body.iban !== undefined) {
      updateData.iban = String(body.iban).trim();
    }
    if (body.basicSalary !== undefined) {
      const val = Number(body.basicSalary);
      if (Number.isNaN(val) || val <= 0) {
        return NextResponse.json(
          { error: "basicSalary must be a positive number" },
          { status: 400 }
        );
      }
      updateData.basicSalary = val.toFixed(2);
    }
    if (body.housingAllowance !== undefined) {
      const val = Number(body.housingAllowance);
      updateData.housingAllowance = (Number.isNaN(val) ? 0 : val).toFixed(2);
    }
    if (body.transportAllowance !== undefined) {
      const val = Number(body.transportAllowance);
      updateData.transportAllowance = (Number.isNaN(val) ? 0 : val).toFixed(2);
    }
    if (body.isActive !== undefined) {
      updateData.isActive = Boolean(body.isActive);
    } else if (body.status !== undefined) {
      const st = String(body.status).trim().toUpperCase();
      updateData.isActive = st !== "INACTIVE" && st !== "DISABLED";
    }

    if (updateData.isActive === false) {
      return await guardEmployeeRemoval(id, async connection => {
        // Only column names from the fixed field list above are used here.
        const entries = Object.entries(updateData);
        await connection.execute(
          `UPDATE Employee SET ${entries.map(([column]) => `\`${column}\` = ?`).join(", ")} WHERE id = ?`,
          [...entries.map(([, value]) => value), id],
        );
        await connection.execute("UPDATE AuthAccount SET version = version + 1 WHERE employeeId = ?", [id]);
        await connection.execute("DELETE FROM AuthSession WHERE employeeId = ?", [id]);
        return NextResponse.json({ ok: true });
      });
    }

    await db.orm.Employee.where(model => model.id.eq(id)).update(updateData);
    return NextResponse.json({ ok: true });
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

    console.error("PATCH /api/employees/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update employee" },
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

    return await guardEmployeeRemoval(id, async connection => {
      const [deleted] = await connection.execute("DELETE FROM Employee WHERE id = ?", [id]);
      return NextResponse.json({ deleted });
    });
  } catch (error) {
    const err = error as any;
    const sqlMsg = String(
      err?.cause?.sqlMessage || err?.sqlMessage || err?.message || ""
    );
    const isFkError =
      err?.code === "ER_ROW_IS_REFERENCED_2" ||
      err?.cause?.code === "ER_ROW_IS_REFERENCED_2" ||
      err?.errno === 1451 ||
      err?.cause?.errno === 1451 ||
      err?.sqlState === "23503" ||
      sqlMsg.toLowerCase().includes("foreign key constraint fails");

    if (isFkError) {
      return NextResponse.json(
        {
          error:
            "Cannot delete employee because they have existing custody, overtime, leave, performance review, or attendance records.",
        },
        { status: 409 }
      );
    }

    console.error("DELETE /api/employees/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete employee" },
      { status: 500 }
    );
  }
}