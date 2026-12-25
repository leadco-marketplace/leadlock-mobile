type Listener = () => void;

let ready = false;
let blocking = false;
const listeners = new Set<Listener>();

export function setVersionGateState(next: { ready: boolean; blocking: boolean }) {
  ready = next.ready;
  blocking = next.blocking;
  listeners.forEach((fn) => fn());
}

export function isVersionGateReady() {
  return ready;
}

export function isVersionGateBlocking() {
  return blocking;
}

export function subscribeVersionGate(fn: Listener) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Push navigation waits until the version check finishes and is not a forced update. */
export function whenVersionGateAllowsNavigation(fn: () => void) {
  const attempt = () => {
    if (!ready) {
      setTimeout(attempt, 150);
      return;
    }
    if (blocking) return;
    fn();
  };
  attempt();
}
