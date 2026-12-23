type Listener = (held: boolean) => void;

let held = false;
const listeners = new Set<Listener>();

export function isAccountHoldCode(code?: string | null): boolean {
  return code === 'account_on_hold' || code === 'dispute_hold';
}

export function isAccountHeld(): boolean {
  return held;
}

export function setAccountHeld(next: boolean): void {
  if (held === next) return;
  held = next;
  listeners.forEach((fn) => fn(held));
}

export function subscribeAccountHold(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Call from the API client when a response is a hold, or when a check succeeds. */
export function noteAccountHoldResponse(status: number, code?: string | null): void {
  if (status === 403 && isAccountHoldCode(code)) setAccountHeld(true);
}

export function noteAccountHoldError(err: unknown): void {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = Number((err as { status?: unknown }).status);
    const code = 'code' in err ? String((err as { code?: unknown }).code ?? '') : null;
    noteAccountHoldResponse(status, code);
  }
}
