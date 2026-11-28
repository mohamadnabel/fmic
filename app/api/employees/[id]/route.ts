import { NextResponse } from "next/server";
import { db } from "../../../../src/prisma/db";

const ALLOWED_ROLES = ["EMPLOYEE", "MANAGER", "ACCOUNTANT", "ADMIN"] as const;
type EmployeeRole = (typeof ALLOWED_ROLES)[number];

function normalizeRole(raw: unknown): EmployeeRole {
  const upper = String(raw || "EMPLOYEE").trim().toUpperCase();
  return (ALLOWED_ROLES as readonly string[]).includes(upper)
    ? (upper as EmployeeRole)
    : "EMPLOYEE";
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const updateData: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (body.fullName !== undefined) {
      updateData.fullName = String(body.fullName).trim();
    }
    if (body.email !== undefined) {
      updateData.email = String(body.email).trim().toLowerCase();
    }
    if (body.role !== undefined) {
      updateData.role = normalizeRole(body.role);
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

    const updated = await db.orm.Employee
      .where((model: any) => model.id.eq(id))
      .update(updateData as any);

    return NextResponse.json({ employee: updated });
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
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    const deleted = await db.orm.Employee
      .where((model: any) => model.id.eq(id))
      .delete();

    return NextResponse.json({ deleted });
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
            "Cannot delete employee because they have existing custody, overtime, or leave records.",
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