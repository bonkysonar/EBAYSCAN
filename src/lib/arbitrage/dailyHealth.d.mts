export type DailyHealth = {
  day: string; trialDay: number; status: string; current: boolean; completed: number;
  reviewed: number; limitedCoverage: number; researchVerified: boolean; deliveryVerified: boolean;
  backupSlot?: number; blockedLabel?: string | null;
  selected: number; skipped: number; skippedLabels: string[];
  attempts: number; lastPublication: string | null; lastAcquisition: string | null;
  updatedAt: string | null; lastAttempt: string | null; verified: boolean; deadlinePassed: boolean;
};
export function dailyHealth(attempt: unknown, report: unknown, now?: number): DailyHealth;
export function completeResearch(progress: unknown, queue: unknown): boolean;
export function verifiedDailyRows(progress: unknown, rows: unknown[]): boolean;
export function partialResearch(progress: unknown, queue: unknown, report: unknown): boolean;
