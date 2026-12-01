import api from '../../../shared/api/client';

const path = '/payments/wallet';

export const getTenantWallet = signal => api.get(path, { signal });
export const createWalletTopUp = amount => api.post(`${path}/top-ups`, { amount });
export const checkWalletTopUp = id => api.post(`${path}/top-ups/${id}/check`);
