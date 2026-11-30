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
