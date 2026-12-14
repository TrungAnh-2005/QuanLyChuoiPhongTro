const statusPriority = {
  PENDING: 0,
  IN_PROGRESS: 1,
  RESOLVED: 2,
  COMPLETED: 2,
  REJECTED: 3,
  CANCELLED: 3,
};

const getRequestTime = request => {
  const value = request.date || request.requestedDate || request.createdAt || request.recordedPeriod;
  if (!value) return Number.NEGATIVE_INFINITY;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
};

export function sortMaintenanceRequests(requests = []) {
  return [...requests].sort((left, right) => {
    const priorityDifference = (statusPriority[left.status] ?? 4) - (statusPriority[right.status] ?? 4);
    if (priorityDifference !== 0) return priorityDifference;
    return getRequestTime(right) - getRequestTime(left);
  });
}

const sameId = (left, right) => left != null && right != null && String(left) === String(right);

export function formatReportDate(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildMaintenanceItems({
  tickets = [],
  meterDisputes = [],
  rooms = [],
  boardingHouses = [],
  tenants = [],
  defaultReporter = 'Khách thuê',
} = {}) {
  const findHouse = (roomObj, houseCode) =>
    boardingHouses.find(
      (h) => sameId(h.id, roomObj?.boardingHouseId) || (h.code && h.code === (houseCode || roomObj?.houseCode))
    );

  const maintenanceRows = tickets.map((t) => {
    const roomObj = rooms.find((r) => sameId(r.id, t.roomId) || r.number === t.room);
    const houseObj = findHouse(roomObj, t.houseCode);
    return {
      ...t,
      rowId: `ticket-${t.id}`,
      sourceType: 'MAINTENANCE',
      resolvedRoom: t.room || roomObj?.number || (t.roomId ? `Phòng #${t.roomId}` : 'Khu vực chung'),
      resolvedHouseName: houseObj?.name || roomObj?.house || t.houseCode || 'Chưa xác định cơ sở',
      resolvedAddress: houseObj?.address || '',
      resolvedReporter: t.tenant || (t.blocksRental ? 'Quản lý cơ sở (Bảo trì phòng trống)' : defaultReporter),
      resolvedTechnician: t.assignedTo || t.technicianName || '',
      resolvedTechPhone: t.technicianPhone || t.note || '',
      resolvedDate: t.date || t.requestedDate || t.createdAt,
      ticketCode: t.ticketCode || `#${t.id}`,
    };
  });

  const disputeRows = meterDisputes.map((d) => {
    const roomObj = rooms.find((r) => sameId(r.id, d.roomId));
    const houseCode = d.houseCode || roomObj?.houseCode;
    const houseObj = findHouse(roomObj, houseCode);
    const tenantObj = tenants.find((t) => sameId(t.id, d.tenantId));
    const meterLabel = d.meterType === 'ELECTRICITY' ? 'điện' : 'nước';
    return {
      ...d,
      id: `meter-dispute-${d.id}`,
      rowId: `dispute-${d.id}`,
      disputeId: d.id,
      sourceType: 'METER_DISPUTE',
      category: d.meterType,
      title: `Khiếu nại chỉ số ${meterLabel} kỳ ${d.recordedPeriod || ''}`.trim(),
      issue: d.note || `Khách thuê phản ánh chỉ số ${meterLabel}.`,
      priority: 'MEDIUM',
      resolvedRoom: d.room || d.roomNumber || roomObj?.number || `Phòng #${d.roomId}`,
      resolvedHouseName: houseObj?.name || roomObj?.house || houseCode || 'Chưa xác định cơ sở',
      resolvedAddress: houseObj?.address || '',
      resolvedReporter: d.tenantName || d.fullName || tenantObj?.fullName || tenantObj?.name || defaultReporter,
      resolvedDate: d.createdAt || d.createdDate || d.recordedPeriod,
      ticketCode: `KN-${d.id}`,
      houseCode,
    };
  });

  return sortMaintenanceRequests([...maintenanceRows, ...disputeRows]);
}

function getManageableHouseCodes(user, boardingHouses = []) {
  if (user?.isTestMode) return boardingHouses.map(house => house.code).filter(Boolean);
  const username = (user?.username || '').toLowerCase();
  return boardingHouses
    .filter(house => {
      const createdBy = (house.createdBy || '').toLowerCase();
      const managerUsername = (house.managerUsername || '').toLowerCase();
      return (createdBy && createdBy === username)
        || (managerUsername && managerUsername === username)
        || (user?.houseCode && house.code === user.houseCode);
    })
    .map(house => house.code)
    .filter(Boolean);
}

export function getPendingMaintenanceCount({
  tickets = [],
  meterDisputes = [],
  rooms = [],
  boardingHouses = [],
  user,
} = {}) {
  const houseCodes = getManageableHouseCodes(user, boardingHouses);
  if (!houseCodes.length) return 0;

  const belongsToStaff = request => {
    if (request.houseCode && houseCodes.includes(request.houseCode)) return true;
    const room = rooms.find(item => String(item.id) === String(request.roomId) || item.number === request.room);
    if (room?.houseCode && houseCodes.includes(room.houseCode)) return true;
    return Boolean(request.room?.startsWith('P.') && houseCodes.includes('CS-01'));
  };

  return tickets.filter(request => request.status === 'PENDING' && belongsToStaff(request)).length
    + meterDisputes.filter(request => request.status === 'PENDING' && belongsToStaff(request)).length;
}
