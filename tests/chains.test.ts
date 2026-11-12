// LO3: structural (branch) tests for rpcUrlFor, closing the 0% coverage gap in chains.ts (docs/lo3-techniques.md).
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHAINS, rpcUrlFor, type ChainConfig } from "@/lib/server/chains";

const cfg: ChainConfig = { ...CHAINS[0], key: "ETHEREUM", defaultRpcUrl: "https://default.example", alchemyNetwork: "eth-mainnet" };

afterEach(() => vi.unstubAllEnvs());

describe("rpcUrlFor: RPC selection precedence", () => {
  it("uses the per-chain override first", () => {
    vi.stubEnv("RPC_URL_ETHEREUM", "https://override.example");
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    expect(rpcUrlFor(cfg)).toBe("https://override.example");
  });
  it("uses Alchemy when only the key is set", () => {
    vi.stubEnv("RPC_URL_ETHEREUM", "");
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    expect(rpcUrlFor(cfg)).toBe("https://eth-mainnet.g.alchemy.com/v2/dummy-key");
  });
  it("falls back to the default when the chain has no Alchemy network", () => {
    vi.stubEnv("RPC_URL_ETHEREUM", "");
    vi.stubEnv("ALCHEMY_API_KEY", "dummy-key");
    expect(rpcUrlFor({ ...cfg, alchemyNetwork: undefined })).toBe("https://default.example");
  });
  it("falls back to the default with no env at all", () => {
    vi.stubEnv("RPC_URL_ETHEREUM", "");
    vi.stubEnv("ALCHEMY_API_KEY", "");
    expect(rpcUrlFor(cfg)).toBe("https://default.example");
  });
});

describe("CHAINS configuration", () => {
  it("has unique keys and well-formed addresses", () => {
    expect(new Set(CHAINS.map((c) => c.key)).size).toBe(CHAINS.length);
    for (const c of CHAINS) {
      for (const t of c.tokens) expect(t).toMatch(/^0x[0-9a-fA-F]{40}$/);
      for (const m of c.lendingMarkets) expect(m.addressesProvider).toMatch(/^0x[0-9a-fA-F]{40}$/);
    }
  });
});
