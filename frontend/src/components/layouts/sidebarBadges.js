import { filterManagedProperties } from '../../features/properties/property.rules.js';
import { getPendingMaintenanceCount } from '../../features/maintenance/maintenance.queue.js';
import { isRentalRequest, tenantRoomRequests } from '../../features/rooms/room.rules.js';

const UNPAID_STATUSES = new Set(['UNPAID', 'OVERDUE', 'PENDING']);
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

const badge = (count, tone = 'purple') => (count > 0 ? { count, tone } : null);

function compactBadges(entries) {
  return Object.fromEntries(Object.entries(entries).filter(([, value]) => value && value.count > 0));
}

function getAdminBadges(data = {}) {
  const { boardingHouses = [], landlordProfiles = [], saasInvoices = [] } = data;
  const pendingKyc = landlordProfiles.filter(
    profile => profile.kycStatus === 'PENDING' || profile.status === 'PENDING'
  ).length;
  const pendingHouses = boardingHouses.filter(house => house.status === 'PENDING_APPROVAL').length;
  const unpaidSaas = saasInvoices.filter(invoice => UNPAID_STATUSES.has(invoice.status)).length;

  return compactBadges({
    '/admin/landlords': badge(pendingKyc, 'amber'),
    '/admin/houses': badge(pendingHouses, 'amber'),
    '/admin/saas-invoices': badge(unpaidSaas, 'rose'),
  });
}

function createStaffScopeMatcher({ boardingHouses = [], rooms = [] }, user) {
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
    request => ['PENDING', 'HOLDING', 'ROOMMATES_APPROVED'].includes(request.status) && belongsToStaff(request)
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

function getStaffBadges(data = {}, user) {
  const {
    boardingHouses = [],
    rooms = [],
    roomMembers = [],
    meters = [],
    invoices = [],
    saasInvoices = [],
    tickets = [],
    meterDisputes = [],
  } = data;

  const belongsToStaff = createStaffScopeMatcher({ boardingHouses, rooms }, user);
  const { totalPendingCount } = getStaffPendingRoomQueues(data, user);

  const pendingResidence = roomMembers.filter(
    member => member.status !== 'MOVED_OUT' && member.temporaryResidenceStatus !== 'REGISTERED' && belongsToStaff(member)
  ).length;

  const unrecordedMeters = meters.filter(
    meter => meter.status === 'OCCUPIED' && !meter.recorded && belongsToStaff(meter)
  ).length;

  const unpaidTenantInvoices = invoices.filter(
    invoice => (invoice.status === 'UNPAID' || invoice.status === 'OVERDUE') && belongsToStaff(invoice)
  ).length;

  const unpaidSaasInvoices = saasInvoices.filter(invoice => {
    if (!UNPAID_STATUSES.has(invoice.status)) return false;
    if (user?.isTestMode || invoice.landlordId == null || user?.id == null) return true;
    return sameId(invoice.landlordId, user.id) || sameId(invoice.userId, user.id);
  }).length;

  const pendingMaintenance = getPendingMaintenanceCount({
    tickets,
    meterDisputes,
    rooms,
    boardingHouses,
    user,
  });

  return compactBadges({
    '/rooms': badge(totalPendingCount, 'purple'),
    '/tenants': badge(pendingResidence, 'amber'),
    '/meters': badge(unrecordedMeters, 'amber'),
    '/invoices/tenant': badge(unpaidTenantInvoices, 'rose'),
    '/invoices/saas': badge(unpaidSaasInvoices, 'rose'),
    '/maintenance': badge(pendingMaintenance, 'rose'),
  });
}

function getTenantBadges(data = {}, user, residency = {}) {
  const {
    contracts = [],
    roomRequests = [],
    allInvoices = [],
    invoices = [],
    tickets = [],
    meterDisputes = [],
  } = data;

  const currentTenant = residency?.currentTenant || null;
  const tenantId = currentTenant?.id;
  const activeContracts = residency?.activeContracts || [];
  const activeRoomIds = new Set(activeContracts.map(c => c.roomId).filter(v => v != null).map(String));
  const activeRoomNumbers = new Set(activeContracts.map(c => c.roomNumber).filter(Boolean));
  const userFullName = (user?.fullName || currentTenant?.fullName || '').toLowerCase().trim();

  const isOwnRecord = item => (
    (tenantId != null && sameId(item.tenantId, tenantId))
    || (item.roomId != null && activeRoomIds.has(String(item.roomId)))
    || (item.room && activeRoomNumbers.has(item.room))
  );

  const pendingContracts = contracts.filter(
    contract => tenantId != null
      && sameId(contract.tenantId, tenantId)
      && (contract.status === 'PENDING_SIGN' || contract.status === 'PENDING_DEPOSIT')
  ).length;

  const pendingRoommateVotes = roomRequests.filter(request => {
    if (request.status !== 'WAITING_ROOMMATES') return false;
    const targetRoom = request.targetRoom || request.currentRoom;
    const inMyRoom = (request.targetRoomId != null && activeRoomIds.has(String(request.targetRoomId)))
      || (targetRoom && activeRoomNumbers.has(targetRoom));
    if (!inMyRoom) return false;
    const voted = (request.roommateVotes || []).some(
      vote => (user?.id != null && sameId(vote.userId, user.id))
        || (userFullName && vote.name?.toLowerCase().trim() === userFullName)
    );
    return !voted;
  }).length;

  const pendingRentals = tenantRoomRequests(roomRequests, tenantId).filter(
    request => isRentalRequest(request) && (request.status === 'PENDING' || request.status === 'HOLDING')
  ).length;

  const pendingDisputes = meterDisputes.filter(
    dispute => dispute.status === 'PENDING' && isOwnRecord(dispute)
  ).length;

  const invoiceSource = allInvoices.length > 0 ? allInvoices : invoices;
  const unpaidInvoices = invoiceSource.filter(
    invoice => (invoice.status === 'UNPAID' || invoice.status === 'OVERDUE')
      && (tenantId != null ? sameId(invoice.tenantId, tenantId) : isOwnRecord(invoice))
  ).length;

  const openTickets = tickets.filter(
    ticket => (ticket.status === 'PENDING' || ticket.status === 'IN_PROGRESS') && isOwnRecord(ticket)
  ).length;

  return compactBadges({
    '/': badge(pendingContracts + pendingRoommateVotes, 'purple'),
    '/rooms': badge(pendingRentals, 'amber'),
    '/meters': badge(pendingDisputes, 'amber'),
    '/invoices': badge(unpaidInvoices, 'rose'),
    '/maintenance': badge(openTickets, 'amber'),
  });
}

export function getSidebarBadges({ role, user, data = {}, residency = {} } = {}) {
  if (role === 'ADMIN') return getAdminBadges(data);
  if (role === 'STAFF') return getStaffBadges(data, user);
  return getTenantBadges(data, user, residency);
}
