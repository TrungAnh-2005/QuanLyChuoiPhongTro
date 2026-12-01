// Commands consume current state through the app's composition boundary.
export function createInvoicesCommands({ find, request, room, view }) {
  return {
addMaintenanceFeeToInvoice: (number,amount) => request('post',`/invoices/${view.invoices.find(i=>i.roomId===room(number).id && i.status!=='PAID')?.id}/maintenance-fee`,{amount:Number(amount)}),
    payInvoice: (id, method = 'CASH') => {
      const invoice = find(view.allInvoices || view.invoices, typeof id === 'object' ? id?.id : id, 'hóa đơn');
      return request('post', `/invoices/${invoice.id}/confirm-payment`, { paymentMethod: method });
    },
};
}
