import api from '../../../shared/api/client';
export const SEPAY_PORTAL_URL = 'https://my.sepay.vn';
export const getSePayConfig = () => ({configuredOnServer:true,accountNumber:import.meta.env.VITE_BANK_ACCOUNT || '',bank:import.meta.env.VITE_BANK_CODE || '',accountName:import.meta.env.VITE_BANK_ACCOUNT_NAME || '',autoCheckInterval:10000});
export const saveSePayConfig = config => api.put('/auth/integrations/sepay',config);
export const syncBankAccountsFromSePay = () => api.get('/payments/sepay/accounts');
export const generateSePayQrUrl = ({accountNumber,bank,amount,description,content}) => `https://qr.sepay.vn/img?${new URLSearchParams({acc:accountNumber,bank,amount,des:description || content || '',template:'compact'})}`;
export async function checkSePayTransaction({invoiceId, invoiceType}) { const res=await api.get('/payments/sepay/check',{params:{invoiceId, ...(invoiceType ? { invoiceType } : {})}}); return {...res,success:!!res.transaction}; }
