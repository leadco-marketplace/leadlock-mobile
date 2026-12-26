type Listener = () => void;

let listeners: Listener[] = [];

/** Tiny bus so My Leads / Private ROI refresh after an unlock. */
export const buyerStatsEvents = {
  emit(): void {
    listeners.forEach((listener) => listener());
  },

  subscribe(listener: Listener): () => void {
    listeners.push(listener);
    return () => {
      listeners = listeners.filter((item) => item !== listener);
    };
  },
};
