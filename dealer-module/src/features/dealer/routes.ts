export const DEALER_BASE = '/dealer';
export const paths = {
  login: `${DEALER_BASE}/login`,
  register: `${DEALER_BASE}/register`,
  dashboard: `${DEALER_BASE}/dashboard`,
  pools: `${DEALER_BASE}/pools`,
  pool: (id: string) => `${DEALER_BASE}/pools/${id}`,
  bids: `${DEALER_BASE}/bids`,
  verify: `${DEALER_BASE}/verify`,
  offer: (id: string) => `${DEALER_BASE}/offers/${id}`,
  purchase: (id: string) => `${DEALER_BASE}/offers/${id}/purchase`,
  confirmed: (id: string) => `${DEALER_BASE}/offers/${id}/confirmed`,
};
