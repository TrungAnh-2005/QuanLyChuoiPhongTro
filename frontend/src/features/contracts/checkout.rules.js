export const CLOSED_CHECKOUT_STATUSES = new Set(['REJECTED', 'CANCELLED', 'COMPLETED', 'SETTLED']);

const sameId = (left, right) => left != null && right != null && String(left) === String(right);

/**
 * Locate an open checkout/return request scoped strictly to the given contract/room ID
 * when IDs are present, falling back to roomNumber only for legacy ID-less records.
 */
export function findPendingCheckoutRequest(roomRequests = [], { contractId = null, roomId = null, roomNumber = null } = {}) {
  if (!Array.isArray(roomRequests) || (contractId == null && roomId == null && !roomNumber)) {
    return null;
  }
  return roomRequests.find((req) => {
    if (!req || (req.type !== 'CHECKOUT' && req.type !== 'RETURN')) return false;
    if (CLOSED_CHECKOUT_STATUSES.has(req.status)) return false;

    if (contractId != null && req.contractId != null) {
      return sameId(req.contractId, contractId);
    }
    if (roomId != null && req.targetRoomId != null) {
      return sameId(req.targetRoomId, roomId);
    }
    const reqRoom = req.targetRoom || req.currentRoom;
    return Boolean(roomNumber && reqRoom && reqRoom === roomNumber);
  }) || null;
}
