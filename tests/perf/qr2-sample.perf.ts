// LO4 4.3: samples QR-2 (500 holdings valued) 200 times and writes the timings to docs/evidence/lo4-qr2-samples.json.
import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { DEFAULT_SETTINGS, valuePortfolio } from "@/lib/valuation";
import type { Holding, PortfolioResponse } from "@/lib/types";

const ADDR = "0x0000000000000000000000000000000000000001";

it("samples QR-2 timings", () => {
  const holdings: Holding[] = Array.from({ length: 500 }, (_, i) => ({
    id: String(i), chainKey: "ETHEREUM", chainName: "Ethereum", token: "native", symbol: "LINK", amount: 1,
    kind: "wallet", trusted: true, priceKey: "coingecko:ethereum", marketPrice: 10,
  }));
  const p: PortfolioResponse = {
    fetchedAt: "2026-01-01T00:00:00Z", ethPrice: 2000, assetPrices: {}, errors: [],
    addresses: [{ address: ADDR, label: "Test", holdings, healthFactors: [] }],
  };
  const s = { ...DEFAULT_SETTINGS, manualBalances: {} };
  const samplesMs: number[] = [];
  for (let i = 0; i < 200; i++) {
    const t0 = performance.now();
    valuePortfolio(p, s);
    samplesMs.push(performance.now() - t0);
  }
  writeFileSync("docs/evidence/lo4-qr2-samples.json", JSON.stringify({ holdings: 500, samplesMs }));
});
