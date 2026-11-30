// LO2 integration tests with test doubles. Covers FR-7, RR-3 (docs/test-plan.md).
// viem's createPublicClient, discovery and prices are replaced; no network is used.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chain } from "viem";

const USER = "0x0000000000000000000000000000000000000001";
const ASSET = "0x00000000000000000000000000000000000000a1"; // underlying (USDC-like)
const ATOKEN = "0x00000000000000000000000000000000000000a2";
const STABLE_DEBT = "0x00000000000000000000000000000000000000a3";
const VAR_DEBT = "0x00000000000000000000000000000000000000a4";
const CURATED = "0x00000000000000000000000000000000000000b1";
const ZERO = "0x0000000000000000000000000000000000000000";

type Behaviour = {
  nativeWei: bigint;
  balances: Record<string, bigint>; // token (lowercase) -> raw balance
  failMulticall?: boolean;
  failGetPool?: boolean;
  failNative?: boolean;
  nativeError?: Error; // thrown instead of the default when failNative is set
  failBalanceOf?: string[]; // token addresses (lowercase) whose balanceOf call fails
  badMeta?: Record<string, "symbol" | "decimals">; // token (lowercase) -> metadata call that fails
};
let getPoolCalls = 0;
const behaviours = new Map<number, Behaviour>();

const cfg = (key: string, id: number, market = true) => ({
  key,
  name: key,
  chain: { id } as Chain,
  llamaChain: key.toLowerCase(),
  defaultRpcUrl: "http://rpc.invalid",
  native: { symbol: "ETH", llamaId: "coingecko:ethereum" },
  tokens: [CURATED, ATOKEN],
  lendingMarkets: market ? [{ name: "Mkt", addressesProvider: "0x00000000000000000000000000000000000000c1" }] : [],
});

const discoverTokens = vi.fn();
const fetchPrices = vi.fn();

vi.mock("@/lib/server/chains", () => ({
  CHAINS: [cfg("GOOD", 1), cfg("BAD", 2)],
  rpcUrlFor: () => "http://rpc.invalid",
}));
vi.mock("@/lib/server/discovery", () => ({ discoverTokens: (...a: unknown[]) => discoverTokens(...a) }));
vi.mock("@/lib/server/prices", () => ({ fetchPrices: (...a: unknown[]) => fetchPrices(...a) }));

vi.mock("viem", async (orig) => ({
  ...(await orig<typeof import("viem")>()),
  createPublicClient: ({ chain }: { chain: Chain }) => {
    const b = behaviours.get(chain.id)!;
    return {
      getBalance: async () => {
        if (b.failNative) throw b.nativeError ?? new Error("native rpc down");
        return b.nativeWei;
      },
      readContract: async ({ functionName }: { functionName: string }) => {
        if (functionName === "getPool") {
          getPoolCalls++;
          if (b.failGetPool) throw new Error("pool lookup failed");
          return "0x00000000000000000000000000000000000000d1";
        }
        if (functionName === "getPoolDataProvider") return "0x00000000000000000000000000000000000000d2";
        if (functionName === "getAllReservesTokens") return [{ symbol: "USDC", tokenAddress: ASSET }];
        throw new Error(`unexpected readContract ${functionName}`);
      },
      multicall: async ({ contracts, allowFailure }: { contracts: { address: string; functionName: string; args?: string[] }[]; allowFailure?: boolean }) => {
        if (b.failMulticall) throw new Error("multicall rejected");
        return contracts.map((c) => {
          // viem returns bare values when allowFailure is false, {status, result} otherwise.
          const ok = (result: unknown) => (allowFailure === false ? result : { status: "success", result });
          switch (c.functionName) {
            case "decimals":
              if (b.badMeta?.[c.address.toLowerCase()] === "decimals") return { status: "failure", error: new Error("decimals") };
              return ok(6);
            case "symbol":
              if (b.badMeta?.[c.address.toLowerCase()] === "symbol") return { status: "failure", error: new Error("symbol") };
              return ok("TKN");
            case "getReserveTokensAddresses": return ok([ATOKEN, STABLE_DEBT, VAR_DEBT]);
            case "balanceOf":
              if (b.failBalanceOf?.includes(c.address.toLowerCase())) return { status: "failure", error: new Error("balanceOf") };
              return ok(b.balances[c.address.toLowerCase()] ?? BigInt(0));
            // LO3: health factor 1.5 (18 decimals) for the account-data multicall.
            case "getUserAccountData": return ok([BigInt(0), BigInt(0), BigInt(0), BigInt(0), BigInt(0), BigInt(15) * BigInt(10) ** BigInt(17)]);
            default: return { status: "failure", error: new Error(c.functionName) };
          }
        });
      },
    };
  },
}));

async function load() {
  vi.resetModules(); // module-level caches in portfolio.ts must not leak between tests
  return (await import("@/lib/server/portfolio")).getPortfolio;
}

beforeEach(() => {
  process.env.PORTFOLIO_ADDRESSES = `${USER}:Test`;
  behaviours.set(1, {
    nativeWei: BigInt(10) ** BigInt(18),
    balances: {
      [ATOKEN]: BigInt(100_000_000), // 100 supplied
      [STABLE_DEBT]: BigInt(5_000_000), // 5 stable debt
      [VAR_DEBT]: BigInt(20_000_000), // 20 variable debt
      [CURATED]: BigInt(7_000_000), // 7 wallet tokens
    },
  });
  behaviours.set(2, { nativeWei: BigInt(0), balances: {} });
  discoverTokens.mockResolvedValue([]);
  fetchPrices.mockResolvedValue(new Map([["coingecko:ethereum", { price: 2000 }]]));
});
afterEach(() => {
  getPoolCalls = 0;
  delete process.env.PORTFOLIO_ADDRESSES;
  vi.clearAllMocks();
});

const holdingsOf = (r: Awaited<ReturnType<Awaited<ReturnType<typeof load>>>>) => r.addresses[0].holdings;

describe("FR-7 lending positions", () => {
  it("merges stable and variable debt of one reserve into a single holding", async () => {
    const r = await (await load())();
    const debts = holdingsOf(r).filter((h) => h.kind === "debt" && h.chainKey === "GOOD");
    expect(debts).toHaveLength(1);
    expect(debts[0]).toMatchObject({ symbol: "USDC", amount: 25, market: "Mkt" });
  });

  it("reports aTokens as supply and not as a wallet balance", async () => {
    const r = await (await load())();
    const good = holdingsOf(r).filter((h) => h.chainKey === "GOOD");
    expect(good.filter((h) => h.kind === "supply")).toMatchObject([{ symbol: "USDC", amount: 100 }]);
    // ATOKEN is in the curated list but must not also appear as wallet holding.
    expect(good.filter((h) => h.kind === "wallet" && h.token === ATOKEN)).toHaveLength(0);
    expect(good.filter((h) => h.kind === "wallet" && h.token === CURATED)).toHaveLength(1);
  });
});

describe("RR-3 partial failure", () => {
  it("keeps results from a healthy chain when another chain's RPC fails", async () => {
    behaviours.get(2)!.failMulticall = true;
    const r = await (await load())();
    expect(r.errors.some((e) => e.startsWith("BAD"))).toBe(true);
    expect(holdingsOf(r).some((h) => h.chainKey === "GOOD" && h.kind === "supply")).toBe(true);
  });

  it("reports a failing price request and still returns holdings", async () => {
    fetchPrices.mockRejectedValue(new Error("DefiLlama prices request failed: 500"));
    const r = await (await load())();
    expect(r.errors).toContain("Prices: DefiLlama prices request failed: 500");
    expect(r.ethPrice).toBeNull();
    expect(holdingsOf(r).length).toBeGreaterThan(0);
  });

  it("reports a failing token discovery call and still returns holdings", async () => {
    discoverTokens.mockRejectedValue(new Error("Blockscout 502"));
    const r = await (await load())();
    expect(r.errors.some((e) => e.includes("token discovery: Blockscout 502"))).toBe(true);
    expect(holdingsOf(r).some((h) => h.kind === "supply")).toBe(true);
  });

  it("reports a failing lending market lookup and still returns wallet holdings", async () => {
    behaviours.get(1)!.failGetPool = true;
    const r = await (await load())();
    expect(r.errors.some((e) => e.includes("GOOD Mkt: pool lookup failed"))).toBe(true);
    expect(holdingsOf(r).some((h) => h.kind === "wallet" && h.token === CURATED)).toBe(true);
  });

  it("reports a failing native balance call and still returns token holdings", async () => {
    behaviours.get(1)!.failNative = true;
    const r = await (await load())();
    expect(r.errors.some((e) => e.includes("native balance: native rpc down"))).toBe(true);
    expect(holdingsOf(r).some((h) => h.kind === "supply")).toBe(true);
  });
});

describe("FR-8 price attachment", () => {
  it("attaches market prices from the price map to holdings and eth price", async () => {
    fetchPrices.mockResolvedValue(
      new Map([
        ["coingecko:ethereum", { price: 2000 }],
        ["good:" + ASSET, { price: 1.01 }],
      ]),
    );
    const r = await (await load())();
    expect(r.ethPrice).toBe(2000);
    expect(holdingsOf(r).find((h) => h.kind === "supply")!.marketPrice).toBe(1.01);
  });

  it("ignores low-confidence prices for untrusted tokens only", async () => {
    discoverTokens.mockResolvedValue(["0x00000000000000000000000000000000000000e1"]);
    behaviours.get(1)!.balances["0x00000000000000000000000000000000000000e1"] = BigInt(1_000_000);
    fetchPrices.mockResolvedValue(
      new Map([
        ["good:0x00000000000000000000000000000000000000e1", { price: 99, confidence: 0.1 }],
        ["good:" + CURATED, { price: 3, confidence: 0.1 }],
      ]),
    );
    const r = await (await load())();
    const h = holdingsOf(r);
    expect(h.find((x) => x.token === "0x00000000000000000000000000000000000000e1")!.marketPrice).toBeNull();
    expect(h.find((x) => x.token === CURATED)!.marketPrice).toBe(3);
  });
});

// LO3: tests added after the first mutation run (docs/evidence/lo3-mutation-run-1.txt) showed surviving mutants here.
describe("LO3 additional behaviour (found by mutation analysis)", () => {
  it("reports the native balance as a trusted wallet holding with a stable id", async () => {
    const r = await (await load())();
    const native = holdingsOf(r).find((h) => h.chainKey === "GOOD" && h.token === "native")!;
    expect(native).toMatchObject({ symbol: "ETH", amount: 1, kind: "wallet", trusted: true, priceKey: "coingecko:ethereum" });
    expect(native.id).toBe(`good:${USER}:native:wallet:`.toLowerCase());
    expect(holdingsOf(r).some((h) => h.chainKey === "BAD" && h.token === "native")).toBe(false); // zero balance omitted
  });

  it("reports a health factor for a market where the user has debt", async () => {
    const r = await (await load())();
    expect(r.addresses[0].healthFactors).toEqual([{ chainName: "GOOD", market: "Mkt", healthFactor: 1.5 }]);
  });

  it("omits the health factor when there is no debt", async () => {
    behaviours.get(1)!.balances[STABLE_DEBT] = BigInt(0);
    behaviours.get(1)!.balances[VAR_DEBT] = BigInt(0);
    const r = await (await load())();
    expect(r.addresses[0].healthFactors).toEqual([]);
  });

  it("counts failed balance calls of trusted tokens only", async () => {
    const UNTRUSTED = "0x00000000000000000000000000000000000000e2";
    discoverTokens.mockResolvedValue([UNTRUSTED]);
    behaviours.get(1)!.failBalanceOf = [CURATED, UNTRUSTED];
    const r = await (await load())();
    expect(r.errors).toContain("GOOD: 1 balance calls failed");
  });

  it("attaches holdings to the right address when several are tracked", async () => {
    const OTHER = "0x0000000000000000000000000000000000000002";
    process.env.PORTFOLIO_ADDRESSES = `${USER}:One,${OTHER}:Two`;
    const r = await (await load())();
    expect(r.addresses.map((a) => a.label)).toEqual(["One", "Two"]);
    for (const a of r.addresses) {
      expect(a.holdings.length).toBeGreaterThan(0);
      expect(a.holdings.every((h) => h.id.includes(a.address.toLowerCase()))).toBe(true);
      expect(a.holdings.every((h) => !("user" in h))).toBe(true);
    }
  });

  it("accepts a price at exactly the 0.5 confidence threshold for untrusted tokens", async () => {
    const UNTRUSTED = "0x00000000000000000000000000000000000000e3";
    discoverTokens.mockResolvedValue([UNTRUSTED]);
    behaviours.get(1)!.balances[UNTRUSTED] = BigInt(1_000_000);
    fetchPrices.mockResolvedValue(new Map([["good:" + UNTRUSTED, { price: 7, confidence: 0.5 }]]));
    const r = await (await load())();
    expect(holdingsOf(r).find((h) => h.token === UNTRUSTED)!.marketPrice).toBe(7);
  });

  it("returns manual asset prices keyed by price key, null when absent", async () => {
    fetchPrices.mockResolvedValue(new Map([["coingecko:bitcoin", { price: 50_000 }]]));
    const r = await (await load())();
    expect(r.assetPrices).toEqual({ "coingecko:bitcoin": 50_000, "coingecko:solana": null });
  });

  it("caches market metadata for exactly one hour", async () => {
    vi.useFakeTimers();
    try {
      const get = await load();
      await get();
      const afterFirst = getPoolCalls;
      expect(afterFirst).toBeGreaterThan(0);
      await get();
      expect(getPoolCalls).toBe(afterFirst); // served from cache
      vi.advanceTimersByTime(60 * 60 * 1000 - 1);
      await get();
      expect(getPoolCalls).toBe(afterFirst); // 1 ms before expiry: still cached
      vi.advanceTimersByTime(1);
      await get();
      expect(getPoolCalls).toBeGreaterThan(afterFirst); // exactly at the TTL: reloaded
    } finally {
      vi.useRealTimers();
    }
  });

  it("happy path: no errors and exactly the expected holdings", async () => {
    const r = await (await load())();
    expect(r.errors).toEqual([]);
    expect(holdingsOf(r).map((h) => h.id).sort()).toEqual(
      [
        `good:${USER}:native:wallet:`,
        `good:${USER}:${CURATED}:wallet:`,
        `good:${USER}:${ASSET}:supply:mkt`,
        `good:${USER}:${ASSET}:debt:mkt`,
      ].map((s) => s.toLowerCase()).sort(),
    );
    expect(Object.keys(r.addresses[0]).sort()).toEqual(["address", "healthFactors", "holdings", "label"]);
  });

  it("falls back to symbol UNKNOWN when only the symbol call fails, and skips tokens whose decimals fail", async () => {
    const NOSYM = "0x00000000000000000000000000000000000000f1";
    const NODEC = "0x00000000000000000000000000000000000000f2";
    discoverTokens.mockResolvedValue([NOSYM, NODEC]);
    behaviours.get(1)!.balances[NOSYM] = BigInt(1_000_000);
    behaviours.get(1)!.balances[NODEC] = BigInt(1_000_000);
    behaviours.get(1)!.badMeta = { [NOSYM]: "symbol", [NODEC]: "decimals" };
    const r = await (await load())();
    expect(holdingsOf(r).find((h) => h.token === NOSYM)).toMatchObject({ symbol: "UNKNOWN", amount: 1, trusted: false });
    expect(holdingsOf(r).some((h) => h.token === NODEC)).toBe(false);
  });
});

void ZERO;

// RR-5 (LO5 review, criterion C9): secrets must not reach the response, including through error text.
describe("RR-5 secrets are not in the response", () => {
  const KEY = "dummy-alchemy-key-1234567890";
  const PW = "dummy-password-value";
  afterEach(() => { delete process.env.ALCHEMY_API_KEY; delete process.env.APP_PASSWORD; });

  it("contains neither ALCHEMY_API_KEY nor APP_PASSWORD, even when an RPC call fails with a URL in its message", async () => {
    process.env.ALCHEMY_API_KEY = KEY;
    process.env.APP_PASSWORD = PW;
    // viem errors carry the request URL in `message` but a clean `shortMessage`; the code reports the short one.
    const viemLike = Object.assign(new Error(`HTTP request failed.\nURL: https://eth-mainnet.g.alchemy.com/v2/${KEY}`), {
      shortMessage: "HTTP request failed.",
    });
    behaviours.get(1)!.failNative = true;
    behaviours.get(1)!.nativeError = viemLike;
    const r = await (await load())();
    const json = JSON.stringify(r);
    expect(r.errors.some((e) => e.includes("native balance: HTTP request failed."))).toBe(true);
    expect(json).not.toContain(KEY);
    expect(json).not.toContain(PW);
  });
});
