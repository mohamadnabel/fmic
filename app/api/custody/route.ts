import { employeeScope, problem, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "../../../src/prisma/db";
import { calculateVatFromInclusiveTotal } from "../../../src/lib/custody";

const CUSTODY_LINK_PREFIX = "[CUSTODY:";

function encodeParentLink(description: string, parentCustodyId?: string | null) {
  const cleanDesc = description.replace(/\[CUSTODY:[^\]]+\]\s*/g, "").trim();
  if (!parentCustodyId) return cleanDesc;
  return `${CUSTODY_LINK_PREFIX}${parentCustodyId}] ${cleanDesc}`;
}

function extractParentId(tx: any): string | null {
  if (tx?.parentCustodyId) return String(tx.parentCustodyId);
  const text = String(tx?.description || "");
  const match = text.match(/\[CUSTODY:([^\]]+)\]/);
  return match ? match[1].trim() : null;
}

function cleanDescription(tx: any): string {
  return String(tx?.description || "")
    .replace(/\[CUSTODY:[^\]]+\]\s*/g, "")
    .trim();
}

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req);
    if (!auth.user) return auth.errorResponse;
    const scope = employeeScope(auth.user);
    const [rawTransactions, employees] = await Promise.all([
      (scope ? db.orm.CustodyTransaction.where(m => m.employeeId.in(scope)).all() : db.orm.CustodyTransaction.all()),
      (scope ? db.orm.Employee.where(m => m.id.in(scope)).all() : db.orm.Employee.all()),
    ]);

    const employeeMap = new Map(
      employees.map((emp: any) => [
        emp.id,
        {
          id: emp.id,
          fullName: emp.fullName,
          employeeCode: emp.employeeCode,
        },
      ])
    );

    const settlementsByParent = new Map<string, number>();
    const settlementsByEmployee = new Map<string, number>();

    for (const tx of rawTransactions as any[]) {
      const txType = String(tx.type || "").toUpperCase();
      if (txType === "SETTLEMENT" || txType === "RETURN") {
        const amt = Number(tx.amount || 0);
        if (Number.isNaN(amt)) continue;
        const parentId = extractParentId(tx);
        if (parentId) {
          settlementsByParent.set(
            parentId,
            (settlementsByParent.get(parentId) ?? 0) + amt
          );
        } else if (tx.employeeId) {
          settlementsByEmployee.set(
            tx.employeeId,
            (settlementsByEmployee.get(tx.employeeId) ?? 0) + amt
          );
        }
      }
    }

    const transactions = [...rawTransactions]
      .sort(
        (a: any, b: any) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .map((tx: any) => {
        const txType = String(tx.type || "").toUpperCase();
        const amountNum = Number(tx.amount || 0);
        const parentId = extractParentId(tx);
        const linkedInvoiced =
          txType === "DEPOSIT"
            ? settlementsByParent.get(tx.id) ??
            settlementsByEmployee.get(tx.employeeId) ??
            0
            : 0;
        const remainingBalance =
          txType === "DEPOSIT" ? amountNum - linkedInvoiced : undefined;

        return {
          ...tx,
          parentCustodyId: parentId,
          description: cleanDescription(tx),
          invoiceImage: tx.invoiceImage || tx.receiptUrl || null,
          employee: employeeMap.get(tx.employeeId) ?? null,
          invoicedTotal:
            txType === "DEPOSIT" ? linkedInvoiced.toFixed(2) : undefined,
          remainingBalance:
            remainingBalance !== undefined
              ? remainingBalance.toFixed(2)
              : undefined,
        };
      });

    return NextResponse.json({ transactions });
  } catch (error) {
    console.error("GET /api/custody error:", error);
    return NextResponse.json(
      { error: "Failed to load custody transactions" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, [...leaders, "ACCOUNTING"]);
    if (!auth.user) return auth.errorResponse;
    const body = await req.json();
    const rawType = String(body.type || "SETTLEMENT").trim().toUpperCase();
    const normalizedType = rawType === "EXPENSE" ? "SETTLEMENT" : rawType;

    if (!["DEPOSIT", "SETTLEMENT", "RETURN"].includes(normalizedType)) {
      return NextResponse.json(
        { error: "Invalid custody type" },
        { status: 400 }
      );
    }

    const type = normalizedType as "DEPOSIT" | "SETTLEMENT" | "RETURN";
    const amount = Number(body.amount);
    const rawDescription = String(
      body.description || body.title || body.expenseTitle || ""
    ).trim();
    const employeeId = String(body.employeeId || "").trim();

    if (!employeeId || !rawDescription || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "employeeId, positive amount, and description are required" },
        { status: 400 }
      );
    }

    const parentCustodyId = body.parentCustodyId
      ? String(body.parentCustodyId).trim()
      : null;

    if (auth.user.role === "ACCOUNTING" && (type !== "SETTLEMENT" || !parentCustodyId)) {
      return problem("Accounting can only add an invoice to an existing custody deposit", 403);
    }
    if (parentCustodyId) {
      const parents = await db.orm.CustodyTransaction.where(m => m.id.eq(parentCustodyId)).all();
      if (!parents.some(parent => parent.id === parentCustodyId && parent.type === "DEPOSIT" && parent.employeeId === employeeId)) {
        return problem("The custody deposit does not belong to this employee", 400);
      }
    }

    const invoiceImageRaw = body.invoiceImage ?? body.receiptUrl ?? null;
    const receiptUrl =
      typeof invoiceImageRaw === "string" && invoiceImageRaw.trim().length > 0
        ? invoiceImageRaw.trim()
        : null;

    const vatNumeric =
      type === "SETTLEMENT"
        ? body.vatAmount !== undefined && body.vatAmount !== null
          ? Number(body.vatAmount)
          : calculateVatFromInclusiveTotal(amount)
        : 0;

    if (!Number.isFinite(vatNumeric) || vatNumeric < 0 || vatNumeric > amount) {
      return problem("Enter a valid VAT amount", 400);
    }
    if (receiptUrl && (receiptUrl.length > 60_000 || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$|^https:\/\//i.test(receiptUrl))) {
      return problem("Use an HTTPS receipt URL or an image under 60 KB after compression", 400);
    }

    const status = type === "DEPOSIT" ? "APPROVED" : "PENDING";

    const id =
      typeof body.id === "string" && body.id.trim().length > 0
        ? body.id.trim()
        : crypto.randomUUID();

    // Include invoice metadata in description if supplied so nothing is lost if ORM omits extra columns
    const metaParts = [
      body.eInvoiceNumber ? `E-Inv: ${String(body.eInvoiceNumber).trim()}` : "",
      body.invoiceDate ? `Date: ${String(body.invoiceDate).trim().slice(0, 10)}` : "",
    ].filter(Boolean);

    const combinedDescription = encodeParentLink(
      metaParts.length ? `${rawDescription} (${metaParts.join(" · ")})` : rawDescription,
      parentCustodyId
    );

    const created = await db.orm.CustodyTransaction.create({
      id,
      employeeId,
      type,
      amount: amount.toFixed(2),
      vatAmount: vatNumeric.toFixed(2),
      supplierName:
        type === "SETTLEMENT" && body.supplierName
          ? String(body.supplierName).trim()
          : null,
      supplierTin:
        type === "SETTLEMENT" && body.supplierTin
          ? String(body.supplierTin).trim()
          : null,
      description: combinedDescription,
      receiptUrl,
      status,
    });

    return NextResponse.json(
      {
        transaction: {
          ...created,
          parentCustodyId,
          description: rawDescription,
          eInvoiceNumber: body.eInvoiceNumber ? String(body.eInvoiceNumber).trim() : null,
          invoiceDate: body.invoiceDate ? String(body.invoiceDate).trim().slice(0, 10) : null,
          invoiceImage: receiptUrl,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/custody error:", error);
    return NextResponse.json(
      { error: "Failed to create custody transaction" },
      { status: 500 }
    );
  }
}