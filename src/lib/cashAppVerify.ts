/** Cash App redirect result check. No react-native imports so it can be unit tested in node. */

export type CashAppSdkErrorVerdict = 'succeeded' | 'processing' | 'pending' | 'canceled' | 'failed';

/**
 * confirmPayment() can resolve with an error (code "Failed") when the app comes
 * back from the Cash App redirect even though the buyer approved and Stripe
 * already marked the PaymentIntent succeeded (live incident 29 Dec 2026,
 * pi_3UruRvRi1msZq18J1pnqq5hy: webhook fulfilled the purchase 1s before the app
 * reported "Failed"). The SDK result is therefore not authoritative: re-read the
 * PaymentIntent and decide from its status.
 *
 *  - succeeded / processing: the money went through, continue fulfillment.
 *  - pending: still waiting on the buyer or Stripe (requires_action etc.).
 *  - canceled / failed: the SDK error is real.
 */
export async function verifyCashAppAfterSdkError(
  retrievePaymentIntent: (clientSecret: string) => Promise<{ paymentIntent?: { status?: string | undefined } | null; error?: { message?: string } | null }>,
  clientSecret: string,
  opts: { attempts?: number; delayMs?: number } = {},
): Promise<CashAppSdkErrorVerdict> {
  const attempts = opts.attempts ?? 6;
  const delayMs = opts.delayMs ?? 1000;
  let sawPending = false;
  for (let i = 0; i < attempts; i++) {
    let status: string | undefined;
    try {
      const result = await retrievePaymentIntent(clientSecret);
      status = result.paymentIntent?.status;
    } catch {
      status = undefined;
    }
    if (status === 'Succeeded') return 'succeeded';
    if (status === 'Processing') return 'processing';
    if (status === 'Canceled') return 'canceled';
    // RequiresPaymentMethod right after an SDK error usually means the attempt
    // was declined or abandoned, but give Stripe a moment before trusting it.
    if (status === 'RequiresPaymentMethod' && i >= 2) return 'failed';
    if (status) sawPending = true;
    if (i < attempts - 1) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return sawPending ? 'pending' : 'failed';
}

/**
 * A buyer who dismisses Cash App usually leaves the PaymentIntent in
 * requires_action, which verifyCashAppAfterSdkError reports as pending.
 * That SDK cancel is real: show the cancel error. A "Failed" SDK result
 * with a still-pending intent is the false-failure case and must keep waiting.
 */
export function cashAppSdkErrorStillPending(
  verdict: CashAppSdkErrorVerdict,
  sdkError?: { code?: string } | null,
): boolean {
  return verdict === 'pending' && sdkError?.code !== 'Canceled';
}

