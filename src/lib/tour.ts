// Pub/sub so Account can replay the walkthrough, and so the tour can
// switch the Buy segment and measure spotlight targets without crashing
// when a view is not mounted.
import type { View } from 'react-native';

type Listener = () => void;
type SegmentListener = (segment: 'matches' | 'all' | 'mine') => void;

let listeners: Listener[] = [];
let segmentListeners: SegmentListener[] = [];
const targets = new Map<string, View>();

export function openTour() {
  listeners.forEach((l) => l());
}

export function onOpenTour(cb: Listener): () => void {
  listeners.push(cb);
  return () => { listeners = listeners.filter((x) => x !== cb); };
}

export function requestBuySegment(segment: 'matches' | 'all' | 'mine') {
  segmentListeners.forEach((l) => l(segment));
}

export function onBuySegment(cb: SegmentListener): () => void {
  segmentListeners.push(cb);
  return () => { segmentListeners = segmentListeners.filter((x) => x !== cb); };
}

export function registerTourTarget(id: string, node: View | null) {
  if (!node) {
    targets.delete(id);
    return;
  }
  targets.set(id, node);
}

export function measureTourTarget(id: string): Promise<{ x: number; y: number; width: number; height: number } | null> {
  const node = targets.get(id);
  if (!node || typeof node.measureInWindow !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      node.measureInWindow((x, y, width, height) => {
        if (![x, y, width, height].every((n) => Number.isFinite(n)) || width < 8 || height < 8) {
          resolve(null);
          return;
        }
        resolve({ x, y, width, height });
      });
    } catch {
      resolve(null);
    }
  });
}

// v3 = the 1.1.1 spotlight tour. Bumped so anyone who saw v2 gets this once.
export const tourSeenKey = (role: string) => `nabbit_tour_seen_v3_${role === 'provider' ? 'provider' : 'buyer'}`;
