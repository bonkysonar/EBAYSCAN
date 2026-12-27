import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

// Private workstation integration only. Never serve the ledger through a hosted API.
export async function localHunt(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host ?? "";
  const origin = req.headers.origin;
  const site = req.headers["sec-fetch-site"];
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Type", "application/json");
  if (
    req.method !== "GET" ||
    req.headers["x-record-scanner"] !== "hunt" ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
    !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) ||
    (site && site !== "same-origin") ||
    (origin && !["http://" + host, "https://" + host].includes(origin))
  ) {
    res.statusCode = 403;
    res.end("{}");
    return;
  }
  try {
    if (!process.env.LOCALAPPDATA) throw new Error();
    res.end(await readFile(join(process.env.LOCALAPPDATA, "RecordScanner", "hunt", "hunt.json")));
  } catch {
    res.statusCode = 404;
    res.end("{}");
  }
}
