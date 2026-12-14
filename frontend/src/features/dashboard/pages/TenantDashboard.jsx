import HoldDepositDetails from '../../../components/rooms/HoldDepositDetails.jsx';
import { tenantRoomRequests, isRentalRequest, depositProgress } from '../../rooms/room.rules.js';
import { findPendingCheckoutRequest } from '../../contracts/checkout.rules.js';
import { useTenantResidency } from '../../tenants/useTenantResidency';
import { useReservationRefresh } from '../../rooms/useReservationRefresh.js';
import LeaveRoomModal from '../../../components/dashboard/LeaveRoomModal.jsx';
import CheckoutRequestModal from '../../../components/dashboard/CheckoutRequestModal.jsx';
import TenantRequestHistoryModal from '../../../components/dashboard/TenantRequestHistoryModal.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, Users, Receipt, CheckCircle2, Clock, CreditCard, Wrench, ShieldCheck, X, LogOut, UserPlus, FileText, Sparkles, ChevronRight, Shield, ArrowRight } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../../shared/data/RentalDataContext';

function getRoomImage(room) {
  if (room?.image) return room.image;
  const floor = parseInt(room?.floor?.replace(/\D/g, '') || '1', 10);
  const amenities = Array.isArray(room?.amenities) ? room.amenities : [];
  if (floor >= 5 || amenities.some(a => typeof a === 'string' && (a.toLowerCase().includes('ban công') || a.toLowerCase().includes('penthouse') || a.toLowerCase().includes('sân phơi')))) {
    return '/assets/images/room_suite_3.jpg';
  }
  if (floor >= 3 || amenities.some(a => typeof a === 'string' && (a.toLowerCase().includes('máy giặt') || a.toLowerCase().includes('tủ lạnh')))) {
    return '/assets/images/room_duplex_2.jpg';
  }
  return '/assets/images/room_studio_1.jpg';
}

import ResidentContractModal from '../../../components/contracts/ResidentContractModal';
import RoommateRequestModal from '../../../components/contracts/RoommateRequestModal';
import PaymentModal from '../../../components/payments/PaymentModal';

export default function UserDashboard() {
  const { user } = useAuth();
  const { currentTenant: linkedTenant, activeContracts } = useTenantResidency();
  const {
    invoices = [],
    allInvoices = [],
    payInvoice,
    rooms = [],
    tenants = [],
    contracts = [],
    roomRequests = [],
    roomMembers = [],
    resetRoomPaymentStatus,
    signContractElectronically,
    leaveRoom,
    respondContractTransfer,
    cancelContractTransfer,
    forceCheckoutRoom,
    submitCheckoutRequest,
    voteRoommateRequest,
    updateTenantRoomRequest,
    deleteTenantRoomRequest,
    refreshData
  } = useData();

  // Modals state for Tenant
  const [showContractModal, setShowContractModal] = useState(false);
  const [showRoommateModal, setShowRoommateModal] = useState(false);
  const [showRequestHistoryModal, setShowRequestHistoryModal] = useState(false);
  const [payingInvoice, setPayingInvoice] = useState(null);
  const [paySuccessToast, setPaySuccessToast] = useState(null);

  // Modal Rời phòng & Trả phòng dành cho Cổng Khách Thuê
  const [leaveModal, setLeaveModal] = useState(null);
  const [leaveReason, setLeaveReason] = useState('');
  const [agreedForfeitLeave, setAgreedForfeitLeave] = useState(false);
  const [leaveSuccess, setLeaveSuccess] = useState(false);
  const [leaveSuccessMode, setLeaveSuccessMode] = useState('LEFT');
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [transferBusyId, setTransferBusyId] = useState(null);
  const [transferDeclineReason, setTransferDeclineReason] = useState('');
  const leaveInFlight = useRef(false);

  const [checkoutModal, setCheckoutModal] = useState(null);
  const [checkoutReason, setCheckoutReason] = useState('');
  const [agreedForfeitDeposit, setAgreedForfeitDeposit] = useState(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  // Trạng thái chuyển giao Hợp đồng khi Người đại diện rời phòng
  const [selectedSuccessor, setSelectedSuccessor] = useState('');

  // Thông tin nhận lại cọc khi trả phòng đúng hạn kết thúc HĐ
  const [refundBank, setRefundBank] = useState('Vietcombank');
  const [refundAccountNumber, setRefundAccountNumber] = useState('');
  const [refundAccountName, setRefundAccountName] = useState('');

  // Tìm hợp đồng của khách thuê
  const myTenant = linkedTenant;

  const myContract = useMemo(() => {
    if (!myTenant) return null;
    const mine = contracts.filter(c => c.tenantId === myTenant.id || roomMembers.some(m =>
      m.contractId === c.id && m.tenantId === myTenant.id && m.status === 'ACTIVE'
    ));
    return mine.find(c => c.status === 'PENDING_DEPOSIT' || c.status === 'PENDING_SIGN')
      || mine.find(c => c.status === 'ACTIVE') || null;
  }, [contracts, roomMembers, myTenant]);

  // Kiểm tra hợp đồng đang chờ nộp cọc hoặc chờ ký:
  const isContractPending = Boolean(
    myContract &&
    myContract.status !== 'ACTIVE' &&
    myContract.status !== 'CANCELLED' && (
      myContract.status === 'PENDING_DEPOSIT' ||
      myContract.status === 'PENDING_SIGN'
    ) &&
    (!myContract.depositPaid || !myContract.signedElectronically)
  );

  // Đơn đăng ký thuê phòng đang chờ Quản lý duyệt hồ sơ
  const myPendingRentalRequest = tenantRoomRequests(roomRequests, myTenant?.id).find(request => isRentalRequest(request) && ['HOLDING', 'PENDING'].includes(request.status));
  useReservationRefresh(myPendingRentalRequest?.status === 'HOLDING');
  const [payingDeposit, setPayingDeposit] = useState(null);
  const openDepositPayment = useCallback((hold) => {
    if (!hold) return;
    const roomObj = rooms.find(r => String(r.id) === String(hold.targetRoomId));
    const roomLabel = hold.roomNumber || roomObj?.number || hold.targetRoom || hold.targetRoomId;
    const { remaining } = depositProgress(hold);
    if (remaining <= 0) return;
    setPayingDeposit({
      id: hold.id,
      isDeposit: true,
      type: 'DEPOSIT',
      code: `DATCOC${hold.id}`,
      room: `Phòng ${roomLabel}`,
      tenant: myTenant?.fullName || user?.fullName || 'Khách thuê',
      total: remaining,
    });
  }, [rooms, myTenant, user]);
  const autoOpenedHoldIdRef = useRef(null);
  const prevHoldApprovedRef = useRef(null);
  useEffect(() => {
    const approved = Boolean(myPendingRentalRequest?.status === 'HOLDING' && myPendingRentalRequest?.depositApproved && depositProgress(myPendingRentalRequest).remaining > 0);
    if (prevHoldApprovedRef.current === false && approved && autoOpenedHoldIdRef.current !== myPendingRentalRequest.id) {
      autoOpenedHoldIdRef.current = myPendingRentalRequest.id;
      openDepositPayment(myPendingRentalRequest);
    }
    prevHoldApprovedRef.current = approved;
  }, [myPendingRentalRequest, openDepositPayment]);

  const myRentalContract = activeContracts[0];

  const myRoomNumber = isContractPending ? null : myRentalContract?.roomNumber || null;
  const isRepresentative = Boolean(myRentalContract && myRentalContract.tenantId === myTenant?.id);

  const openLeave = useCallback(roomNumber => {
    setLeaveModal(roomNumber);
    setAgreedForfeitLeave(false);
    setLeaveReason('');
    setSelectedSuccessor('');
    setLeaveSuccess(false);
    setLeaveSuccessMode('LEFT');
    setLeaveError('');
  }, []);

  const pendingCheckoutRequest = useMemo(() => {
    if (!myRentalContract && !myRoomNumber) return null;
    return findPendingCheckoutRequest(roomRequests, {
      contractId: myRentalContract?.id ?? null,
      roomId: myRentalContract?.roomId ?? null,
      roomNumber: myRoomNumber,
    });
  }, [roomRequests, myRentalContract, myRoomNumber]);

  const hasPendingCheckoutRequest = Boolean(pendingCheckoutRequest);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action === 'checkout' && myRoomNumber) {
      if (isRepresentative) {
        if (hasPendingCheckoutRequest) return;
        setCheckoutModal(myRoomNumber);
        setAgreedForfeitDeposit(false);
        setCheckoutReason('');
        setCheckoutSuccess(false);
      } else {
        openLeave(myRoomNumber);
      }
    } else if (action === 'leave' && myRoomNumber) {
      openLeave(myRoomNumber);
    }
  }, [myRoomNumber, isRepresentative, hasPendingCheckoutRequest, openLeave]);

  const selectedCheckoutRoomObj = useMemo(() => {
    if (!checkoutModal) return null;
    const num = typeof checkoutModal === 'string' ? checkoutModal : checkoutModal?.number;
    return rooms.find(r => r.id === myRentalContract?.roomId && r.number === num);
  }, [checkoutModal, rooms, myRentalContract]);

  const unpaidInvoicesForLeave = useMemo(() => {
    if (!myRentalContract?.roomId && !myRentalContract?.id) return [];
    return (allInvoices || []).filter(inv =>
      (inv.roomId === myRentalContract?.roomId || (myRentalContract?.id != null && inv.contractId === myRentalContract.id))
      && inv.status !== 'PAID' && inv.status !== 'CANCELLED'
    );
  }, [allInvoices, myRentalContract]);

  const hasUnpaidBillsForLeave = unpaidInvoicesForLeave.length > 0;
  const totalUnpaidForLeave = unpaidInvoicesForLeave.reduce((sum, inv) => sum + (Number(inv.totalAmount ?? inv.total) || 0), 0);

  const hasUnpaidBillsForCheckout = hasUnpaidBillsForLeave;

  const myActiveContract = myRentalContract || myContract;

  const isContractExpired = useMemo(() => {
    const value = myActiveContract?.endDate;
    if (!value) return false;
    const iso = value.includes('/') ? value.split('/').reverse().join('-') : value.slice(0, 10);
    const end = new Date(`${iso}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return !Number.isNaN(end.getTime()) && end <= today;
  }, [myActiveContract]);

  const otherRoommates = useMemo(() => (roomMembers || []).filter(m =>
    m.contractId === myRentalContract?.id && m.roomId === myRentalContract?.roomId
    && m.status === 'ACTIVE' && m.tenantId !== myTenant?.id
  ), [roomMembers, myRentalContract, myTenant]);

  const isCheckoutRoomMulti = otherRoommates.length > 0 || (selectedCheckoutRoomObj?.occupants || 1) > 1;

  const contractTransferRequests = useMemo(() => {
    if (!myRentalContract?.id) return [];
    return (roomRequests || []).filter(
      req => req.type === 'CONTRACT_TRANSFER' && String(req.contractId) === String(myRentalContract.id)
    );
  }, [roomRequests, myRentalContract]);

  const incomingTransferRequest = useMemo(() => {
    if (!myTenant?.id) return null;
    return contractTransferRequests.find(
      req => req.status === 'PENDING' && String(req.successorTenantId) === String(myTenant.id)
    ) || null;
  }, [contractTransferRequests, myTenant]);

  const outgoingPendingTransfer = useMemo(() => {
    if (!isRepresentative || !myTenant?.id) return null;
    return contractTransferRequests.find(
      req => req.status === 'PENDING' && String(req.tenantId) === String(myTenant.id)
    ) || null;
  }, [contractTransferRequests, isRepresentative, myTenant]);

  const rejectedSuccessorIds = useMemo(() => {
    return new Set(
      contractTransferRequests
        .filter(req => req.status === 'REJECTED' && req.successorTenantId != null)
        .map(req => String(req.successorTenantId))
    );
  }, [contractTransferRequests]);

  const allRoommatesRejected = Boolean(
    isRepresentative
    && otherRoommates.length > 0
    && otherRoommates.every(m => m.tenantId != null && rejectedSuccessorIds.has(String(m.tenantId)))
  );

  const pendingRoommateRequests = useMemo(() => {
    if (!myRoomNumber || !myRentalContract?.roomId) return [];
    const uid = user?.id;
    const uName = (user?.fullName || '').toLowerCase().trim();
    return (roomRequests || []).filter((req) => {
      if (
        (req.type === 'CHECKOUT' || req.type === 'RETURN')
        && myTenant?.id != null
        && String(req.tenantId) === String(myTenant.id)
      ) {
        return false;
      }
      const sameRoom = req.targetRoomId != null
        ? String(req.targetRoomId) === String(myRentalContract.roomId)
        : Boolean(req.targetRoom && req.targetRoom === myRoomNumber);
      const isWaiting = req.status === 'WAITING_ROOMMATES';
      const hasNotVoted = !(req.roommateVotes || []).some((v) =>
        (uid != null && v.userId != null && String(v.userId) === String(uid))
        || (v.voter && (v.voter || '').toLowerCase().trim() === uName)
      );
      return sameRoom && isWaiting && hasNotVoted;
    });
  }, [myRoomNumber, myRentalContract?.roomId, myTenant?.id, roomRequests, user]);

  const alreadyVotedRoommateRequests = useMemo(() => {
    if (!myRoomNumber || !myRentalContract?.roomId) return [];
    const uid = user?.id;
    const uName = (user?.fullName || '').toLowerCase().trim();
    return (roomRequests || []).filter((req) => {
      const isVoteType = req.type === 'ROOMMATE' || req.type === 'CHECKOUT' || req.type === 'RETURN';
      if (!isVoteType || req.status !== 'WAITING_ROOMMATES') return false;
      const sameRoom = req.targetRoomId != null
        ? String(req.targetRoomId) === String(myRentalContract.roomId)
        : Boolean(req.targetRoom && req.targetRoom === myRoomNumber);
      const votedYes = (req.roommateVotes || []).some((v) =>
        Boolean(v.approved) && (
          (uid != null && v.userId != null && String(v.userId) === String(uid))
          || (v.voter && (v.voter || '').toLowerCase().trim() === uName)
        )
      );
      return sameRoom && votedYes;
    });
  }, [myRoomNumber, myRentalContract?.roomId, roomRequests, user]);

  const handleSendLeave = async (e) => {
    e.preventDefault();
    if (leaveInFlight.current || !leaveModal || !myRentalContract || !agreedForfeitLeave || hasUnpaidBillsForLeave) return;
    if (isRepresentative && otherRoommates.length > 0 && !selectedSuccessor) return;

    leaveInFlight.current = true;
    setLeaveSubmitting(true);
    setLeaveError('');
    try {
      const result = await leaveRoom(myRentalContract.roomNumber, user?.fullName, {
        roomId: myRentalContract.roomId,
        contractId: myRentalContract.id,
        successorTenantId: selectedSuccessor ? Number(selectedSuccessor) : null,
        reason: leaveReason,
      });
      const isPendingTransfer = Boolean(
        result?.pendingAcceptance
        || result?.type === 'CONTRACT_TRANSFER'
        || result?.data?.type === 'CONTRACT_TRANSFER'
      );
      setLeaveSuccessMode(isPendingTransfer ? 'TRANSFER_PENDING' : 'LEFT');
      setLeaveSuccess(true);
    } catch (error) {
      setLeaveError(error.message || 'Không thể rời phòng.');
    } finally {
      leaveInFlight.current = false;
      setLeaveSubmitting(false);
    }
  };

  const handleForceCheckout = async (e) => {
    e.preventDefault();
    if (leaveInFlight.current || !leaveModal || !myRentalContract || !myTenant || !agreedForfeitLeave || hasUnpaidBillsForLeave) return;
    if (!forceCheckoutRoom) return;

    leaveInFlight.current = true;
    setLeaveSubmitting(true);
    setLeaveError('');
    try {
      await forceCheckoutRoom(myRentalContract.id, {
        tenantId: myTenant.id,
        reason: leaveReason,
      });
      setLeaveSuccessMode('FORCE_CHECKOUT');
      setLeaveSuccess(true);
    } catch (error) {
      setLeaveError(error.message || 'Không thể gửi yêu cầu cưỡng chế trả phòng.');
    } finally {
      leaveInFlight.current = false;
      setLeaveSubmitting(false);
    }
  };

  const handleCancelTransfer = async (requestId) => {
    if (!cancelContractTransfer || leaveInFlight.current) return;
    leaveInFlight.current = true;
    setLeaveSubmitting(true);
    setLeaveError('');
    try {
      await cancelContractTransfer(requestId);
      setPaySuccessToast('Đã hủy yêu cầu bàn giao hợp đồng.');
      setTimeout(() => setPaySuccessToast(null), 5000);
    } catch (error) {
      setLeaveError(error.message || 'Không thể hủy yêu cầu bàn giao.');
    } finally {
      leaveInFlight.current = false;
      setLeaveSubmitting(false);
    }
  };

  const handleSendCheckout = async (e) => {
    e.preventDefault();
    if (!checkoutModal || checkoutSubmitting || (!isContractExpired && !agreedForfeitDeposit)) return;
    setCheckoutError('');
    if (!myRentalContract || !isRepresentative) {
      setCheckoutError('Chỉ người đại diện hợp đồng đang thuê được yêu cầu trả toàn bộ phòng.');
      return;
    }
    if (hasPendingCheckoutRequest) {
      setCheckoutError('Bạn đã gửi đơn trả phòng đang chờ xử lý. Mỗi hợp đồng chỉ được nộp 1 đơn.');
      return;
    }
    if (hasUnpaidBillsForCheckout) {
      setCheckoutError('Vui lòng thanh toán các hóa đơn còn nợ trước khi trả phòng.');
      return;
    }
    if (isContractExpired && (!refundBank.trim() || !refundAccountNumber.trim())) {
      setCheckoutError('Vui lòng nhập ngân hàng và số tài khoản nhận hoàn cọc.');
      return;
    }
    setCheckoutSubmitting(true);
    try {
      await submitCheckoutRequest({
        room: myRentalContract.roomNumber, roomId: myRentalContract.roomId,
        contractId: myRentalContract.id, tenantId: myTenant.id,
        reason: checkoutReason, forfeitDeposit: !isContractExpired,
        refundBank, refundAccountNumber, refundAccountName: refundAccountName || user?.fullName,
      });
      setCheckoutSuccess(true);
    } catch (error) {
      setCheckoutError(error.message || 'Không thể gửi yêu cầu trả phòng.');
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const currentTenant = useMemo(() => {
    const userFullName = user?.fullName || '';
    const hasRealName = userFullName && userFullName !== 'tenant' && userFullName !== 'tenant1' && userFullName !== 'Khách thuê';

    let matched = null;
    if (hasRealName) {
      matched = tenants.find((t) =>
        t.fullName?.toLowerCase().includes(userFullName.toLowerCase()) ||
        userFullName.toLowerCase().includes(t.fullName?.toLowerCase())
      );
    }

    if (!matched && user?.username) {
      if (user.username === 'tenant' || user.username === 'tenant1') {
        matched = tenants.find((t) => t.fullName?.includes('An') || t.id === 1);
      } else if (user.username === 'tenant2') {
        matched = tenants.find((t) => t.fullName?.includes('Cường') || t.id === 3);
      } else if (user.username === 'tenant_new') {
        matched = tenants.find((t) => t.fullName?.includes('Nam') || t.id === 7);
      }
    }

    return {
      id: matched?.id || 1,
      fullName: matched?.fullName || (hasRealName ? userFullName : 'Nguyễn Văn An'),
      phone: matched?.phone || user?.phone || '0987.654.321',
      cccd: matched?.cccd || user?.cccd || '001201012345',
      email: matched?.email || user?.email || 'an.nguyen@rental.vn',
      hometown: matched?.hometown || user?.hometown || 'Nam Định',
      contractStart: matched?.contractStart || '01/01/2026',
      contractEnd: matched?.contractEnd || '31/12/2026'
    };
  }, [tenants, user]);

  const currentRoomObj = useMemo(() => {
    const rentedRoom = rooms.find(r => r.id === myRentalContract?.roomId);
    if (rentedRoom) return rentedRoom;
    const targetHouse = myContract?.houseCode || currentTenant?.houseCode || user?.houseCode || (user?.username === 'tenant_new' ? 'CS-02' : 'CS-01');
    if (targetHouse && myRoomNumber) {
      const match = rooms.find((r) => r.number === myRoomNumber && r.houseCode === targetHouse);
      if (match) return match;
    }
    const mem = (roomMembers || []).find((m) => m.roomNumber === myRoomNumber && m.status !== 'MOVED_OUT');
    if (mem?.houseCode && myRoomNumber) {
      const match = rooms.find((r) => r.number === myRoomNumber && r.houseCode === mem.houseCode);
      if (match) return match;
    }
    return (
      (targetHouse ? rooms.find((r) => r.number === myRoomNumber && r.houseCode === targetHouse) : null) ||
      rooms.find((r) => r.number === myRoomNumber) || {
        id: 101,
        number: myRoomNumber,
        house: targetHouse === 'CS-02' ? 'Nhà Trọ Bách Khoa - Cơ Sở 2' : 'Cơ Sở 1 - Cầu Giấy',
        houseCode: targetHouse || 'CS-01',
        floor: 'Tầng 1',
        price: 2800000,
        area: 25,
        maxOccupants: 2,
        occupants: 1,
        status: 'OCCUPIED'
      }
    );
  }, [rooms, myRoomNumber, myContract, currentTenant, user, roomMembers, myRentalContract]);

  const representativeTenant = useMemo(() => {
    if (!myRentalContract) return currentTenant;
    return tenants.find((t) => String(t.id) === String(myRentalContract.tenantId)) || currentTenant;
  }, [myRentalContract, tenants, currentTenant]);

  const roommates = useMemo(() => {
    if (!myRoomNumber) return [];
    const maxCapacity = currentRoomObj?.maxOccupants || 2;
    const maxAllowedRoommates = Math.max(0, maxCapacity - 1);
    const repId = myRentalContract?.tenantId ?? currentTenant?.id;

    const fromMembers = roomMembers.filter((m) => {
      if (m.status === 'MOVED_OUT') return false;
      const matchContract = myRentalContract?.id != null && m.contractId != null
        ? String(m.contractId) === String(myRentalContract.id)
        : m.roomNumber === myRoomNumber;
      const matchRoom = currentRoomObj?.id != null && m.roomId != null
        ? String(m.roomId) === String(currentRoomObj.id)
        : m.roomNumber === myRoomNumber;
      if (!matchContract || !matchRoom) return false;
      if (repId != null && String(m.tenantId) === String(repId)) return false;
      return m.roleInRoom === 'MEMBER';
    });

    const uniqueByTenant = new Map();
    for (const m of fromMembers) {
      const k = m.tenantId != null ? String(m.tenantId) : `${m.id}`;
      if (!uniqueByTenant.has(k)) {
        const linkedT = tenants.find(t => String(t.id) === k);
        uniqueByTenant.set(k, {
          ...m,
          fullName: m.fullName || linkedT?.fullName || 'Thành viên',
          cccd: m.cccd || linkedT?.cccd || linkedT?.identityCard || '',
          phone: m.phone || linkedT?.phone || '',
        });
      }
    }
    return [...uniqueByTenant.values()].slice(0, maxAllowedRoommates);
  }, [roomMembers, myRoomNumber, myRentalContract, currentTenant, currentRoomObj, tenants]);

  const maxOccupants = currentRoomObj?.maxOccupants || 2;
  const totalOccupants = Math.min(maxOccupants, 1 + roommates.length);
  const isRoomFull = totalOccupants >= maxOccupants;

  const myCurrentInvoice = useMemo(() => {
    if (!myRoomNumber || isContractPending) return null;
    return invoices.find((inv) => inv.room === myRoomNumber && (!inv.houseCode || inv.houseCode === currentRoomObj?.houseCode)) || null;
  }, [invoices, myRoomNumber, currentRoomObj, isContractPending]);

  const leaveDialog = (
    <LeaveRoomModal
      agreedForfeitLeave={agreedForfeitLeave}
      allRoommatesRejected={allRoommatesRejected}
      handleCancelTransfer={handleCancelTransfer}
      handleForceCheckout={handleForceCheckout}
      handleSendLeave={handleSendLeave}
      hasPendingCheckoutRequest={hasPendingCheckoutRequest}
      hasUnpaidBillsForLeave={hasUnpaidBillsForLeave}
      isRepresentative={isRepresentative}
      leaveError={leaveError}
      leaveModal={leaveModal}
      leaveSubmitting={leaveSubmitting}
      leaveReason={leaveReason}
      leaveSuccess={leaveSuccess}
      leaveSuccessMode={leaveSuccessMode}
      myRoomNumber={myRoomNumber}
      onPayInvoice={inv => setPayingInvoice(inv)}
      otherRoommates={otherRoommates}
      outgoingPendingTransfer={outgoingPendingTransfer}
      rejectedSuccessorIds={rejectedSuccessorIds}
      selectedSuccessor={selectedSuccessor}
      setAgreedForfeitLeave={setAgreedForfeitLeave}
      setLeaveModal={setLeaveModal}
      setLeaveReason={setLeaveReason}
      setLeaveSuccess={setLeaveSuccess}
      setLeaveSuccessMode={setLeaveSuccessMode}
      setSelectedSuccessor={setSelectedSuccessor}
      totalUnpaidForLeave={totalUnpaidForLeave}
      unpaidInvoicesForLeave={unpaidInvoicesForLeave}
    />
  );

  // =========================================================================
  // 1A. GIAO DIỆN BẮT BUỘC: NỘP TIỀN CỌC & KÝ HỢP ĐỒNG ĐIỆN TỬ (ONBOARDING GATE)
  // =========================================================================
  if (isContractPending && myContract) {
    return <section className="bento-card p-6 space-y-3">
      <h1 className="text-xl font-bold">Hợp đồng đang chờ xác nhận tiền cọc</h1>
      <p className="text-sm text-slate-600">Vui lòng liên hệ quản lý cơ sở để xác nhận tiền thực nhận. Hợp đồng và quyền cư trú chỉ được kích hoạt sau khi máy chủ xác nhận đủ tiền cọc.</p>
      {myPendingRentalRequest && <HoldDepositDetails request={myPendingRentalRequest} isOwnerTenant={true} onPayDeposit={openDepositPayment} />}
      <Link to="/rooms" className="text-purple-700 font-bold text-sm">Xem đơn của tôi</Link>
      <PaymentModal
        isOpen={!!payingDeposit}
        onClose={() => setPayingDeposit(null)}
        onSuccess={async () => {
          await refreshData();
          setPayingDeposit(null);
        }}
        invoice={payingDeposit || undefined}
      />
    </section>;
  }

  if (!myRoomNumber) {
    const myRequestHistory = tenantRoomRequests(roomRequests, myTenant?.id);
    const myPendingJoinRoommate = myRequestHistory.find(
      req => req.type === 'ROOMMATE' && ['WAITING_ROOMMATES', 'ROOMMATES_APPROVED', 'PENDING'].includes(req.status)
    );
    return (
      <div className="space-y-6 page-enter">
        {leaveSuccess && leaveDialog}

        <div className="bento-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <span>Hồ Sơ Định Danh Cư Dân</span>
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRequestHistoryModal(true)}
                className="px-3 py-1 rounded-full text-xs font-bold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition-colors cursor-pointer"
              >
                Lịch sử yêu cầu ({myRequestHistory.length})
              </button>
              <span className="status-pill status-pill-indigo">
                Khách Tiềm Năng
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200/60">
              <div className="text-slate-400 text-[11px] font-medium">Họ và tên</div>
              <div className="font-bold text-slate-900 mt-1">{myTenant?.fullName || user?.fullName || 'Chưa cập nhật'}</div>
            </div>
            <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200/60">
              <div className="text-slate-400 text-[11px] font-medium">Số điện thoại</div>
              <div className="font-bold text-slate-900 mt-1">{myTenant?.phone || user?.phone || 'Chưa cập nhật'}</div>
            </div>
            <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200/60">
              <div className="text-slate-400 text-[11px] font-medium">Số định danh CCCD</div>
              <div className="font-bold font-mono text-slate-900 mt-1">{myTenant?.identityCard || myTenant?.cccd || user?.cccd || 'Chưa cập nhật'}</div>
            </div>
            <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200/60">
              <div className="text-slate-400 text-[11px] font-medium">Quê quán</div>
              <div className="font-bold text-slate-900 mt-1">{myTenant?.hometown || myTenant?.address || user?.hometown || 'Chưa cập nhật'}</div>
            </div>
          </div>

          {Array.isArray(myTenant?.documents) && myTenant.documents.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="text-[11px] font-bold text-slate-500 mb-2">Ảnh CCCD đã nộp khi đăng ký:</div>
              <div className="flex flex-wrap gap-3">
                {myTenant.documents.map((doc) => (
                  <div key={doc.id || doc.docType} className="w-36 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                    <img src={doc.fileUrl} alt={doc.docType} className="w-full h-20 object-cover" />
                    <div className="px-2 py-1 text-[10px] font-bold text-slate-600 text-center">
                      {doc.docType === 'CCCD_FRONT' ? 'Mặt trước CCCD' : doc.docType === 'CCCD_BACK' ? 'Mặt sau CCCD' : doc.docType}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {myPendingRentalRequest && (
          <section className="bento-card p-5 border border-amber-200 space-y-3">
            <h2 className="font-bold text-slate-900">
              {myPendingRentalRequest.status === 'HOLDING' ? 'Phòng đang đặt cọc' : 'Yêu cầu thuê phòng đang chờ duyệt'}
            </h2>
            <HoldDepositDetails request={myPendingRentalRequest} isOwnerTenant={true} onPayDeposit={openDepositPayment} />
            <p className="text-xs text-slate-600">Liên hệ quản lý cơ sở nếu cần hủy đặt cọc hoặc đối soát khoản đã nộp.</p>
            <button
              type="button"
              onClick={() => setShowRequestHistoryModal(true)}
              className="inline-block text-xs font-bold text-purple-700 hover:text-purple-800 hover:underline cursor-pointer"
            >
              Xem đơn đặt cọc và lịch sử
            </button>
          </section>
        )}

        {myPendingJoinRoommate && (
          <section className="bento-card p-5 border border-indigo-200 bg-indigo-50/40 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 text-sm">
                Yêu cầu xin vào ở ghép Phòng {rooms.find(r => String(r.id) === String(myPendingJoinRoommate.targetRoomId))?.number || myPendingJoinRoommate.targetRoom || myPendingJoinRoommate.targetRoomId}
              </h2>
              <span className={`px-2.5 py-1 rounded-lg font-bold border ${
                myPendingJoinRoommate.status === 'ROOMMATES_APPROVED'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : 'bg-amber-100 text-amber-800 border-amber-200'
              }`}>
                {myPendingJoinRoommate.status === 'ROOMMATES_APPROVED'
                  ? 'Phòng đã tán thành • Chờ chủ trọ duyệt'
                  : `Chờ phòng biểu quyết${myPendingJoinRoommate.requiredVotes ? ` (${myPendingJoinRoommate.approvedVotes ?? 0}/${myPendingJoinRoommate.requiredVotes})` : ''}`}
              </span>
            </div>
            <p className="text-slate-600">
              {myPendingJoinRoommate.status === 'ROOMMATES_APPROVED'
                ? 'Tất cả thành viên trong phòng đã tán thành! Sau khi chủ trọ phê duyệt, bạn sẽ tự động thấy giao diện Phòng của bạn tại đây.'
                : 'Đơn của bạn đang chờ toàn bộ thành viên trong phòng bấm Đồng ý, sau đó mới chuyển lên chủ trọ phê duyệt.'}
            </p>
          </section>
        )}

        <TenantRequestHistoryModal
          isOpen={showRequestHistoryModal}
          onClose={() => setShowRequestHistoryModal(false)}
          requests={myRequestHistory}
          tenantId={myTenant?.id}
          onUpdateRequest={updateTenantRoomRequest}
          onDeleteRequest={deleteTenantRoomRequest}
        />

        <PaymentModal
          isOpen={!!payingDeposit}
          onClose={() => setPayingDeposit(null)}
          onSuccess={async () => {
            await refreshData();
            setPayingDeposit(null);
          }}
          invoice={payingDeposit || undefined}
        />
      </div>
    );
  }

  // =========================================================================
  // 1C. GIAO DIỆN DÀNH CHO CƯ DÂN ĐANG CÓ PHÒNG THUÊ HOẠT ĐỘNG
  // =========================================================================
  return (
    <div className="space-y-6 page-enter">
      {paySuccessToast && (
        <div className="p-4 bg-emerald-500 text-white rounded-2xl font-bold text-xs flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{paySuccessToast}</span>
          </div>
          <button onClick={() => setPaySuccessToast(null)} className="text-white/80 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* BANNER TIẾP NHẬN / CHỜ BÀN GIAO HỢP ĐỒNG ĐẠI DIỆN */}
      {incomingTransferRequest && (
        <div className="p-5 bg-gradient-to-r from-purple-500/10 via-indigo-500/10 to-purple-500/10 border-2 border-purple-500/40 rounded-3xl space-y-3 shadow-md">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-600 text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
                👑
              </div>
              <div className="space-y-1">
                <h4 className="font-extrabold text-sm text-purple-950">
                  Yêu Cầu Tiếp Nhận Hợp Đồng Đại Diện — Phòng {myRoomNumber}
                </h4>
                <p className="text-xs text-purple-900 leading-relaxed">
                  <strong>{incomingTransferRequest.tenant || incomingTransferRequest.tenantName || 'Người đại diện phòng'}</strong> muốn rời phòng và đề nghị chuyển quyền đại diện Hợp đồng cho bạn.
                  {incomingTransferRequest.note ? ` Lý do: "${incomingTransferRequest.note}".` : ''}
                </p>
                <p className="text-[11px] text-purple-700">
                  Hợp đồng chỉ chuyển sang bạn khi bạn bấm Đồng ý tiếp nhận. Nếu bạn từ chối, hợp đồng vẫn giữ nguyên cho người đại diện hiện tại.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <input
                type="text"
                value={transferDeclineReason}
                onChange={(e) => setTransferDeclineReason(e.target.value)}
                placeholder="Lý do nếu từ chối (tùy chọn)"
                className="bg-white border border-purple-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-purple-500"
              />
              <button
                type="button"
                disabled={transferBusyId === incomingTransferRequest.id}
                onClick={async () => {
                  try {
                    setTransferBusyId(incomingTransferRequest.id);
                    await respondContractTransfer?.(incomingTransferRequest.id, false, transferDeclineReason);
                    setTransferDeclineReason('');
                    setPaySuccessToast('Đã từ chối tiếp nhận hợp đồng. Người đại diện hiện tại đã nhận được thông báo.');
                    setTimeout(() => setPaySuccessToast(null), 5000);
                  } catch (error) {
                    window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
                  } finally {
                    setTransferBusyId(null);
                  }
                }}
                className="px-4 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-bold rounded-xl text-xs transition-colors btn-press-ghost cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                ❌ Từ Chối Nhận HĐ
              </button>
              <button
                type="button"
                disabled={transferBusyId === incomingTransferRequest.id}
                onClick={async () => {
                  try {
                    setTransferBusyId(incomingTransferRequest.id);
                    await respondContractTransfer?.(incomingTransferRequest.id, true, '');
                    setTransferDeclineReason('');
                    setPaySuccessToast(`Bạn đã trở thành Người đại diện Hợp đồng Phòng ${myRoomNumber}!`);
                    setTimeout(() => setPaySuccessToast(null), 5000);
                  } catch (error) {
                    window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
                  } finally {
                    setTransferBusyId(null);
                  }
                }}
                className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-emerald-600/20 btn-press cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                ✅ Đồng Ý Tiếp Nhận HĐ
              </button>
            </div>
          </div>
        </div>
      )}

      {outgoingPendingTransfer && (
        <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 shadow-xs">
          <div className="space-y-0.5">
            <div className="font-extrabold text-sm">
              ⏳ Đang chờ {outgoingPendingTransfer.successorName || 'bạn cùng phòng'} đồng ý tiếp nhận Hợp đồng Phòng {myRoomNumber}
            </div>
            <p className="text-amber-800">
              Bạn vẫn là người đại diện đứng tên hợp đồng và chưa rời phòng cho tới khi bạn cùng phòng bấm Đồng ý.
            </p>
          </div>
          <button
            type="button"
            disabled={leaveSubmitting}
            onClick={() => handleCancelTransfer(outgoingPendingTransfer.id)}
            className="px-4 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold rounded-xl text-xs cursor-pointer shrink-0 disabled:opacity-50"
          >
            Hủy yêu cầu bàn giao
          </button>
        </div>
      )}

      {allRoommatesRejected && !outgoingPendingTransfer && !hasPendingCheckoutRequest && (
        <div className="p-4 bg-rose-50 border-2 border-rose-300 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-950 shadow-xs">
          <div className="space-y-0.5">
            <div className="font-extrabold text-sm">
              ⚠️ Không có thành viên nào đồng ý tiếp nhận Hợp đồng Phòng {myRoomNumber}
            </div>
            <p className="text-rose-800">
              Tất cả bạn cùng phòng đều đã từ chối nhận hợp đồng. Bạn có thể gửi đơn cưỡng chế trả toàn bộ phòng cho Ban Quản Lý.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openLeave(myRoomNumber)}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs cursor-pointer shrink-0 shadow-sm"
          >
            🚨 Cưỡng Chế Trả Toàn Bộ Phòng
          </button>
        </div>
      )}

      {isRepresentative && pendingCheckoutRequest?.status === 'WAITING_ROOMMATES' && (
        <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 shadow-xs">
          <div className="space-y-0.5">
            <div className="font-extrabold text-sm">
              ⏳ Đơn trả toàn bộ Phòng {myRoomNumber} đang chờ bạn cùng phòng biểu quyết ({pendingCheckoutRequest.approvedVotes ?? 0}/{pendingCheckoutRequest.requiredVotes || Math.max(otherRoommates.length, 1)} phiếu đồng ý)
            </div>
            <p className="text-amber-800">
              Tất cả thành viên đang ở trong phòng phải đồng ý thì đơn mới được chuyển tới Ban Quản Lý phê duyệt. Nếu 1 thành viên từ chối, đơn trả phòng sẽ bị hủy.
            </p>
          </div>
        </div>
      )}

      {/* BANNER THÔNG BÁO BIỂU QUYẾT ĐANG CHỜ PHÒNG NÀY PHÊ DUYỆT */}
      {pendingRoommateRequests.length > 0 && (
        <div className="space-y-3">
          {pendingRoommateRequests.map((req) => (
            <div
              key={req.id}
              className="p-5 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-indigo-500/10 border-2 border-indigo-500/40 rounded-3xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-md"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
                  🗳️
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-indigo-950">
                    {req.type === 'CHECKOUT'
                      ? 'Yêu Cầu Biểu Quyết: Đồng Ý Trả Phòng Để Cả Phòng Cùng Dọn Đi?'
                      : `Xin Vào Ở Ghép: Bạn ${req.tenant} muốn xin vào ở ghép phòng bạn!`}
                  </h4>
                  <p className="text-xs text-indigo-800">
                    {req.type === 'CHECKOUT'
                      ? `Người đại diện ${req.tenant} đã đề xuất trả toàn bộ phòng ${req.targetRoom}. Bạn có đồng ý dọn đi không?`
                      : `Lời nhắn từ ${req.tenant}: "${req.note || 'Em muốn xin vào ở ghép cùng các bạn'}"`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    try {

                      if (voteRoommateRequest) {
                        await voteRoommateRequest(req.id, user?.fullName, false);
                      }

                    } catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", { detail: error.message })); return { success: false, error: error.message }; }
                  }}
                  className="px-4 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-bold rounded-xl text-xs transition-colors btn-press-ghost cursor-pointer"
                >
                  ❌ Từ Chối
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {

                      if (voteRoommateRequest) {
                        await voteRoommateRequest(req.id, user?.fullName, true);
                      }

                    } catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", { detail: error.message })); return { success: false, error: error.message }; }
                  }}
                  className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-emerald-600/20 btn-press cursor-pointer flex items-center gap-1.5"
                >
                  <span>✅ Đồng Ý</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {alreadyVotedRoommateRequests.length > 0 && (
        <div className="space-y-2">
          {alreadyVotedRoommateRequests.map((req) => (
            <div key={`voted-${req.id}`} className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl text-xs text-indigo-900 flex items-center justify-between gap-3">
              <span>
                {req.type === 'CHECKOUT' || req.type === 'RETURN' ? (
                  <>
                    ✅ Bạn đã biểu quyết <strong>Đồng ý</strong> trả toàn bộ <strong>Phòng {req.targetRoom || myRoomNumber}</strong> — Đang chờ các thành viên còn lại trong phòng biểu quyết{req.requiredVotes ? ` (${req.approvedVotes ?? 1}/${req.requiredVotes} phiếu)` : ''}.
                  </>
                ) : (
                  <>
                    ✅ Bạn đã biểu quyết <strong>Đồng ý</strong> cho <strong>{req.tenant || req.tenantName}</strong> vào ở ghép — Đang chờ các thành viên còn lại trong phòng biểu quyết{req.requiredVotes ? ` (${req.approvedVotes ?? 1}/${req.requiredVotes} phiếu)` : ''}.
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Hero Banner Khách Thuê */}
      <div className="bg-white relative overflow-hidden p-6 sm:p-7 rounded-3xl border border-slate-100 shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200/60">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Cổng Cư Dân Trực Tuyến • Định Danh CCCD (1 Khách - 1 Phòng)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Xin chào, {user?.fullName || 'Khách thuê'}!
            </h1>
            <p className="text-slate-500 text-xs sm:text-sm max-w-xl">
              Bạn đang thuê phòng <strong className="text-purple-700 font-mono bg-purple-100 px-2 py-0.5 rounded-md">{myRoomNumber}</strong> tại {currentRoomObj.house}.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={() => setShowContractModal(true)}
              className="btn-press px-4 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold rounded-2xl text-xs border border-slate-200/80 transition-all shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>Hợp Đồng Điện Tử (UC-T01)</span>
            </button>
            <Link
              to="/maintenance"
              className="btn-press px-4 py-2.5 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-2xl text-xs border border-purple-200/80 transition-all flex items-center gap-2"
            >
              <Wrench className="w-4 h-4 text-purple-600" />
              <span>Báo Sự Cố</span>
            </Link>
            <button
              type="button"
              onClick={() => openLeave(myRoomNumber)}
              className="btn-press px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold rounded-2xl text-xs border border-amber-200/80 transition-all flex items-center gap-2 cursor-pointer shadow-xs"
              title="Cá nhân dọn ra ngoài, không bắt buộc bạn cùng phòng phải trả theo"
            >
              <LogOut className="w-4 h-4 text-amber-600" />
              <span>Rời Phòng (Dọn Ra Ngoài)</span>
              {hasUnpaidBillsForLeave && (
                <span className="text-[10px] bg-rose-200 text-rose-800 px-1.5 py-0.5 rounded-md font-extrabold">
                  Còn hóa đơn
                </span>
              )}
            </button>

            {isRepresentative && (
              <button
                type="button"
                disabled={hasUnpaidBillsForCheckout || hasPendingCheckoutRequest}
                onClick={() => {
                  if (hasUnpaidBillsForCheckout || hasPendingCheckoutRequest) return;
                  setCheckoutModal(myRoomNumber);
                  setAgreedForfeitDeposit(false);
                  setCheckoutReason('');
                  setCheckoutSuccess(false);
                }}
                className={`btn-press px-4 py-2.5 font-bold rounded-2xl text-xs border transition-all flex items-center gap-2 shadow-xs ${hasUnpaidBillsForCheckout || hasPendingCheckoutRequest
                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                  : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200/80 cursor-pointer'
                  }`}
                title={
                  hasPendingCheckoutRequest
                    ? 'Bạn đã nộp đơn trả phòng đang chờ xử lý. Mỗi hợp đồng chỉ được nộp 1 đơn.'
                    : hasUnpaidBillsForCheckout
                      ? 'Nút trả phòng đang bị mờ do phòng còn hóa đơn chưa thanh toán. Vui lòng thanh toán hết tiền phòng/điện nước để mở khóa!'
                      : 'Báo trả toàn bộ phòng & Quyết toán hoàn cọc (Chỉ Người đại diện ký HĐ mới có quyền)'
                }
              >
                <LogOut className="w-4 h-4 text-rose-600" />
                <span>{hasPendingCheckoutRequest ? 'Đã Nộp Đơn Trả Phòng' : 'Trả Toàn Bộ Phòng (HĐ)'}</span>
                {hasPendingCheckoutRequest ? (
                  <span className="text-[10px] bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded-md font-extrabold">
                    {pendingCheckoutRequest?.status === 'WAITING_ROOMMATES' ? 'Chờ phòng biểu quyết' : 'Đang chờ duyệt'}
                  </span>
                ) : hasUnpaidBillsForCheckout && (
                  <span className="text-[10px] bg-rose-200 text-rose-800 px-1.5 py-0.5 rounded-md font-extrabold">
                    Khóa do còn nợ
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3 Bento Stat Cards cho Khách Thuê */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {/* Card 1: Phòng Thuê Hiện Tại */}
        <div className="bento-card p-5 space-y-3 stagger-item stagger-1 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Phòng Thuê Hiện Tại</span>
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold ring-1 ring-indigo-500/10">
              <Home className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-center gap-3 py-1">
            <img
              src={getRoomImage(currentRoomObj)}
              alt="Ảnh phòng đang thuê"
              className="w-16 h-16 rounded-2xl object-cover ring-2 ring-indigo-500/20 shadow-md shrink-0"
            />
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{myRoomNumber}</span>
                <span className="text-xs text-slate-500 font-semibold">({currentRoomObj.floor || 'Tầng 1'})</span>
              </div>
              <div className="text-xs text-indigo-600 font-bold mt-0.5">
                {currentRoomObj.price?.toLocaleString('vi-VN')} đ/tháng
              </div>
            </div>
          </div>
          <div className="text-xs text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
            <span>{currentRoomObj.house}</span>
            <span className="font-bold text-slate-700 font-mono">{currentRoomObj.area || 25} m²</span>
          </div>
        </div>

        {/* Card 2: Hiệu Lực Hợp Đồng */}
        <div className="bento-card p-5 space-y-3 stagger-item stagger-2 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Hiệu Lực Hợp Đồng</span>
            <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold ring-1 ring-emerald-500/10">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-base font-extrabold text-emerald-700 tracking-tight">
            Đến {myActiveContract.endDate || '31/12/2026'}
          </div>
          <div className="text-xs text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
            <span>Mã Hợp Đồng:</span>
            <span className="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md">{myActiveContract.id}</span>
          </div>
        </div>

        {/* Card 3: Cước Phí Tháng 9 */}
        <div className="bento-card p-5 space-y-3 stagger-item stagger-3 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cước Phí Kỳ Này</span>
            <div className="w-9 h-9 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold ring-1 ring-purple-500/10">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          {!myCurrentInvoice ? (
            <div className="space-y-2">
              <div className="text-2xl font-black text-slate-900 font-mono tracking-tight">0 ₫</div>
              <div className="flex items-center gap-1.5 status-pill status-pill-success">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                <span>Đã thanh toán đủ cước phí</span>
              </div>
            </div>
          ) : myCurrentInvoice?.status === 'PENDING_METER' ? (
            <div className="space-y-1.5">
              <div className="status-pill status-pill-amber">
                <Clock className="w-3 h-3 text-amber-600" />
                <span>Chờ Chốt Điện Nước</span>
              </div>
              <p className="text-[11px] text-slate-400">Chủ trọ chưa chốt chỉ số điện nước tháng này</p>
            </div>
          ) : myCurrentInvoice?.status === 'PAID' ? (
            <div className="space-y-2">
              <div className="text-2xl font-black text-emerald-600 font-mono tracking-tight">
                0 ₫
              </div>
              <div className="flex items-center justify-between gap-1 flex-wrap pt-0.5">
                <span className="status-pill status-pill-success">✓ Đã đóng đủ kỳ này ({(myCurrentInvoice?.total || 0).toLocaleString('vi-VN')} ₫)</span>
                <button
                  type="button"
                  onClick={async () => {
                    if (!resetRoomPaymentStatus) return;
                    try {
                      await resetRoomPaymentStatus(myCurrentInvoice || myRoomNumber);
                      setPaySuccessToast('Đã mở lại trạng thái Chưa Thanh Toán để bạn kiểm thử SePay / VNPay / MoMo!');
                      setTimeout(() => setPaySuccessToast(null), 4000);
                    } catch {
                      // Error toast handled by API command wrapper
                    }
                  }}
                  className="text-[10px] text-indigo-700 hover:text-indigo-900 font-bold underline bg-indigo-50 hover:bg-indigo-100 px-2 py-1 rounded-lg border border-indigo-200 cursor-pointer transition-colors"
                  title="Bấm để chuyển về Chưa thanh toán phục vụ kiểm thử"
                >
                  🔄 Mở lại để test
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-2xl font-black text-slate-900 font-mono tracking-tight">
                {(myCurrentInvoice?.total || 0).toLocaleString('vi-VN')} ₫
              </div>
              <button
                onClick={() => setPayingInvoice(myCurrentInvoice)}
                className="btn-press w-full py-2.5 px-3 bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-800 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Thanh Toán SePay VietQR / VNPay</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2 Cột Bento: Chi Tiết Phòng & Cư Dân Trong Phòng */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cột 1: Thông tin phòng đang thuê */}
        <div className="bento-card p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Home className="w-4 h-4 text-indigo-600" />
              <span>Chi Tiết Phòng Thuê: {myRoomNumber}</span>
            </h3>
            <button
              onClick={() => setShowContractModal(true)}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Toàn văn HĐ</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 bg-slate-50/80 p-4 rounded-2xl border border-slate-200/60 text-center text-xs">
            <div>
              <span className="text-slate-400 font-medium text-[11px]">Giá thuê / tháng</span>
              <div className="font-black text-indigo-700 text-sm mt-1 font-mono">
                {(currentRoomObj.price || 3500000).toLocaleString('vi-VN')} ₫
              </div>
            </div>
            <div>
              <span className="text-slate-400 font-medium text-[11px]">Diện tích</span>
              <div className="font-bold text-slate-900 text-sm mt-1">{currentRoomObj.area || 25} m²</div>
            </div>
            <div>
              <span className="text-slate-400 font-medium text-[11px]">Tối đa người</span>
              <div className="font-bold text-slate-900 text-sm mt-1">{currentRoomObj.maxOccupants || 2} người</div>
            </div>
          </div>

          <div className="text-xs space-y-2.5 text-slate-600">
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span>Tiền cọc giữ chỗ:</span>
              <strong className="text-slate-900 font-mono">{(myActiveContract.deposit || 3500000).toLocaleString('vi-VN')} ₫</strong>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span>Ngày bắt đầu hợp đồng:</span>
              <strong className="text-slate-900">{myActiveContract.startDate || '01/01/2026'}</strong>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span>Định danh cư dân:</span>
              <span className="status-pill status-pill-success">✓ Đã xác thực CCCD 12 số</span>
            </div>
            <div className="flex justify-between py-2">
              <span>Tiêu chuẩn PCCC:</span>
              <span className="text-slate-800 font-semibold flex items-center gap-1">
                <Shield className="w-3.5 h-3.5 text-emerald-600" />
                <span>Đạt chuẩn QCVN 06:2022</span>
              </span>
            </div>
          </div>
        </div>

        {/* Cột 2: Cư Dân Trong Phòng & Ở Ghép */}
        <div className="bento-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>Cư Dân Trong Phòng ({totalOccupants}/{maxOccupants} người)</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Ẩn 4 số cuối CCCD theo Nghị định 13/2023/NĐ-CP
              </p>
            </div>

            <div className="flex items-center gap-2">
              {isRoomFull ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold border border-rose-200">
                  <span>🔒</span>
                  <span>Đã đủ {totalOccupants}/{maxOccupants}</span>
                </span>
              ) : (
                <>
                  <span className="hidden sm:inline-flex px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">
                    Còn trống {Math.max(0, maxOccupants - totalOccupants)} chỗ
                  </span>
                  <button
                    onClick={() => setShowRoommateModal(true)}
                    className="btn-press flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Gửi CCCD Xin Ở Ghép</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {/* Chủ Hợp Đồng */}
            <div className="p-4 bg-gradient-to-br from-indigo-50/50 via-white to-purple-50/30 border border-indigo-200/80 rounded-2xl shadow-xs space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">
                      {representativeTenant?.fullName || currentTenant?.fullName || user?.fullName}
                    </span>
                    <span className="status-pill status-pill-indigo">
                      🔑 Đại Diện Ký Hợp Đồng{isRepresentative ? ' (Bạn)' : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Khách thuê chính đứng tên phòng {myRoomNumber}
                  </p>
                </div>
                <span className="status-pill status-pill-success">
                  🟢 Đang Cư Trú
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-indigo-100 text-[11px]">
                <div className="bg-white/90 p-2 rounded-xl border border-slate-200/60">
                  <div className="text-slate-400 text-[10px] font-medium">Số CCCD 12 số</div>
                  <div className="font-mono font-bold text-slate-800 mt-0.5">
                    {representativeTenant?.cccd ? representativeTenant.cccd.slice(0, 8) + '****' : 'Chưa cập nhật'}
                  </div>
                </div>
                <div className="bg-white/90 p-2 rounded-xl border border-slate-200/60">
                  <div className="text-slate-400 text-[10px] font-medium">Số điện thoại</div>
                  <div className="font-bold text-slate-800 mt-0.5">
                    {representativeTenant?.phone || 'Chưa cập nhật'}
                  </div>
                </div>
                <div className="bg-white/90 p-2 rounded-xl border border-slate-200/60">
                  <div className="text-slate-400 text-[10px] font-medium">Quê quán</div>
                  <div className="font-bold text-slate-800 mt-0.5 truncate">
                    {representativeTenant?.hometown || 'Chưa cập nhật'}
                  </div>
                </div>
              </div>
            </div>

            {/* Các thành viên ở ghép (nếu có) */}
            {roommates.map((m) => {
              const maskedCccd = m.maskedCccd || (m.cccd ? m.cccd.slice(0, 8) + '****' : '00120109****');
              return (
                <div
                  key={m.id}
                  className="p-3.5 bg-slate-50/80 border border-slate-200/80 rounded-2xl space-y-2 hover:bg-slate-100/60 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm">{m.fullName}</span>
                        <span className="status-pill status-pill-indigo">
                          👤 Thành Viên Ở Ghép{myTenant?.id != null && String(m.tenantId) === String(myTenant.id) ? ' (Bạn)' : ''}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Cư dân ở ghép cùng phòng {myRoomNumber}
                      </p>
                    </div>
                    <span className="status-pill status-pill-success">
                      🟢 Đã đăng ký tạm trú
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-200/60 text-[11px]">
                    <div className="bg-white p-2 rounded-xl border border-slate-200/60">
                      <div className="text-slate-400 text-[10px] font-medium">Số CCCD 12 số</div>
                      <div className="font-mono font-bold text-slate-800 mt-0.5">{maskedCccd}</div>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-slate-200/60">
                      <div className="text-slate-400 text-[10px] font-medium">Số điện thoại</div>
                      <div className="font-bold text-slate-800 mt-0.5">{m.phone || '0981.222.333'}</div>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-slate-200/60">
                      <div className="text-slate-400 text-[10px] font-medium">Ngày vào ở</div>
                      <div className="font-bold text-slate-800 mt-0.5">{m.joinDate || '01/02/2026'}</div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Nếu chưa có người ở ghép và còn chỗ */}
            {roommates.length === 0 && !isRoomFull && (
              <div className="p-3.5 bg-slate-50/70 border border-dashed border-slate-300 rounded-2xl flex items-center justify-between text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Phòng hiện tại còn trống <strong>{Math.max(0, maxOccupants - totalOccupants)} chỗ</strong>. Bạn có thể bấm nút <strong>+ Gửi CCCD Xin Ở Ghép</strong> để gửi hồ sơ cho Chủ trọ.</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Xem Toàn Văn Hợp Đồng Điện Tử (UC-T01) */}
      <ResidentContractModal
        isOpen={showContractModal}
        onClose={() => setShowContractModal(false)}
        contract={myActiveContract}
        onSignSuccess={async (contractId) => {
          try {

            await signContractElectronically(contractId);

          } catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", { detail: error.message })); return { success: false, error: error.message }; }
        }}
      />

      {/* Modal Gửi CCCD Xin Ở Ghép Cho Chủ Trọ Duyệt (UC-T07) */}
      <RoommateRequestModal
        isOpen={showRoommateModal}
        onClose={() => setShowRoommateModal(false)}
        userRoom={currentRoomObj}
        activeContract={myActiveContract}
      />

      {/* Cổng Thanh toán Đa Kênh VNPay / MoMo / VietQR cho Khách Thuê */}
      <PaymentModal
        isOpen={!!payingInvoice}
        onClose={() => setPayingInvoice(null)}
        onSuccess={async (paidInv, payMethod) => {
          try {

            const methodLabel = payMethod === 'WALLET' ? 'Số dư ví' : (payMethod === 'VNPAY' ? 'Cổng VNPay' : (payMethod === 'MOMO' ? 'Ví MoMo' : 'SePay VietQR'));
            if (payMethod === 'WALLET') {
              if (refreshData) await refreshData();
            } else {
              await payInvoice(payingInvoice.id, methodLabel);
            }
            setPayingInvoice(null);
            setPaySuccessToast(`Đã thanh toán thành công qua ${methodLabel} cho hóa đơn ${payingInvoice.code}!`);
            setTimeout(() => setPaySuccessToast(null), 6000);

          } catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", { detail: error.message })); return { success: false, error: error.message }; }
        }}
        invoice={payingInvoice || undefined}
      />

      {leaveDialog}

      {/* Modal Trả Toàn Bộ Phòng (HĐ) - Đại diện ký hợp đồng */}
      <CheckoutRequestModal
        agreedForfeitDeposit={agreedForfeitDeposit}
        checkoutError={checkoutError}
        checkoutModal={checkoutModal}
        checkoutReason={checkoutReason}
        checkoutSubmitting={checkoutSubmitting}
        checkoutSuccess={checkoutSuccess}
        currentTenant={currentTenant}
        handleSendCheckout={handleSendCheckout}
        isCheckoutRoomMulti={isCheckoutRoomMulti}
        isContractExpired={isContractExpired}
        refundAccountName={refundAccountName}
        refundAccountNumber={refundAccountNumber}
        refundBank={refundBank}
        selectedCheckoutRoomObj={selectedCheckoutRoomObj}
        setAgreedForfeitDeposit={setAgreedForfeitDeposit}
        setCheckoutModal={setCheckoutModal}
        setCheckoutReason={setCheckoutReason}
        setCheckoutSuccess={setCheckoutSuccess}
        setRefundAccountName={setRefundAccountName}
        setRefundAccountNumber={setRefundAccountNumber}
        setRefundBank={setRefundBank}
      />
    </div>
  );
}
