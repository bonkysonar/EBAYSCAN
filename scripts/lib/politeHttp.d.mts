export type PoliteFetchOptions = {
  baseRetryDelayMs?: number;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<any>;
  maxConcurrency?: number;
  maxPerHost?: number;
  maxRetries?: number;
  maxRetryDelayMs?: number;
  minHostDelayMs?: number;
  pacedHosts?: Set<string>;
  minStartIntervalMs?: number;
  requestTimeoutMs?: number;
  retryStatuses?: Set<number>;
  retryReadsOnly?: boolean;
  sleep?: (milliseconds: number) => Promise<void>;
};

export function createPoliteFetcher(
  options?: PoliteFetchOptions,
): (url: string, init?: RequestInit) => Promise<any>;

export function createRetailVerificationFetcher(
  daily: boolean,
  options?: PoliteFetchOptions,
): ReturnType<typeof createPoliteFetcher>;
