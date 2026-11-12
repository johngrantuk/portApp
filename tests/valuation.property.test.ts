// LO3: property-based tests (fast-check) for valuation invariants. Complements the example tests in valuation.test.ts
// by exploring combinations of price source, trust, kind and symbol (FR-1..FR-4).
import { describe, it } from "vitest";
import fc from "fast-check";
import { DEFAULT_SETTINGS, valuePortfolio, type Settings } from "@/lib/valuation";
import type { Holding, PortfolioResponse } from "@/lib/types";

const ADDR = "0x0000000000000000000000000000000000000001";
const settings: Settings = { ...DEFAULT_SETTINGS, manualBalances: {} };

const holdingArb = fc.record({
  id: fc.uuid(),
  chainKey: fc.constant("ETHEREUM"),
  chainName: fc.constant("Ethereum"),
  token: fc.constant("native"),
  symbol: fc.constantFrom("ETH", "wstETH", "USDC", "DAI", "LINK", "FOO"),
  amount: fc.double({ min: 0, max: 1e6, noNaN: true }),
  kind: fc.constantFrom("wallet", "supply", "debt") as fc.Arbitrary<Holding["kind"]>,
  trusted: fc.boolean(),
  priceKey: fc.constantFrom("a", "b"),
  marketPrice: fc.option(fc.double({ min: 0.01, max: 1e5, noNaN: true }), { nil: null }),
}) as fc.Arbitrary<Holding>;

const run = (holdings: Holding[], ethPrice: number | null) => {
  const p: PortfolioResponse = {
    fetchedAt: "2026-01-01T00:00:00Z", ethPrice, assetPrices: {}, errors: [],
    addresses: [{ address: ADDR, label: "T", holdings, healthFactors: [] }],
  };
  return valuePortfolio(p, settings);
};
const ethArb = fc.option(fc.double({ min: 100, max: 1e4, noNaN: true }), { nil: null });
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

describe("valuation properties", () => {
  it("FR-1: value = sign x amount x price (0 when unpriced); debt never positive", () => {
    fc.assert(
      fc.property(fc.array(holdingArb, { maxLength: 20 }), ethArb, (hs, eth) => {
        for (const h of run(hs, eth).addresses[0].holdings) {
          const sign = h.kind === "debt" ? -1 : 1;
          if (!close(h.value, sign * h.amount * (h.price ?? 0))) return false;
          if (h.kind === "debt" && h.value > 0) return false;
        }
        return true;
      }),
    );
  });

  it("FR-2: a market price always wins", () => {
    fc.assert(
      fc.property(fc.array(holdingArb, { maxLength: 20 }), ethArb, (hs, eth) =>
        run(hs, eth).addresses[0].holdings.every((h) => h.marketPrice === null || (h.price === h.marketPrice && h.priceSource === "market")),
      ),
    );
  });

  it("FR-3: untrusted tokens without a market price are never ETH-priced, pegged or stable", () => {
    fc.assert(
      fc.property(fc.array(holdingArb, { maxLength: 20 }), ethArb, (hs, eth) =>
        run(hs, eth).addresses[0].holdings.every(
          (h) => h.trusted || h.marketPrice !== null || (!h.isEth && !h.isStable && h.value === 0 && h.priceSource === "none"),
        ),
      ),
    );
  });

  it("FR-4: total = supplied-side + wallet - borrowed; volatile = total - net stable; holdings sorted by |value|", () => {
    fc.assert(
      fc.property(fc.array(holdingArb, { maxLength: 20 }), ethArb, (hs, eth) => {
        const s = run(hs, eth);
        const hv = s.addresses[0].holdings;
        const netStable = hv.filter((h) => h.isStable).reduce((a, h) => a + h.value, 0);
        const sorted = hv.every((h, i) => i === 0 || Math.abs(hv[i - 1].value) >= Math.abs(h.value));
        return (
          close(s.total, hv.reduce((a, h) => a + h.value, 0)) &&
          close(s.totalVolatile, s.total - netStable) &&
          s.borrowed >= 0 && s.supplied >= 0 && s.totalStable >= 0 && sorted
        );
      }),
    );
  });
});
