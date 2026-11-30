// LO3: boundary-value and exact-output tests added after the first mutation run
// (docs/evidence/lo3-mutation-run-1.txt). Each describe names the requirement it strengthens.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { formatAmount, formatPrice, timeAgo } from "@/lib/format";
import { getTrackedAddresses } from "@/lib/server/addresses";
import { fetchPrices } from "@/lib/server/prices";
import { discoverTokens } from "@/lib/server/discovery";
import { CHAINS } from "@/lib/server/chains";
import { config, proxy } from "@/proxy";
import { DEFAULT_SETTINGS, valuePortfolio, type Settings } from "@/lib/valuation";
import type { Holding, PortfolioResponse } from "@/lib/types";
import { getAddress } from "viem";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("LR-1 format boundaries", () => {
  it("formatPrice: 0.01 is the first value shown as dollars and cents", () => {
    expect(formatPrice(0.01)).toBe("$0.01");
    expect(formatPrice(-0.01)).toBe("-$0.01");
    expect(formatPrice(0.0099)).toBe("$0.00990");
  });
  it("formatAmount: 0.0001 is the first value shown in decimal, 1e12 the first in exponent form", () => {
    expect(formatAmount(0.0001)).toBe("0.0001");
    expect(formatAmount(0.000099)).toBe("9.90e-5");
    expect(formatAmount(-0.0001)).toBe("-0.0001");
    expect(formatAmount(1e12)).toBe("1.000e+12");
    expect(formatAmount(999_999_999_999)).toBe("999,999,999,999");
    expect(formatAmount(1000.126)).toBe("1,000.13");
    expect(formatAmount(999.99996)).toBe("1,000"); // 4 decimals rounds up
  });
  it("timeAgo: unit switches exactly at 60 s, 60 min and 48 h", () => {
    const now = Date.UTC(2026, 0, 10, 12, 0, 0);
    const ago = (s: number) => timeAgo(new Date(now - s * 1000).toISOString(), now);
    expect(ago(59)).toBe("just now");
    expect(ago(60)).toBe("1m ago");
    expect(ago(59 * 60)).toBe("59m ago");
    expect(ago(60 * 60)).toBe("1h ago");
    expect(ago(47 * 3600)).toBe("47h ago");
    expect(ago(48 * 3600)).toBe("2d ago");
    expect(ago(-100)).toBe("just now"); // future timestamps clamp to 0
  });
});

describe("FR-6 / RR-2 address parsing details", () => {
  it("trims whitespace around entries and labels, and keeps colons inside labels", () => {
    vi.stubEnv("PORTFOLIO_ADDRESSES", " 0x0000000000000000000000000000000000000001: My: Wallet ,\n0x0000000000000000000000000000000000000002");
    const [a, b] = getTrackedAddresses();
    expect(a.label).toBe("My: Wallet");
    expect(b.label).toBe("0x0000…0002");
  });
  it("accepts a mixed-case address with a wrong checksum (strict checking is off) and normalises it", () => {
    const good = getAddress("0x" + "ab".repeat(20));
    const wrong = "0x" + good.slice(2).replace(/[a-zA-Z]/g, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
    expect(wrong).not.toBe(good);
    vi.stubEnv("PORTFOLIO_ADDRESSES", wrong);
    expect(getTrackedAddresses()[0].address).toBe(good);
  });
  it("names the offending value in the error message", () => {
    vi.stubEnv("PORTFOLIO_ADDRESSES", "0x0000000000000000000000000000000000000001,not-an-address:Bad");
    expect(() => getTrackedAddresses()).toThrow("Invalid address in PORTFOLIO_ADDRESSES: not-an-address");
  });
});

describe("RR-1 / RR-4 proxy details", () => {
  const req = (auth?: string) => new NextRequest("http://localhost/", { headers: auth ? { authorization: auth } : {} });
  const b64 = (u: string, p: string) => btoa(`${u}:${p}`);

  it("requires the Basic scheme and a token", () => {
    vi.stubEnv("APP_PASSWORD", "pw");
    expect(proxy(req(`Bearer ${b64("admin", "pw")}`)).status).toBe(401);
    expect(proxy(req("Basic")).status).toBe(401);
    expect(proxy(req("Basic ")).status).toBe(401);
  });
  it("checks both username and password", () => {
    vi.stubEnv("APP_PASSWORD", "pw");
    expect(proxy(req(`Basic ${b64("other", "pw")}`)).status).toBe(401);
    expect(proxy(req(`Basic ${b64("admin", "nope")}`)).status).toBe(401);
    expect(proxy(req(`Basic ${b64("admin", "pw")}`)).status).toBe(200);
  });
  it("uses APP_USERNAME when set instead of the default 'admin'", () => {
    vi.stubEnv("APP_PASSWORD", "pw");
    vi.stubEnv("APP_USERNAME", "jo");
    expect(proxy(req(`Basic ${b64("jo", "pw")}`)).status).toBe(200);
    expect(proxy(req(`Basic ${b64("admin", "pw")}`)).status).toBe(401);
  });
  it("rejects valid base64 that has no colon", () => {
    vi.stubEnv("APP_PASSWORD", "pw");
    expect(proxy(req(`Basic ${btoa("adminpw")}`)).status).toBe(401);
  });
  it("401 carries a body, a Basic realm challenge and the matcher excludes static assets", async () => {
    vi.stubEnv("APP_PASSWORD", "pw");
    const res = proxy(req());
    expect(await res.text()).toBe("Authentication required");
    expect(res.headers.get("WWW-Authenticate")).toBe('Basic realm="Portfolio", charset="UTF-8"');
    expect(config.matcher[0]).toContain("_next/static");
  });
});

describe("FR-8 prices request details", () => {
  it("lower-cases keys in the URL, disables caching, sets a timeout, and lower-cases response keys", async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ coins: { "ETHEREUM:0xABC": { price: 2 }, bad: { price: "x" } } }) }));
    vi.stubGlobal("fetch", f);
    const out = await fetchPrices(["Ethereum:0xABC", "coingecko:Bitcoin"]);
    const [url, init] = (f.mock.calls as unknown as [string, RequestInit][])[0];
    expect(url).toBe("https://coins.llama.fi/prices/current/ethereum:0xabc,coingecko:bitcoin");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect([...out.keys()]).toEqual(["ethereum:0xabc"]);
  });
  it("tolerates a response without a coins field", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
    expect((await fetchPrices(["a"])).size).toBe(0);
  });
  it("rejects with the HTTP status when DefiLlama fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    await expect(fetchPrices(["a"])).rejects.toThrow("DefiLlama prices request failed: 500");
  });
});

describe("FR-7 discovery request details", () => {
  const USER = "0x0000000000000000000000000000000000000001";
  it("sends a JSON-RPC POST to the Alchemy network URL with the key", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    const f = vi.fn(async () => new Response(JSON.stringify({ result: { tokenBalances: [] } })));
    vi.stubGlobal("fetch", f);
    await discoverTokens({ ...CHAINS[0], alchemyNetwork: "eth-mainnet" }, USER);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://eth-mainnet.g.alchemy.com/v2/dummy-key");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({ jsonrpc: "2.0", id: 1, method: "alchemy_getTokenBalances", params: [USER, "erc20"] });
  });
  it("uses Blockscout when a key is set but the chain has no Alchemy network", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    const f = vi.fn(async () => new Response("[]"));
    vi.stubGlobal("fetch", f);
    await discoverTokens({ ...CHAINS[0], alchemyNetwork: undefined, blockscoutUrl: "https://scout.example" }, USER);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("scout.example");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

// ---- valuation (FR-1..FR-5) ----
const ADDR = "0x0000000000000000000000000000000000000001";
const mk = (over: Partial<Holding>): Holding => ({
  id: "h", chainKey: "ETHEREUM", chainName: "Ethereum", token: "native", symbol: "ETH", amount: 1,
  kind: "wallet", trusted: true, priceKey: "coingecko:ethereum", marketPrice: null, ...over,
});
const pf = (holdings: Holding[], ethPrice: number | null = 2000, extra: Partial<PortfolioResponse> = {}): PortfolioResponse => ({
  fetchedAt: "2026-01-01T00:00:00Z", ethPrice, assetPrices: {}, errors: [],
  addresses: [{ address: ADDR, label: "T", holdings, healthFactors: [] }], ...extra,
});
const st = (over: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, manualBalances: {}, ...over });
const one = (h: Partial<Holding>, eth: number | null = 2000) => valuePortfolio(pf([mk(h)], eth), st()).addresses[0].holdings[0];

describe("FR-1..FR-4 valuation details", () => {
  it("ETH-equivalent amount follows value / ETH price for wrapped tokens, signed for debt", () => {
    expect(one({ symbol: "wstETH", amount: 2, marketPrice: 2400 }).ethAmount).toBeCloseTo(2.4);
    expect(one({ symbol: "wstETH", amount: 1, marketPrice: 2000, kind: "debt" }).ethAmount).toBeCloseTo(-1);
  });
  it("ETH-equivalent amount falls back to the raw amount when the ETH price is unknown", () => {
    expect(one({ symbol: "wstETH", amount: 2, marketPrice: 2400 }, null).ethAmount).toBe(2);
    expect(one({ symbol: "ETH", amount: 3 }, null).ethAmount).toBe(3);
    expect(one({ symbol: "ETH", amount: 3, kind: "debt" }, null).ethAmount).toBe(-3);
  });
  it("an ETH derivative with no ETH price and no other price stays unpriced", () => {
    const h = one({ symbol: "WETH" }, null);
    expect([h.price, h.priceSource, h.value]).toEqual([null, "none", 0]);
  });
  it("a priced untrusted stablecoin counts as stable; an unpriced one does not", () => {
    expect(one({ symbol: "USDC", trusted: false, marketPrice: 1 }).isStable).toBe(true);
    expect(one({ symbol: "USDC", trusted: false }).isStable).toBe(false);
  });
  it("non-ETH tokens never get ethAmount", () => {
    expect(one({ symbol: "LINK", marketPrice: 10 }).ethAmount).toBe(0);
  });
  it("per-address and summary ETH totals exclude debt and add across holdings and addresses", () => {
    const p = pf([mk({ id: "1", amount: 1 }), mk({ id: "2", amount: 2, kind: "supply" }), mk({ id: "3", amount: 0.5, kind: "debt" })]);
    p.addresses.push({ address: "0x0000000000000000000000000000000000000002", label: "U", holdings: [mk({ id: "4", amount: 4 })], healthFactors: [] });
    const s = valuePortfolio(p, st());
    expect(s.addresses[0].totalEth).toBe(3);
    expect(s.totalEth).toBe(7);
    expect(s.addresses[0].total).toBe((1 + 2 - 0.5) * 2000);
  });
  it("sorts holdings by absolute value, largest first, debt included", () => {
    const s = valuePortfolio(
      pf([mk({ id: "s", symbol: "LINK", amount: 1, marketPrice: 5 }), mk({ id: "d", symbol: "LINK", amount: 3, marketPrice: 5, kind: "debt" }), mk({ id: "m", symbol: "LINK", amount: 2, marketPrice: 5 })]),
      st(),
    );
    expect(s.addresses[0].holdings.map((h) => h.id)).toEqual(["d", "m", "s"]);
  });
});

describe("FR-5 manual assets details", () => {
  it("adds manual asset value to the total, and uses the default balance when none is set", () => {
    const s = valuePortfolio(pf([], 2000, { assetPrices: { "coingecko:bitcoin": 100 } }), DEFAULT_SETTINGS);
    const btc = s.manualAssets.find((a) => a.symbol === "BTC")!;
    expect(btc).toMatchObject({ balance: 2.171, price: 100, priceSource: "market" });
    expect(s.total).toBeCloseTo(217.1);
  });
  it("values an unpriced manual asset at 0 with source none", () => {
    const sol = valuePortfolio(pf([]), st({ manualBalances: { SOL: 5 } })).manualAssets.find((a) => a.symbol === "SOL")!;
    expect([sol.price, sol.priceSource, sol.value, sol.balance]).toEqual([null, "none", 0, 5]);
  });
  it("copes with a response that has no assetPrices", () => {
    const p = pf([]);
    delete (p as Partial<PortfolioResponse>).assetPrices;
    expect(() => valuePortfolio(p, st())).not.toThrow();
  });
});
