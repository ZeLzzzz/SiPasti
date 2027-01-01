import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent } from "undici";
import { LeftQueueError, currentCaller } from "./shopQueue.js";

/** Shopee and Tokopedia send the full product data to ordinary mobile browsers only. */
export const MOBILE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
export const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Product pages are 0.2 to 1 MB; anything far beyond that is not a page to read. */
const MAX_PAGE_BYTES = 3 * 1024 * 1024;

export class NotPublicError extends Error {
  constructor() {
    super("alamat ini bukan halaman web publik");
    this.name = "NotPublicError";
  }
}

const privateV4 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  privateV4.addSubnet(net, prefix, "ipv4");
}
/** Global unicast only, minus the ranges inside it that tunnel to other addresses. */
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const tunnelV6 = new BlockList();
for (const [net, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) {
  tunnelV6.addSubnet(net, prefix, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !privateV4.check(address, "ipv4");
    case 6:
      return globalV6.check(address, "ipv6") && !tunnelV6.check(address, "ipv6");
    default:
      return false;
  }
}

/** Checks what cannot wait for DNS: the scheme, port, credentials and literal addresses. */
export function assertPublicUrl(url: URL): void {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== "" ||
    (isIP(host) ? !isPublicAddress(host) : !host.includes("."))
  ) {
    throw new NotPublicError();
  }
}

/** Runs when the socket connects, so a name cannot resolve to something else after a check. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, found) => {
    const addresses = (found ?? []) as LookupAddress[];
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new NotPublicError(), "", 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};
const dispatcher = new Agent({ connect: { lookup: publicLookup } });

/** One request to a public address. Redirects are returned, so every hop is checked by the caller. */
export async function publicFetch(
  url: string,
  options: { userAgent: string; timeoutMs: number; /** Sent as JSON with POST. */ json?: unknown },
): Promise<Response> {
  assertPublicUrl(new URL(url));
  const caller = currentCaller().signal;
  if (caller.aborted) throw new LeftQueueError();
  const timeout = AbortSignal.timeout(options.timeoutMs);
  try {
    return await fetch(url, {
      dispatcher,
      redirect: "manual",
      ...(options.json === undefined ? {} : { method: "POST", body: JSON.stringify(options.json) }),
      headers: {
        "User-Agent": options.userAgent,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
        ...(options.json === undefined ? {} : { "Content-Type": "application/json" }),
      },
      signal: AbortSignal.any([timeout, caller]),
    } as unknown as RequestInit);
  } catch (error) {
    if (error instanceof Error && error.cause instanceof NotPublicError) throw error.cause;
    if (caller.aborted && !timeout.aborted) throw new LeftQueueError();
    throw error;
  }
}

export async function readLimited(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_PAGE_BYTES) throw new Error("halamannya terlalu besar");
      chunks.push(chunk);
    }
  } catch (error) {
    if (currentCaller().signal.aborted && !(error instanceof Error && error.name === "TimeoutError")) {
      throw new LeftQueueError();
    }
    throw error;
  }
  return Buffer.concat(chunks).toString("utf8");
}
