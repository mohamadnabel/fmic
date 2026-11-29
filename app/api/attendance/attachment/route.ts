import type { RowDataPacket } from "mysql2/promise";
import { accessDb, problem, requireRole } from "@/src/lib/auth";
import { attendanceError, scope } from "@/src/lib/attendance-server";

export async function GET(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  if (auth.user.role === "ACCOUNTING") return problem("Permission denied", 403);
  const id = new URL(req.url).searchParams.get("id");
  if (!id || id.length !== 36) return problem("Attachment not found.", 404);
  try {
    const visible = scope(auth.user, "c.employeeId");
    const [[row]] = await accessDb().execute<RowDataPacket[]>(`SELECT attachment,attachmentType FROM AttendanceCorrection c
      WHERE c.id=? AND ${visible.sql}`, [id, ...visible.values]);
    if (!row?.attachment) return problem("Attachment not found.", 404);
    const name = row.attachmentType === "application/pdf" ? "pdf" : row.attachmentType === "image/png" ? "png" : "jpg";
    return new Response(Uint8Array.from(row.attachment), { headers: {
      "Content-Type": row.attachmentType, "Content-Disposition": `attachment; filename="attendance-evidence.${name}"`,
      "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    }});
  } catch (error) { return attendanceError(error); }
}
