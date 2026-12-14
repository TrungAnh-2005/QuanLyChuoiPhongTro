// Commands consume current state through the app's composition boundary.
export function createInvoicesCommands({ find, request, room, user, view }) {
  return {
addMaintenanceFeeToInvoice: (number,amount) => request('post',`/invoices/${view.invoices.find(i=>i.roomId===room(number).id && i.status!=='PAID')?.id}/maintenance-fee`,{amount:Number(amount)}),
    payInvoice: (id, method = 'CASH') => {
      const invoice = find(view.allInvoices || view.invoices, typeof id === 'object' ? id?.id : id, 'hóa đơn');
      const paidByName = user?.role === 'TENANT'
        ? (user?.fullName || user?.username || '')
        : (user?.fullName ? `Thu tiền mặt (${user.fullName})` : 'Quản lý thu tiền mặt');
      return request('post', `/invoices/${invoice.id}/confirm-payment`, {
        paymentMethod: method,
        paidByUserId: user?.id,
        paidByName
      });
    },
    notifyUnpaidInvoices: (invoiceIds) => request('post', '/invoices/notify-unpaid', { invoiceIds }),
    resetRoomPaymentStatus: (target) => {
      const list = view.allInvoices || view.invoices || [];
      let invoice = null;
      if (typeof target === 'object' && target?.id != null) {
        invoice = find(list, target.id, 'hóa đơn');
      } else {
        let targetRoom = null;
        try {
          targetRoom = room(target);
        } catch {
          targetRoom = null;
        }
        if (targetRoom) {
          invoice = list.find(i => i.roomId === targetRoom.id && i.status === 'PAID')
            || list.find(i => i.roomId === targetRoom.id);
        }
        if (!invoice) {
          invoice = find(list, target, 'hóa đơn');
        }
      }
      return request('post', `/invoices/${invoice.id}/reopen`, {});
    },
};
}
