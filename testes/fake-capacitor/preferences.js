const P = 'CapacitorStorage.';
export const Preferences = {
  async get({ key }) { return { value: localStorage.getItem(P + key) }; },
  async set({ key, value }) { localStorage.setItem(P + key, value); },
  async remove({ key }) { localStorage.removeItem(P + key); },
  async keys() { return { keys: Object.keys(localStorage).filter((k) => k.startsWith(P)).map((k) => k.slice(P.length)) }; },
};
