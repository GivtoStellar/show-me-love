import { describe, expect, it } from "vitest";

import { matchStellar, stellarPay } from "@/lib/stellar";

const ADDR = "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37";

describe("stellar", () => {
  process.env.STELLAR_RECEIVER = ADDR;
  const s = stellarPay("ABCDEFGHIJ0123456789", "5.00")!;
  const op = { type: "payment", to: ADDR, asset_code: "USDC", asset_issuer: s.issuer, amount: "5.0000000" };
  const tx = { successful: true, memo_type: "text", memo: "ABCDEFGHIJ0123456789" };

  it("is off without a receiver", () => {
    delete process.env.STELLAR_RECEIVER;
    expect(stellarPay("X", "1")).toBeNull();
    process.env.STELLAR_RECEIVER = ADDR;
  });
  it("accepts a matching payment", () => expect(matchStellar(tx, [op], s)).toBe("5.000000"));
  it("rejects wrong memo, issuer, address, failed tx", () => {
    expect(matchStellar({ ...tx, memo: "OTHER" }, [op], s)).toBeNull();
    expect(matchStellar(tx, [{ ...op, asset_issuer: "GBAD" }], s)).toBeNull();
    expect(matchStellar(tx, [{ ...op, to: "GBAD" }], s)).toBeNull();
    expect(matchStellar({ ...tx, successful: false }, [op], s)).toBeNull();
  });
});
