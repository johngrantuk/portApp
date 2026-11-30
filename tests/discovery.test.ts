// LO3: mocked-fetch tests for token discovery (FR-7 input, RR-3 failure source). Closes the 0% gap in discovery.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverTokens } from "@/lib/server/discovery";
import { CHAINS, type ChainConfig } from "@/lib/server/chains";

const USER = "0x0000000000000000000000000000000000000001";
const T1 = "0x00000000000000000000000000000000000000a1";
const T2 = "0x00000000000000000000000000000000000000a2";
const withScout: ChainConfig = { ...CHAINS[0], alchemyNetwork: "eth-mainnet", blockscoutUrl: "https://scout.example" };
const noAlchemy: ChainConfig = { ...withScout, alchemyNetwork: undefined };
const bare: ChainConfig = { ...withScout, alchemyNetwork: undefined, blockscoutUrl: undefined };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const mockFetch = (...responses: Response[]) => {
  const f = vi.fn();
  for (const r of responses) f.mockResolvedValueOnce(r);
  vi.stubGlobal("fetch", f);
  return f;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("discoverTokens: source selection", () => {
  it("returns [] when neither Alchemy nor Blockscout is available", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "");
    const f = mockFetch();
    expect(await discoverTokens(bare, USER)).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
  it("prefers Alchemy when a key is set", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    const f = mockFetch(json({ result: { tokenBalances: [] } }));
    await discoverTokens(withScout, USER);
    expect(String(f.mock.calls[0][0])).toContain("alchemy.com");
  });
  it("uses Blockscout without a key", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "");
    const f = mockFetch(json([]));
    await discoverTokens(noAlchemy, USER);
    expect(String(f.mock.calls[0][0])).toBe(`https://scout.example/api/v2/addresses/${USER}/token-balances`);
  });
});

describe("discoverTokens via Blockscout", () => {
  it("keeps only ERC-20 tokens and accepts address_hash or address", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "");
    mockFetch(
      json([
        { token: { address_hash: T1, type: "ERC-20" } },
        { token: { address: T2, type: "ERC-20" } },
        { token: { address_hash: "0x00000000000000000000000000000000000000a3", type: "ERC-721" } },
        { token: { type: "ERC-20" } },
      ]),
    );
    expect(await discoverTokens(noAlchemy, USER)).toEqual([T1, T2]);
  });
  it("throws on an HTTP error (RR-3: caller reports it)", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "");
    mockFetch(json({}, 503));
    await expect(discoverTokens(noAlchemy, USER)).rejects.toThrow("Blockscout 503");
  });
});

describe("discoverTokens via Alchemy", () => {
  const bal = (a: string, b: string | null) => ({ contractAddress: a, tokenBalance: b });
  it("drops zero and null balances", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    mockFetch(json({ result: { tokenBalances: [bal(T1, "0x01"), bal(T2, "0x0"), bal("0xdead", null)] } }));
    expect(await discoverTokens(withScout, USER)).toEqual([T1]);
  });
  it("follows pageKey and sends it on the next request", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    const f = mockFetch(
      json({ result: { tokenBalances: [bal(T1, "0x1")], pageKey: "p2" } }),
      json({ result: { tokenBalances: [bal(T2, "0x2")] } }),
    );
    expect(await discoverTokens(withScout, USER)).toEqual([T1, T2]);
    expect(f).toHaveBeenCalledTimes(2);
    expect(JSON.parse(f.mock.calls[1][1].body).params).toEqual([USER, "erc20", { pageKey: "p2" }]);
    expect(JSON.parse(f.mock.calls[0][1].body).params).toEqual([USER, "erc20"]);
  });
  it("stops after 5 pages", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    const f = vi.fn().mockImplementation(async () => json({ result: { tokenBalances: [], pageKey: "more" } }));
    vi.stubGlobal("fetch", f);
    await discoverTokens(withScout, USER);
    expect(f).toHaveBeenCalledTimes(5);
  });
  it("throws on HTTP error and on a JSON-RPC error", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    mockFetch(json({}, 429));
    await expect(discoverTokens(withScout, USER)).rejects.toThrow("Alchemy 429");
    mockFetch(json({ error: { message: "bad" } }));
    await expect(discoverTokens(withScout, USER)).rejects.toThrow("Alchemy: bad");
  });
  it("tolerates a response with no result", async () => {
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    mockFetch(json({}));
    expect(await discoverTokens(withScout, USER)).toEqual([]);
  });
});
