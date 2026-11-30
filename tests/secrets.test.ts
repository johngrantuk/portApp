// RR-5: secrets stay on the server and out of git. Runs scripts/check-secrets.mjs (LO5 5.1, 5.3).
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";

describe("RR-5 secrets boundary", () => {
  it("passes scripts/check-secrets.mjs on the working tree", () => {
    const r = spawnSync("node", ["scripts/check-secrets.mjs"], { encoding: "utf8" });
    expect(r.stdout).toContain("0 failed");
    expect(r.status).toBe(0);
  });
});
