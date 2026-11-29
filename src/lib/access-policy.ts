export const roles = ["ADMIN", "CEO", "ACCOUNTING", "SUPERVISOR", "TECHNICIAN"] as const;
export type AppRole = (typeof roles)[number];
export const leaders: readonly AppRole[] = ["ADMIN", "CEO"];

export interface SessionUser {
  id: string;
  employeeCode: string;
  fullName: string;
  department: string;
  role: AppRole;
  mustChangePassword: boolean;
  assignmentIds: string[];
}

export function permissions(role: AppRole) {
  const manage = leaders.includes(role);
  return {
    manage,
    invoice: manage || role === "ACCOUNTING",
    overtime: manage || role === "SUPERVISOR",
    leave: manage || role === "TECHNICIAN",
    readAll: manage || role === "ACCOUNTING",
  };
}
