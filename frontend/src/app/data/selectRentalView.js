import { mapRoom } from '../../features/rooms/room.mapper.js';
import { mapProperty } from '../../features/properties/property.mapper.js';

export function selectRentalView(state, { billingMonth, drafts, user, testMode }) {
    const extractDocUrl = (docs, type) => {
      if (!Array.isArray(docs)) return '';
      const found = docs.find(d => String(d?.docType || d?.doc_type || '').toUpperCase() === type);
      return found?.fileUrl || found?.file_url || '';
    };
    const houses = state.boardingHouses.map(mapProperty);
    const rooms = state.rooms.map(r => mapRoom(r, houses, state.contracts, state.roomMembers));
    const contracts = state.contracts.map(c => ({ ...c, roomNumber: rooms.find(r => r.id === c.roomId)?.number, tenantName: state.tenants.find(t => t.id === c.tenantId)?.fullName, houseCode: rooms.find(r => r.id === c.roomId)?.houseCode }));
    const tenants = state.tenants.map(t => {
      const memberContracts = state.roomMembers.filter(m => m.tenantId === t.id).map(m => m.contractId);
      const allTenantContracts = contracts.filter(c => c.tenantId === t.id || memberContracts.includes(c.id));
      const active = contracts.filter(c => c.status === 'ACTIVE' && (c.tenantId === t.id || state.roomMembers.some(m => m.tenantId === t.id && m.contractId === c.id && m.status !== 'MOVED_OUT')));
      const past = allTenantContracts.filter(c => !active.some(a => a.id === c.id)).sort((a, b) => Number(b.id) - Number(a.id));
      const primaryRoom = rooms.find(r => r.id === active[0]?.roomId);
      const lastPastRoom = rooms.find(r => r.id === past[0]?.roomId);
      const activeHouseCodes = [...new Set(active.map(c => rooms.find(rm => rm.id === c.roomId)?.houseCode).filter(Boolean))];
      const houseCodes = [...new Set(allTenantContracts.map(c => rooms.find(rm => rm.id === c.roomId)?.houseCode).filter(Boolean))];
      const docs = Array.isArray(t.documents) ? t.documents : [];
      return {
        ...t,
        documents: docs,
        cccdFrontUrl: t.cccdFrontUrl || extractDocUrl(docs, 'CCCD_FRONT'),
        cccdBackUrl: t.cccdBackUrl || extractDocUrl(docs, 'CCCD_BACK'),
        name: t.fullName,
        cccd: t.identityCard,
        roomId: primaryRoom?.id || null,
        room: primaryRoom?.number || null,
        rooms: active.map(c => c.roomNumber).filter(Boolean),
        activeContractIds: active.map(c => c.id),
        houseCode: primaryRoom?.houseCode || lastPastRoom?.houseCode || null,
        house: primaryRoom?.house || lastPastRoom?.house || null,
        houseCodes,
        activeHouseCodes,
        previousRoom: !primaryRoom ? (lastPastRoom?.number || t.previousRoom || null) : t.previousRoom,
        previousHouseCode: lastPastRoom?.houseCode || null,
        contractStart: active[0]?.startDate || past[0]?.startDate,
        contractEnd: active[0]?.endDate || past[0]?.endDate,
        deposit: Number(active[0]?.depositAmount ?? past[0]?.depositAmount ?? 0),
      };
    });
    const allInvoices = state.invoices.map(i => {
      const r = rooms.find(r => r.id === i.roomId);
      const t = tenants.find(t => t.id === i.tenantId);
      const monthStr = `${i.year}-${String(i.month).padStart(2, '0')}`;
      const roomReadings = (state.readings || []).filter(m => m.roomId === i.roomId && m.readingDate?.startsWith(monthStr)).sort((a, b) => b.id - a.id);
      const elecRec = roomReadings.find(m => m.meterType === 'ELECTRICITY');
      const waterRec = roomReadings.find(m => m.meterType === 'WATER');
      const electricUsage = elecRec ? Math.max(0, Number(elecRec.newReading || 0) - Number(elecRec.oldReading || 0)) : 0;
      const waterUsage = waterRec ? Math.max(0, Number(waterRec.newReading || 0) - Number(waterRec.oldReading || 0)) : 0;
      return {
        ...i,
        code: i.invoiceCode || `HD-${i.year}${String(i.month).padStart(2, '0')}-${String(i.id).padStart(2, '0')}`,
        room: r?.number,
        roomNumber: r?.number,
        house: r?.house,
        houseCode: r?.houseCode,
        tenant: t?.fullName,
        tenantName: t?.fullName,
        phone: t?.phone,
        month: `Tháng ${String(i.month).padStart(2, '0')}/${i.year}`,
        monthKey: monthStr,
        rent: Number(i.roomFee || 0),
        roomFee: Number(i.roomFee || 0),
        elec: Number(i.electricityFee || 0),
        electricityFee: Number(i.electricityFee || 0),
        electricFee: Number(i.electricityFee || 0),
        electricUsage,
        water: Number(i.waterFee || 0),
        waterFee: Number(i.waterFee || 0),
        waterUsage,
        service: Number(i.serviceFee || 0) + Number(i.internetFee || 0) + Number(i.parkingFee || 0),
        serviceFee: Number(i.serviceFee || 0) + Number(i.internetFee || 0) + Number(i.parkingFee || 0),
        total: Number(i.totalAmount || 0),
        totalAmount: Number(i.totalAmount || 0),
        paidByUserId: i.paidByUserId ?? null,
        paidByName: i.paidByName || null,
        paymentMethod: i.paymentMethod || null,
        transactionCode: i.transactionCode || null,
        paidAt: i.paidAt || null,
        sentToTenant: true,
        meterRecorded: true
      };
    });
    const invoices = allInvoices.filter(i => i.monthKey === billingMonth);
    const tickets = state.tickets.map(t => ({ ...t, room: rooms.find(r => r.id === t.roomId)?.number, houseCode: rooms.find(r => r.id === t.roomId)?.houseCode, tenant: tenants.find(x => x.id === t.tenantId)?.fullName, issue: t.description, date: t.requestedDate }));
    const enrich = rows => rows.map(row => ({ ...row, room: rooms.find(r => r.id === row.roomId)?.number, roomNumber: rooms.find(r => r.id === row.roomId)?.number, houseCode: rooms.find(r => r.id === row.roomId)?.houseCode, house: rooms.find(r => r.id === row.roomId)?.house, tenantName: tenants.find(t => t.id === row.tenantId)?.fullName }));
    const meters = rooms.map(r => {
      const roomReadings = state.readings
        .filter(m => m.roomId === r.id)
        .sort((a, b) => {
          const dateCmp = String(b.readingDate || '').localeCompare(String(a.readingDate || ''));
          return dateCmp !== 0 ? dateCmp : (Number(b.id || 0) - Number(a.id || 0));
        });
      const currentReadings = roomReadings.filter(m => m.readingDate?.startsWith(billingMonth));
      const priorReadings = roomReadings.filter(m => m.readingDate && m.readingDate.slice(0, 7) < billingMonth);
      const e = currentReadings.find(m => m.meterType === 'ELECTRICITY');
      const w = currentReadings.find(m => m.meterType === 'WATER');
      const prevE = priorReadings.find(m => m.meterType === 'ELECTRICITY');
      const prevW = priorReadings.find(m => m.meterType === 'WATER');
      const oldElec = e?.oldReading ?? prevE?.newReading ?? 0;
      const oldWater = w?.oldReading ?? prevW?.newReading ?? 0;
      const newElec = e?.newReading ?? oldElec;
      const newWater = w?.newReading ?? oldWater;
      return {
        ...r,
        id: r.id,
        roomId: r.id,
        room: r.number,
        tenant: tenants.find(t => t.room === r.number && t.houseCode === r.houseCode)?.fullName,
        oldElec,
        newElec,
        oldWater,
        newWater,
        elecPrice: Number(e?.unitPrice ?? prevE?.unitPrice ?? 3500),
        waterPrice: Number(w?.unitPrice ?? prevW?.unitPrice ?? 25000),
        recorded: !!e && !!w,
        paid: invoices.some(i => i.roomId === r.id && i.status === 'PAID'),
        ...drafts[r.id]
      };
    });
    return { ...state, allInvoices: allInvoices, landlordProfiles:state.landlordProfiles.map(p=>{ const matched = state.landlords.find(l=>String(l.id)===String(p.userId)); return {...p,username:p.userId===user?.id?user.username:matched?.username, landlordName: p.landlordName || p.fullName || matched?.fullName, landlordPhone: p.landlordPhone || p.phone || matched?.phone}; }), boardingHouses: houses, rooms, tenants, contracts, invoices, tickets, meters, roomMembers: enrich(state.roomMembers).map(m => {
      const matchedTenant = tenants.find(t => t.id === m.tenantId);
      const memberDocs = m.documents?.length ? m.documents : (matchedTenant?.documents || []);
      return {
        ...m,
        fullName: m.fullName || matchedTenant?.fullName,
        phone: m.phone || matchedTenant?.phone || '',
        email: m.email || matchedTenant?.email || '',
        cccd: m.cccd || matchedTenant?.cccd || '',
        hometown: m.hometown || matchedTenant?.hometown || '',
        address: m.address || matchedTenant?.address || '',
        permanentAddress: m.permanentAddress || matchedTenant?.address || matchedTenant?.hometown || '',
        documents: memberDocs,
        cccdFrontUrl: m.cccdFrontUrl || matchedTenant?.cccdFrontUrl || extractDocUrl(memberDocs, 'CCCD_FRONT'),
        cccdBackUrl: m.cccdBackUrl || matchedTenant?.cccdBackUrl || extractDocUrl(memberDocs, 'CCCD_BACK'),
        temporaryResidenceStatus: m.temporaryResidenceStatus || m.tempResidenceStatus,
      };
    }), roomRequests: state.roomRequests.map(q => ({ ...q, tenant: tenants.find(t => t.id === q.tenantId)?.fullName, tenantName: tenants.find(t => t.id === q.tenantId)?.fullName, successorName: tenants.find(t => t.id === q.successorTenantId)?.fullName, phone: tenants.find(t => t.id === q.tenantId)?.phone, houseCode: rooms.find(r => r.id === q.targetRoomId)?.houseCode, roomNumber: rooms.find(r => r.id === q.targetRoomId)?.number, targetRoom: rooms.find(r => r.id === q.targetRoomId)?.number, currentRoom: rooms.find(r => r.id === q.currentRoomId)?.number })), roommateRequestsV2: enrich(state.roommateRequestsV2), moveOutSettlements: enrich(state.moveOutSettlements), meterDisputes: enrich(state.meterDisputes), houseServiceConfigs: state.houseServiceConfigs.map(c => ({ ...c, houseCode: houses.find(h => h.id === c.boardingHouseId)?.code })), landlords: (testMode && user?.role !== 'ADMIN' ? [{...user,packageCode:'ENTERPRISE',status:'ACTIVE'}] : state.landlords).map(l => ({ ...l, isLocked: l.status === 'LOCKED' })) };
  
}
