import api from '../../../shared/api/client';

const path = '/payments/wallet';

export const getTenantWallet = signal => api.get(path, { signal });
export const createWalletTopUp = (amount, method = 'SEPAY') => api.post(`${path}/top-ups`, { amount, method });
export const checkWalletTopUp = id => api.post(`${path}/top-ups/${id}/check`);
export const payWithTenantWallet = ({ invoiceId, amount, invoiceType = 'ROOM', invoiceCode = '', payerName = '' }) =>
  api.post(`${path}/pay`, { invoiceId, amount, invoiceType, invoiceCode, payerName });
