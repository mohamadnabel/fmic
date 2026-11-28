export interface CustodyEntryInput {
  type: "DEPOSIT" | "SETTLEMENT" | "RETURN";
  amount: number; // Positive magnitude in SAR
  vatAmount?: number;
  status: "PENDING" | "APPROVED" | "REJECTED";
}

/**
 * Deposits reduce the balance (e.g. -5000).
 * Approved settlements and returns increase the balance back toward 0.
 */
export function calculateNetCustodyBalance(entries: CustodyEntryInput[]): number {
  const raw = entries.reduce((acc, entry) => {
    if (entry.status === "REJECTED") return acc;

    if (entry.type === "DEPOSIT") {
      // Only count approved/active deposits; pending deposits can be shown separately
      return entry.status === "APPROVED" ? acc - Math.abs(entry.amount) : acc;
    }

    if (entry.type === "SETTLEMENT" || entry.type === "RETURN") {
      return entry.status === "APPROVED" ? acc + Math.abs(entry.amount) : acc;
    }

    return acc;
  }, 0);

  return Number(raw.toFixed(2));
}

export function calculateVatFromInclusiveTotal(totalWithVat: number, vatRate = 0.15): number {
  const vat = totalWithVat - totalWithVat / (1 + vatRate);
  return Number(vat.toFixed(2));
}