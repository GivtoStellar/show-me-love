"use client";
import { ExternalLink, Loader2, Rocket } from "lucide-react";
import { useState } from "react";

import type { StellarPay as Pay } from "@/lib/stellar";

import { buttonClass } from "./ui/Button";

/** Pays the order in USDC on Stellar with Freighter; the server re-checks the transaction on Horizon before crediting. */
export function StellarPay({ pay, payRef, thanksUrl }: { pay: Pay; payRef: string; thanksUrl: string }) {
  const [step, setStep] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  async function confirm(h: string) {
    setStep("Checking the payment on Stellar"); setErr(null);
    for (let i = 0; i < 6; i++) {
      const r = await fetch("/api/stellar/confirm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: payRef, hash: h }) }).catch(() => null);
      if (r?.ok) return window.location.assign(thanksUrl);
      const j = await r?.json().catch(() => ({}));
      if (r && !/hasn't seen/.test(j?.error ?? "")) { setStep(""); return setErr(j?.error ?? "Couldn't confirm the payment."); }
      await new Promise((ok) => setTimeout(ok, 2500));
    }
    setStep(""); setErr("Still waiting for the network. Paste the transaction hash below to check again.");
  }

  async function freighter() {
    setErr(null);
    try {
      const fr = await import("@stellar/freighter-api");
      const sdk = await import("@stellar/stellar-sdk");
      if (!(await fr.isConnected()).isConnected) return setErr("Freighter wallet not found. Install it from freighter.app, or send manually below.");
      setStep("Approve the connection in Freighter");
      const acc = await fr.requestAccess();
      if (acc.error) throw new Error(acc.error.message ?? "denied");
      const server = new sdk.Horizon.Server(pay.horizon);
      const source = await server.loadAccount(acc.address);
      const usdc = new sdk.Asset(pay.code, pay.issuer);
      const bal = source.balances.find((b) => "asset_code" in b && b.asset_code === pay.code && b.asset_issuer === pay.issuer);
      if (!bal || Number(bal.balance) < Number(pay.amount)) { setStep(""); return setErr(`This account has less than ${pay.amount} USDC on Stellar ${pay.network}.`); }
      const tx = new sdk.TransactionBuilder(source, { fee: sdk.BASE_FEE, networkPassphrase: pay.passphrase })
        .addOperation(sdk.Operation.payment({ destination: pay.address, asset: usdc, amount: Number(pay.amount).toFixed(7) }))
        .addMemo(sdk.Memo.text(pay.memo)).setTimeout(180).build();
      setStep("Confirm the transfer in Freighter");
      const signed = await fr.signTransaction(tx.toXDR(), { networkPassphrase: pay.passphrase, address: acc.address });
      if (signed.error) throw new Error(signed.error.message ?? "denied");
      setStep("Sending to Stellar");
      const res = await server.submitTransaction(sdk.TransactionBuilder.fromXDR(signed.signedTxXdr, pay.passphrase));
      setHash(res.hash);
      await confirm(res.hash);
    } catch (e) {
      setStep("");
      const m = e instanceof Error ? e.message : String(e);
      setErr(/reject|denied|cancel|declined/i.test(m) ? "You cancelled in Freighter. Nothing was sent." : "Stellar couldn't complete the payment. Try again, or send manually below.");
    }
  }

  const busy = !!step;
  return (
    <div className="space-y-4 motion-safe:animate-dialog-in">
      <div className="rounded-xl border border-line bg-surface-2 px-4 py-3">
        <p className="text-sm text-muted">You send</p>
        <p className="data mt-0.5 text-2xl font-medium text-green">{pay.amount} USDC</p>
        <p className="mt-1 text-xs text-muted">On Stellar {pay.network}. The fee is a fraction of a cent and it settles in about five seconds.</p>
      </div>
      <button type="button" disabled={busy} onClick={freighter} className={buttonClass("primary", "w-full")}>
        {busy ? <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden /> : <Rocket size={16} aria-hidden />}Pay with Freighter
      </button>
      <details className="text-xs text-muted">
        <summary className="cursor-pointer underline">Send from any Stellar wallet</summary>
        <dl className="mt-2 space-y-1">
          <div><dt className="inline">To: </dt><dd className="data inline break-all">{pay.address}</dd></div>
          <div><dt className="inline">Memo (text, required): </dt><dd className="data inline">{pay.memo}</dd></div>
          <div><dt className="inline">Asset: </dt><dd className="inline">USDC, issuer <span className="data break-all">{pay.issuer}</span></dd></div>
        </dl>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { setHash(manual.trim()); confirm(manual.trim()); } }}>
          <input aria-label="Transaction hash" placeholder="Paste the transaction hash" value={manual} onChange={(e) => setManual(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg" />
          <button type="submit" disabled={busy} className={buttonClass("ghost")}>Check</button>
        </form>
      </details>
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 size={14} className="motion-safe:animate-spin" aria-hidden />{step}</p>}
      {hash && <a href={pay.explorer + hash} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted underline"><span className="data truncate">{hash}</span><ExternalLink size={12} aria-hidden /></a>}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </div>
  );
}
