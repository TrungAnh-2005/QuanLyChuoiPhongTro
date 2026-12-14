import { filterManagedProperties } from '../properties/property.rules.js';

export const sameId = (a, b) => a != null && b != null && String(a) === String(b);

export function createStaffScopeMatcher({ boardingHouses = [], rooms = [] }, user) {
  if (user?.role === 'ADMIN') return () => true;
  const managedHouses = filterManagedProperties(boardingHouses, user);
  const houseCodes = new Set(managedHouses.map(house => house.code).filter(Boolean));
  if (houseCodes.size === 0) return () => false;

  return item => {
    if (item.houseCode && houseCodes.has(item.houseCode)) return true;
    const roomId = item.roomId ?? item.targetRoomId;
    const roomNumber = item.room ?? item.roomNumber ?? item.targetRoom ?? item.currentRoom;
    const matchedRoom = rooms.find(
      room => (roomId != null && sameId(room.id, roomId)) || (roomNumber && room.number === roomNumber)
    );
    return Boolean(matchedRoom?.houseCode && houseCodes.has(matchedRoom.houseCode));
  };
}

export function getStaffPendingRoomQueues(data = {}, user) {
  const {
    boardingHouses = [],
    rooms = [],
    roomRequests = [],
    roommateRequestsV2 = [],
    moveOutSettlements = [],
  } = data;

  const belongsToStaff = createStaffScopeMatcher({ boardingHouses, rooms }, user);

  const pendingRoomRequests = roomRequests.filter(
    request => request.type !== 'CONTRACT_TRANSFER'
      && ['PENDING', 'HOLDING', 'ROOMMATES_APPROVED'].includes(request.status)
      && belongsToStaff(request)
  );
  const pendingRoommates = roommateRequestsV2.filter(
    request => request.status === 'PENDING' && belongsToStaff(request)
  );
  const pendingSettlements = moveOutSettlements.filter(
    settlement => settlement.refundStatus !== 'COMPLETED' && settlement.status !== 'COMPLETED' && belongsToStaff(settlement)
  );

  return {
    pendingRoomRequests,
    pendingRoommates,
    pendingSettlements,
    totalPendingCount: pendingRoomRequests.length + pendingRoommates.length + pendingSettlements.length,
  };
}
