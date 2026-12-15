export type DailyHealth = {
  day: string; trialDay: number; status: string; current: boolean; completed: number;
  attempts: number; lastPublication: string | null; lastAcquisition: string | null;
  updatedAt: string | null; lastAttempt: string | null; verified: boolean; deadlinePassed: boolean;
};
export function dailyHealth(attempt: unknown, report: unknown, now?: number): DailyHealth;
