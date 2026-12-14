import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Receipt,
  CreditCard,
  Search,
  CheckCircle,
  AlertTriangle,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { useTenantResidency } from '../../tenants/useTenantResidency';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../../shared/data/RentalDataContext';
import PaymentModal from '../../../components/payments/PaymentModal';
import TenantWallet from '../../../components/payments/TenantWallet';
import Modal from '../../../components/shared/Modal';
import {
  filterTenantInvoices,
  formatInvoiceDateTime,
  formatPaymentMethodLabel,
  isInvoicePayable,
  selectTenantInvoices,
} from '../tenant-invoices.js';

const statusLabels = {
  PENDING_METER: 'Chờ chốt điện nước',
  UNPAID: 'Chưa thanh toán',
  PARTIAL: 'Đã thanh toán một phần',
  PAID: 'Đã thanh toán',
  OVERDUE: 'Quá hạn',
  CANCELLED: 'Đã hủy',
};

export default function UserInvoicesPage() {
  const { user, testMode } = useAuth();
  const { currentTenant, activeContracts } = useTenantResidency();
  const walletTenantId = currentTenant?.id ?? user?.tenantId ?? user?.id;
  const { invoices = [], allInvoices, contracts = [], refreshData } = useData();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedType = searchParams.get('type');
  const invoiceType = ['MONTHLY', 'DEPOSIT'].includes(requestedType) ? requestedType : 'ALL';
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState(null);
  const [successToast, setSuccessToast] = useState(null);

  const combinedInvoices = selectTenantInvoices(allInvoices ?? invoices, contracts, currentTenant, activeContracts);
  const displayedInvoices = filterTenantInvoices(combinedInvoices, invoiceType, filterStatus, searchTerm);
  const unpaidTotal = combinedInvoices.filter(isInvoicePayable)
    .reduce((sum, invoice) => sum + Number(invoice.total ?? invoice.totalAmount ?? 0), 0);

  const setInvoiceType = type => {
    const params = new URLSearchParams(searchParams);
    if (type === 'ALL') params.delete('type');
    else params.set('type', type);
    setSearchParams(params, { replace: true });
  };

  const handlePaymentSuccess = async invoice => {
    await refreshData();
    setPaymentModalInvoice(null);
    setSuccessToast(`Đã xác minh giao dịch cho hóa đơn ${invoice.code}.`);
  };

  return (
    <div className="space-y-6">
      {successToast && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-sm animate-in fade-in">
          <CheckCircle className="w-4 h-4 text-emerald-600" />
          <span>{successToast}</span>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="w-7 h-7 text-indigo-600" />
            <span>Hóa Đơn & Tiền Phòng Cá Nhân</span>
          </h1>
          <p className="text-slate-500 text-sm mt-1 font-medium">
            Tra cứu tiền phòng, chỉ số điện nước hàng tháng và biên lai nộp cọc giữ chỗ minh bạch.
          </p>
        </div>

        {unpaidTotal > 0 && (
          <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 shadow-xs">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <div>
              <div className="text-[11px] font-bold text-rose-600 uppercase tracking-wider">Cần thanh toán</div>
              <div className="text-lg font-black text-rose-700">{unpaidTotal.toLocaleString('vi-VN')} đ</div>
            </div>
          </div>
        )}
      </div>

      <TenantWallet key={testMode ? walletTenantId : user?.id} tenantId={walletTenantId} testMode={testMode} />

      {/* Tabs Phân Loại Hóa Đơn */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setInvoiceType('ALL')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
            invoiceType === 'ALL'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Tất Cả Hóa Đơn ({combinedInvoices.length})</span>
        </button>
        <button
          onClick={() => setInvoiceType('MONTHLY')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
            invoiceType === 'MONTHLY'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Cước Hàng Tháng ({combinedInvoices.filter(i => i.invoiceType === 'MONTHLY').length})</span>
        </button>
        <button
          onClick={() => setInvoiceType('DEPOSIT')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
            invoiceType === 'DEPOSIT'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Phiếu Thu Cọc Giữ Chỗ ({combinedInvoices.filter(i => i.invoiceType === 'DEPOSIT').length})</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {['ALL', 'UNPAID', 'PAID'].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filterStatus === st
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st === 'ALL' ? 'Tất Cả Trạng Thái' : st === 'UNPAID' ? 'Chưa Thanh Toán' : 'Đã Thanh Toán'}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Tìm theo mã, số phòng..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:bg-white focus:border-indigo-500 font-medium"
          />
        </div>
      </div>

      {/* Invoices List */}
      <div className="space-y-3">
        {displayedInvoices.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-3xl p-10 text-center shadow-xs space-y-2">
            <Receipt className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-slate-800">Không có chứng từ nào</h3>
            <p className="text-xs text-slate-500">Bạn chưa có hóa đơn hoặc phiếu thu nào khớp với bộ lọc đã chọn.</p>
          </div>
        ) : (
          displayedInvoices.map((inv) => (
            <div
              key={inv.id}
              className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 card-interactive ${
                inv.invoiceType === 'DEPOSIT' ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200/80'
              }`}
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {inv.code || inv.invoiceCode || inv.id}
                  </span>
                  <span className="font-extrabold text-sm text-indigo-700 px-2.5 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200">
                    {inv.room || (inv.roomId ? `P.${inv.roomId}` : 'Phòng')}
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    {inv.month || (inv.year && inv.month ? `Tháng ${inv.month}/${inv.year}` : 'Kỳ thanh toán')}
                  </span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    inv.status === 'PAID'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}>
                    {statusLabels[inv.status] || inv.status}
                  </span>
                  {inv.isSharedRoomInvoice && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                      Hóa đơn chung phòng
                    </span>
                  )}
                </div>

                <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1 font-medium">
                  <span>Tiền phòng: <strong className="text-slate-800">{(Number(inv.roomFee || inv.rent) || 0).toLocaleString('vi-VN')} đ</strong></span>
                  <span>Điện & Nước: <strong className="text-slate-800">{((Number(inv.electricFee || inv.electricityFee || inv.elec) || 0) + (Number(inv.waterFee || inv.water) || 0)).toLocaleString('vi-VN')} đ</strong></span>
                  {(Number(inv.serviceFee || inv.service) || 0) > 0 && <span>Dịch vụ: <strong className="text-slate-800">{(Number(inv.serviceFee || inv.service) || 0).toLocaleString('vi-VN')} đ</strong></span>}
                  {inv.invoiceType !== 'DEPOSIT' && inv.status === 'PAID' && (
                    <span className="text-emerald-700 font-semibold">
                      Người thanh toán: <strong className="text-emerald-800">{inv.paidByName || inv.tenant || 'Đã xác nhận'}</strong>
                      {inv.paymentMethod ? ` (${formatPaymentMethodLabel(inv.paymentMethod)})` : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex sm:flex-col items-end justify-between sm:justify-center w-full sm:w-auto border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                <div className="text-left sm:text-right">
                  <div className="text-[10px] text-slate-400 font-bold uppercase">Tổng thanh toán</div>
                  <div className="text-lg font-black text-slate-900">
                    {(Number(inv.total ?? inv.totalAmount) || 0).toLocaleString('vi-VN')} đ
                  </div>
                </div>

                <div className="flex items-center gap-2 mt-2">
                  <button
                    onClick={() => setSelectedInvoice(inv)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1"
                  >
                    {inv.invoiceType === 'DEPOSIT' ? <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> : null}
                    <span>{inv.invoiceType === 'DEPOSIT' ? 'Xem Biên Lai Cọc' : 'Chi tiết'}</span>
                  </button>

                  {isInvoicePayable(inv) && (
                    <button
                      onClick={() => setPaymentModalInvoice(inv)}
                      className="px-4 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all btn-press cursor-pointer flex items-center gap-1.5"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Thanh toán ngay</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Invoice / Deposit Receipt Detail Modal */}
      {selectedInvoice && (
        <Modal isOpen={!!selectedInvoice} onClose={() => setSelectedInvoice(null)} maxWidth="max-w-md">
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                  {selectedInvoice.invoiceType === 'DEPOSIT' ? (
                    <>
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Phiếu Xác Nhận Thu Tiền Cọc</span>
                    </>
                  ) : (
                    <span>Chi Tiết Hóa Đơn {selectedInvoice.code || selectedInvoice.id}</span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  Phòng {selectedInvoice.room} • {selectedInvoice.month || 'Hợp đồng thuê'}
                </p>
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                selectedInvoice.status === 'PAID'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}>
                {statusLabels[selectedInvoice.status] || selectedInvoice.status}
              </span>
            </div>

            {selectedInvoice.invoiceType === 'DEPOSIT' ? (
              <div className="space-y-2.5 font-medium">
                <div className="bg-emerald-50/60 p-3 rounded-xl border border-emerald-100 text-slate-700 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Mã phiếu thu cọc:</span>
                    <strong className="font-mono text-emerald-800">{selectedInvoice.code || selectedInvoice.id}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Khách thuê nộp:</span>
                    <strong className="text-slate-900">{selectedInvoice.tenant}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Phòng thuê:</span>
                    <strong className="text-slate-900">{selectedInvoice.room} ({selectedInvoice.house})</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Loại quỹ:</span>
                    <span className="text-emerald-700 font-bold">Ký quỹ hoàn lại khi trả phòng</span>
                  </div>
                  {selectedInvoice.paidAt && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Thời điểm thanh toán:</span>
                      <strong className="text-slate-900">{formatInvoiceDateTime(selectedInvoice.paidAt)}</strong>
                    </div>
                  )}
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-slate-600 text-[11px] space-y-1">
                  <div className="font-bold text-slate-800">Quy định hoàn trả tiền cọc:</div>
                  <div>• Hoàn trả 100% khi hết hạn hợp đồng hoặc báo trước đúng hạn theo HĐ.</div>
                  <div>• Được bảo đảm đối soát minh bạch trên Cổng Nghiệm Thu Trả Phòng (UC-T06 & UC-S07).</div>
                </div>

                <div className="flex justify-between py-2 border-t-2 border-slate-200 text-sm font-black text-slate-900">
                  <span>SỐ TIỀN CỌC:</span>
                  <span className="text-emerald-700">{(selectedInvoice.total || 0).toLocaleString('vi-VN')} đ</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 font-medium">
                <div className={`p-3 rounded-xl border space-y-1.5 ${
                  selectedInvoice.status === 'PAID'
                    ? 'bg-emerald-50/60 border-emerald-100 text-slate-700'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Mã hóa đơn:</span>
                    <strong className="font-mono text-indigo-800">{selectedInvoice.code || selectedInvoice.id}</strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Phòng thuê:</span>
                    <strong className="text-slate-900">
                      {selectedInvoice.room}{selectedInvoice.house ? ` (${selectedInvoice.house})` : ''}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Kỳ hóa đơn:</span>
                    <strong className="text-slate-900">{selectedInvoice.month || 'Hàng tháng'}</strong>
                  </div>
                  {selectedInvoice.tenant && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Đại diện hợp đồng:</span>
                      <strong className="text-slate-900">{selectedInvoice.tenant}</strong>
                    </div>
                  )}
                  {selectedInvoice.status === 'PAID' ? (
                    <>
                      <div className="flex justify-between gap-2 pt-1.5 border-t border-emerald-200/70">
                        <span className="text-slate-500">Người thanh toán:</span>
                        <strong className="text-emerald-800">
                          {selectedInvoice.paidByName || selectedInvoice.tenant || 'Quản lý xác nhận'}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Phương thức thanh toán:</span>
                        <strong className="text-slate-900">
                          {formatPaymentMethodLabel(selectedInvoice.paymentMethod)}
                        </strong>
                      </div>
                      {selectedInvoice.transactionCode && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Mã giao dịch:</span>
                          <strong className="font-mono text-slate-900">{selectedInvoice.transactionCode}</strong>
                        </div>
                      )}
                      {(selectedInvoice.paidAt || selectedInvoice.updatedAt) && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Thời điểm thanh toán:</span>
                          <strong className="text-slate-900">
                            {formatInvoiceDateTime(selectedInvoice.paidAt || selectedInvoice.updatedAt)}
                          </strong>
                        </div>
                      )}
                    </>
                  ) : selectedInvoice.dueDate && (
                    <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200">
                      <span className="text-slate-500">Hạn thanh toán:</span>
                      <strong className="text-rose-700">{selectedInvoice.dueDate}</strong>
                    </div>
                  )}
                </div>

                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Tiền thuê phòng:</span>
                  <span className="font-bold text-slate-900">{(selectedInvoice.roomFee || selectedInvoice.rent || 0).toLocaleString('vi-VN')} đ</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Tiền điện ({selectedInvoice.electricUsage || 0} kWh):</span>
                  <span className="font-bold text-slate-900">{(selectedInvoice.electricFee || 0).toLocaleString('vi-VN')} đ</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Tiền nước ({selectedInvoice.waterUsage || 0} m³):</span>
                  <span className="font-bold text-slate-900">{(selectedInvoice.waterFee || 0).toLocaleString('vi-VN')} đ</span>
                </div>
                {selectedInvoice.serviceFee > 0 && (
                  <div className="flex justify-between py-1 border-b border-slate-50">
                    <span className="text-slate-600">Phí dịch vụ & Vệ sinh:</span>
                    <span className="font-bold text-slate-900">{(selectedInvoice.serviceFee || 0).toLocaleString('vi-VN')} đ</span>
                  </div>
                )}
                {selectedInvoice.maintenanceFee > 0 && (
                  <div className="flex justify-between py-1 border-b border-slate-50">
                    <span className="text-slate-600">Phí sửa chữa hư hỏng:</span>
                    <span className="font-bold text-slate-900">{(selectedInvoice.maintenanceFee || 0).toLocaleString('vi-VN')} đ</span>
                  </div>
                )}
                <div className="flex justify-between py-2 border-t-2 border-slate-200 text-sm font-black text-slate-900">
                  <span>Tổng cộng:</span>
                  <span className="text-indigo-600">{(selectedInvoice.total || 0).toLocaleString('vi-VN')} đ</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer flex items-center gap-1.5 border border-slate-200"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>In Phiếu Thu</span>
              </button>
              {isInvoicePayable(selectedInvoice) && (
                <button
                  type="button"
                  onClick={() => {
                    const inv = selectedInvoice;
                    setSelectedInvoice(null);
                    setPaymentModalInvoice(inv);
                  }}
                  className="px-4 py-2 font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Thanh Toán Ngay</span>
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Payment Gateway Modal (MoMo, VNPay, VietQR) */}
      {paymentModalInvoice && (
        <PaymentModal
          isOpen={!!paymentModalInvoice}
          onClose={() => setPaymentModalInvoice(null)}
          invoice={paymentModalInvoice}
          onSuccess={handlePaymentSuccess}
        />
      )}
    </div>
  );
}
