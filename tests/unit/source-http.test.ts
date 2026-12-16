import https from "node:https";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultHttp } from "@/lib/sources/fetchers/http";
import { fixture } from "./source-fixtures";

vi.mock("@/lib/sources/fetchers/kvkk-ca", async () => {
  const fs = await import("node:fs");
  return { KVKK_INTERMEDIATE: fs.readFileSync(new URL("../fixtures/sources/tls/test-ca.pem", import.meta.url), "utf8") };
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("host-scoped KVKK certificate chain", () => {
  it("accepts an omitted intermediate for KVKK, verifies names, and never leaks trust on redirects", async () => {
    // A real TLS server deliberately sends only its leaf, as KVKK does.
    const server = https.createServer({ key: fixture("tls/leaf.key"), cert: fixture("tls/leaf.pem") }, (req, res) => {
      if (req.url === "/redirect") res.writeHead(302, { location: "https://example.org/target" });
      else if (req.url === "/redirect-data") res.writeHead(302, { location: "data:text/html,<h1>fake</h1>" });
      else res.writeHead(200, { "content-type": "text/plain" });
      res.end("official page");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const nativeGet = https.get.bind(https);
    const calls: string[] = [];
    // Only route sockets to loopback; the production client's CA, hostname
    // verification, redirects and response handling are left intact.
    vi.spyOn(https, "get").mockImplementation(((url: string, options: https.RequestOptions, cb: (res: import("node:http").IncomingMessage) => void) => {
      calls.push(url);
      return nativeGet(url, { ...options, hostname: "127.0.0.1", port, servername: new URL(url).hostname }, cb);
    }) as typeof https.get);
    vi.stubGlobal("fetch", vi.fn((url: string) => new Promise<Response>((resolve, reject) => {
      const req = nativeGet(url, { hostname: "127.0.0.1", port, servername: new URL(url).hostname }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode })));
        res.on("error", reject);
      });
      req.on("error", reject);
    })));
    try {
      for (const host of ["kvkk.gov.tr", "www.kvkk.gov.tr"]) {
        const result = await defaultHttp(`https://${host}/page`);
        expect(result.status).toBe(200);
        expect(result.body.toString()).toBe("official page");
      }
      await expect(defaultHttp("https://example.org/page")).rejects.toThrow();
      await expect(defaultHttp("https://kvkk.gov.tr.evil.test/page")).rejects.toThrow();
      await expect(defaultHttp("https://www.kvkk.gov.tr/redirect")).rejects.toThrow();
      await expect(defaultHttp("https://www.kvkk.gov.tr/redirect-data")).rejects.toThrow(/unsupported URL protocol: data:/);
      expect(calls).toEqual([
        "https://kvkk.gov.tr/page",
        "https://www.kvkk.gov.tr/page",
        "https://www.kvkk.gov.tr/redirect",
        "https://www.kvkk.gov.tr/redirect-data",
      ]);
      expect(calls).not.toContain("https://kvkk.gov.tr.evil.test/page");
      // A chain signed by the allowed CA still fails if its hostname is wrong.
      server.setSecureContext({ key: fixture("tls/leaf.key"), cert: fixture("tls/wrong-name.pem") });
      await expect(defaultHttp("https://www.kvkk.gov.tr/page")).rejects.toMatchObject({ code: "ERR_TLS_CERT_ALTNAME_INVALID" });
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("rejects non-HTTP(S) schemes and cancels discarded redirect bodies", async () => {
    const cancel = vi.fn(async () => {});
    const arrayBuffer = vi.fn(async () => new ArrayBuffer(0));
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "https://example.org/to-data") {
        return {
          status: 302,
          url,
          headers: new Headers({ location: "data:text/html,<h1>fabricated</h1>" }),
          body: { cancel },
          arrayBuffer,
        } as unknown as Response;
      }
      if (url === "https://example.org/to-file") {
        return {
          status: 301,
          url,
          headers: new Headers({ location: "file:///etc/passwd" }),
          body: { cancel },
          arrayBuffer,
        } as unknown as Response;
      }
      if (url === "https://example.org/to-https") {
        return {
          status: 302,
          url,
          headers: new Headers({ location: "/final" }),
          body: { cancel },
          arrayBuffer,
        } as unknown as Response;
      }
      return new Response("final body", { status: 200, headers: { "content-type": "text/plain" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(defaultHttp("data:text/html,direct")).rejects.toThrow(/unsupported URL protocol: data:/);
    expect(fetchMock).not.toHaveBeenCalled();

    await expect(defaultHttp("https://example.org/to-data")).rejects.toThrow(/unsupported URL protocol: data:/);
    await expect(defaultHttp("https://example.org/to-file")).rejects.toThrow(/unsupported URL protocol: file:/);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "https://example.org/to-data",
      "https://example.org/to-file",
    ]);

    const res = await defaultHttp("https://example.org/to-https");
    expect(res.status).toBe(200);
    expect(res.url).toBe("https://example.org/final");
    expect(res.body.toString()).toBe("final body");
    expect(cancel).toHaveBeenCalledTimes(3);
    expect(arrayBuffer).not.toHaveBeenCalled();
  });
});
