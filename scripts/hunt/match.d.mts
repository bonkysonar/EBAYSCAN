export function matchTarget<T extends { name: string }>(title: string, targets: T[]): T | null;
