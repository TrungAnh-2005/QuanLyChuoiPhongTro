// Commands consume current state through the app's composition boundary.
export function createMetersCommands({ api, billingMonth, create, find, patch, refreshData, room, setDrafts, setMonth, tenantId, view }) {
  return {
unlockMeterReading: id => setDrafts(prev => ({...prev,[id]:{...prev[id],recorded:false}})),
switchBillingMonth: (month) => { setDrafts({}); setMonth(month); },
updateMeterReading: (id, field, value) => setDrafts(prev => ({ ...prev, [id]: { ...prev[id], [field]: typeof value === 'string' ? value : Number(value) } })),
saveMeterReading: async id => {
      const m = find(view.meters,id);
      const newElec = Number(m.newElec || 0);
      const newWater = Number(m.newWater || 0);
      const oldElec = Number(m.oldElec || 0);
      const oldWater = Number(m.oldWater || 0);
      for (const [meterType, newReading, unitPrice] of [['ELECTRICITY',newElec,m.elecPrice],['WATER',newWater,m.waterPrice]]) await api.post('/meters/readings', { roomId: m.roomId, meterType, newReading, unitPrice, readingDate: `${billingMonth}-01` });
      const contract=view.contracts.find(c=>c.roomId===m.roomId && c.status==='ACTIVE');
      const invoice=view.invoices.find(i=>i.roomId===m.roomId);
      if(invoice && invoice.status!=='PAID') await api.put(`/invoices/${invoice.id}/meter-fees`,{electricityFee:Math.max(0,newElec-oldElec)*m.elecPrice,waterFee:Math.max(0,newWater-oldWater)*m.waterPrice});
      else if(contract && !invoice) await api.post('/invoices/generate-monthly',{contractId:contract.id,month:Number(billingMonth.slice(5)),year:Number(billingMonth.slice(0,4))});
      setDrafts(prev => { const next = {...prev}; delete next[id]; return next; }); await refreshData(); return { success: true };
    },
submitMeterDispute: input => create('meterDisputes',{roomId:input.roomId || room(input.room || input.roomNumber).id,tenantId:tenantId(input),recordedPeriod:input.recordedPeriod || billingMonth,meterType:input.meterType,systemReading:input.systemReading == null ? null : Number(input.systemReading),reportedReading:Number(input.reportedReading),note:input.note || input.reason,imageUrl:input.imageUrl}),
resolveMeterDispute: (id, status = 'RESOLVED', note = '', adjustedReading = null) =>
  patch('meterDisputes', id, {
    status,
    resolutionNotes: note,
    ...(adjustedReading != null && adjustedReading !== '' ? { adjustedReading: Number(adjustedReading) } : {}),
  }),
confirmMeterPeriod: async ({ roomId, period, tenantId: explicitTenantId }) => {
      await api.post(`/meters/rooms/${roomId}/confirm`, {
        period,
        tenantId: explicitTenantId ?? tenantId({}),
      });
      await refreshData();
      return { success: true };
    }
};
}
