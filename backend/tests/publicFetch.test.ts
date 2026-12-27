import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { extractUrls, nameFromLink } from "../src/services/links.js";
import { openPage } from "../src/services/pages.js";
import { NotPublicError, assertPublicUrl, isPublicAddress, publicFetch } from "../src/services/publicFetch.js";

const config = loadConfig({ DATABASE_URL: "", TAVILY_API_KEY: "" });
const page = (title: string, body: string) =>
  new Response(`<html><head><title>${title}</title></head><body>${body}</body></html>`, {
    headers: { "Content-Type": "text/html" },
  });
const FILLER = "Kalimat biasa tentang barang ini. ".repeat(10);

afterEach(() => vi.unstubAllGlobals());

describe("only public addresses", () => {
  it("tells public addresses from private, local and tunnelled ones", () => {
    for (const address of ["8.8.8.8", "103.10.66.1", "2606:4700::1111", "2001:4860:4860::8888"]) {
      expect(isPublicAddress(address), address).toBe(true);
    }
    for (const address of [
      "127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.100.1.1", "0.0.0.0",
      "::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "fe80::1", "fd00::1", "2002:7f00:1::", "64:ff9b::7f00:1",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });

  it("refuses other schemes, ports, credentials, and ways to write a local address", () => {
    for (const url of [
      "ftp://example.com/", "file:///etc/passwd", "http://example.com:8000/", "http://user:pw@example.com/",
      "http://localhost/", "http://2130706433/", "http://0x7f.1/", "http://[::1]/", "http://intranet/",
    ]) {
      expect(() => assertPublicUrl(new URL(url)), url).toThrow("bukan halaman web publik");
    }
    expect(() => assertPublicUrl(new URL("https://example.com/a?b=c"))).not.toThrow();
  });

  it("refuses a name that resolves to this machine when it connects", async () => {
    // With the final dot it passes as a domain name; resolving it needs no network.
    await expect(publicFetch("http://localhost./", { userAgent: "x", timeoutMs: 2_000 })).rejects.toThrow(
      NotPublicError,
    );
  });

  it("checks every redirect", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } });
    });
    expect(await openPage("https://example.com/a", config)).toMatchObject({
      status: "unreadable",
      reason: "alamat ini bukan halaman web publik",
    });
    expect(asked).toEqual(["https://example.com/a"]);
  });
});

describe("openPage", () => {
  it("reads any page as text, without scripts and menus", async () => {
    vi.stubGlobal("fetch", async () =>
      page("Uji Lampu", `<nav>Menu</nav><script>jahat()</script><h1>Uji lampu</h1><p>${FILLER}</p><table><tr><td>Daya</td><td>9 W</td></tr></table>`),
    );
    const opened = await openPage("https://example.com/lampu?utm_source=x", config);
    expect(opened).toMatchObject({ status: "read", title: "Uji Lampu", url: "https://example.com/lampu", product: null });
    const text = opened.status === "read" ? opened.text : "";
    expect(text).toContain("Daya | 9 W");
    expect(text).not.toMatch(/Menu|jahat/);
  });

  it("takes product and price from page data, and never a foreign currency as rupiah", async () => {
    const shop = (currency: string) =>
      `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Panci 24 cm", image: ["https://toko.example/p.jpg"], offers: { price: "150000", priceCurrency: currency } })}</script><p>${FILLER}</p>`;
    vi.stubGlobal("fetch", async (url: string) => page("Panci", shop(url.includes("usd") ? "USD" : "IDR")));
    expect(await openPage("https://toko.example/panci", config)).toMatchObject({
      product: { title: "Panci 24 cm", price_idr: 150000, image_url: "https://toko.example/p.jpg" },
    });
    expect(await openPage("https://toko.example/usd", config)).toMatchObject({ product: { price_idr: null } });
  });

  it("tells a page that is gone from one that refuses", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("mati")) return Response.json({ message: "404 not found" });
      if (url.includes("hilang")) return new Response("", { status: 410 });
      if (url.includes("robot")) return page("Tunggu", "Verify you are human");
      return new Response("", { status: 403 });
    });
    const status = async (url: string) => (await openPage(url, config)).status;
    expect(await status("https://tk.tokopedia.com/mati/")).toBe("gone");
    expect(await status("https://example.com/hilang")).toBe("gone");
    expect(await status("https://example.com/robot")).toBe("unreadable");
    expect(await status("https://example.com/tolak")).toBe("unreadable");
  });
});

describe("links", () => {
  it("finds every link in a message, also shop links without https", () => {
    expect(
      extractUrls("cek (https://tk.tokopedia.com/ZSt1/), sama shopee.co.id/product/1/2. atau https://a.example/x_(y)? email aku@shopee.co.id/x"),
    ).toEqual(["https://tk.tokopedia.com/ZSt1/", "https://shopee.co.id/product/1/2", "https://a.example/x_(y)"]);
    expect(extractUrls("tanpa link, cuma 1.5/2")).toEqual([]);
  });

  it("reads a product name from an address only when it spells one", () => {
    expect(nameFromLink("https://www.tokopedia.com/toko/kipas-angin-meja-16-inch-1730000001")).toBe("kipas angin meja 16 inch");
    expect(nameFromLink("https://shopee.co.id/Kipas-Angin-Meja-i.12.345")).toBe("Kipas Angin Meja");
    expect(nameFromLink("https://shopee.co.id/product/12/345")).toBeNull();
    expect(nameFromLink("https://tk.tokopedia.com/ZSt1abc/")).toBeNull();
  });
});
