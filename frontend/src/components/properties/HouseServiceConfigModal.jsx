import { useState, useEffect } from 'react';
import {
  DollarSign,
  Plus,
  Save,
  CheckCircle2,
  X,
  Building2,
  Zap,
  Droplets,
  Wifi,
  Trash2,
  Bike,
  Sparkles,
  Lock,
  RotateCcw
} from 'lucide-react';
import Modal from '../shared/Modal';
import { useData } from '../../shared/data/RentalDataContext';
import { useAuth } from '../../features/auth/AuthContext';

export default function HouseServiceConfigModal({ isOpen, onClose, houseCode, houseName }) {
  const { user } = useAuth();
  const {
    houseServiceConfigs,
    updateHouseServiceConfig,
    addHouseServiceConfig,
    deleteHouseServiceConfig,
    boardingHouses = []
  } = useData();

  const role = user?.role || 'STAFF';
  const isStaff = role === 'STAFF';
  const staffHouseCode = user?.houseCode || (user?.username === 'staff2' ? 'CS-02' : 'CS-01');

  // Xác định mã cơ sở mục tiêu được phép xem
  const initialCode = houseCode || (isStaff ? staffHouseCode : 'CS-01') || 'CS-01';
  const [activeHouseCode, setActiveHouseCode] = useState(initialCode);
  const [editingValues, setEditingValues] = useState({});
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [saveToast, setSaveToast] = useState(null);

  // New service form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newServiceName, setNewServiceName] = useState('');
  const [newCalcType, setNewCalcType] = useState('METER');
  const [newUnitPrice, setNewUnitPrice] = useState('');

  // Luôn đồng bộ activeHouseCode khi mở modal hoặc chọn cơ sở khác
  useEffect(() => {
    if (houseCode) {
      setActiveHouseCode(houseCode);
    } else if (isStaff) {
      setActiveHouseCode(staffHouseCode || 'CS-01');
    }
    if (!isOpen) {
      setEditingValues({});
      setShowAddForm(false);
    }
  }, [houseCode, isOpen, isStaff, staffHouseCode]);

  const currentConfigs = houseServiceConfigs.filter(
    (c) => c.houseCode === activeHouseCode
  );

  const isConfigDirty = (cfg) =>
    editingValues[cfg.id] !== undefined && Number(editingValues[cfg.id]) !== Number(cfg.unitPrice);

  const dirtyConfigs = currentConfigs.filter(isConfigDirty);

  const currentHouse = boardingHouses.find((h) => (h.code || `CS-${h.id}`) === activeHouseCode);
  const displayHouseName = currentHouse?.name || houseName || (
    activeHouseCode === 'CS-01'
      ? 'Nhà Trọ Cầu Giấy - Cơ Sở 1'
      : activeHouseCode === 'CS-02'
        ? 'Nhà Trọ Bách Khoa - Cơ Sở 2'
        : 'Nhà Trọ Đống Đa - Cơ Sở 3'
  );

  const handlePriceChange = (configId, value) => {
    const numeric = value.replace(/\D/g, '');
    setEditingValues((prev) => ({
      ...prev,
      [configId]: numeric
    }));
  };

      const handleRestoreConfig = (configId) => {
        setEditingValues((prev) => {
          const next = { ...prev };
          delete next[configId];
          return next;
        });
      };

      const handleRestoreAll = () => {
        setEditingValues((prev) => {
          const next = { ...prev };
          currentConfigs.forEach((cfg) => {
            delete next[cfg.id];
          });
          return next;
        });
      };

      const handleSaveAllChanges = async () => {
        if (dirtyConfigs.length === 0 || isSavingAll) return;
        setIsSavingAll(true);
        try {
          const savedIds = [];
          for (const cfg of dirtyConfigs) {
            const newPrice = Number(editingValues[cfg.id]);
            await updateHouseServiceConfig(cfg.id, newPrice, cfg.calculationType);
            savedIds.push(cfg.id);
          }
          setEditingValues((prev) => {
            const next = { ...prev };
            savedIds.forEach((id) => delete next[id]);
            return next;
          });
          const msg =
            dirtyConfigs.length === 1
              ? `Đã lưu đơn giá mới cho "${dirtyConfigs[0].serviceName}": ${Number(editingValues[dirtyConfigs[0].id]).toLocaleString('vi-VN')} đ`
              : `Đã lưu thành công ${dirtyConfigs.length} mục biểu giá dịch vụ cho ${activeHouseCode}`;
          setSaveToast(msg);
          setTimeout(() => setSaveToast(null), 3500);
        } catch (error) {
          window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
        } finally {
          setIsSavingAll(false);
        }
      };

  const handleDeleteConfig = async (config) => {
      try {
        // Kiểm tra an toàn: Không cho phép xóa dịch vụ công tơ điện nước bắt buộc
        const isProtected = isMandatoryService(config);
        if (isProtected) {
          alert(`Dịch vụ "${config.serviceName}" là dịch vụ đo lường công tơ bắt buộc theo hợp đồng, không thể xóa! Bạn chỉ có thể điều chỉnh đơn giá.`);
          return;
        }

          if (window.confirm(`Bạn có chắc chắn muốn xóa dịch vụ "${config.serviceName}" khỏi biểu giá của ${displayHouseName} (${activeHouseCode})?\n\nLưu ý: Các hóa đơn xuất từ tháng sau sẽ không còn tính phí dịch vụ này.`)) {
            await deleteHouseServiceConfig(config.id);
            handleRestoreConfig(config.id);
            setSaveToast(`Đã xóa dịch vụ "${config.serviceName}" khỏi ${activeHouseCode}`);
            setTimeout(() => setSaveToast(null), 3500);
          }
        } catch (error) {
          window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
          return { success: false, error: error.message };
        }
      };

  const handleAddNewService = async (e) => {
      try {
        e.preventDefault();
        if (!newServiceName || !newUnitPrice) return;

        const bId = currentHouse?.id || (activeHouseCode === 'CS-01' ? 1 : activeHouseCode === 'CS-02' ? 2 : 3);

        await addHouseServiceConfig({
          boardingHouseId: bId,
          houseCode: activeHouseCode,
          serviceName: newServiceName,
          calculationType: newCalcType,
          unitPrice: Number(newUnitPrice)
        });

        setNewServiceName('');
        setNewUnitPrice('');
        setShowAddForm(false);
        setSaveToast(`Đã bổ sung dịch vụ mới "${newServiceName}" vào cơ sở ${activeHouseCode}`);
        setTimeout(() => setSaveToast(null), 3500);
      } catch (error) {
        window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
        return { success: false, error: error.message };
      }
    };

const isMandatoryService = (cfg) => {
  const lower = (cfg.serviceName || '').toLowerCase();
  return cfg.calculationType === 'METER' || lower.includes('điện') || lower.includes('nước');
};

const getServiceIcon = (name) => {
  const lower = (name || '').toLowerCase();
  if (lower.includes('điện')) return <Zap className="w-4 h-4 text-amber-500" />;
  if (lower.includes('nước')) return <Droplets className="w-4 h-4 text-blue-500" />;
  if (lower.includes('wifi') || lower.includes('internet')) return <Wifi className="w-4 h-4 text-indigo-500" />;
  if (lower.includes('rác') || lower.includes('vệ sinh')) return <Trash2 className="w-4 h-4 text-emerald-500" />;
  if (lower.includes('xe')) return <Bike className="w-4 h-4 text-purple-500" />;
  return <Sparkles className="w-4 h-4 text-slate-500" />;
};

return (
  <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-2xl">
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
            <DollarSign className="w-5 h-5 text-purple-600" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
              <span>Cài Đặt Biểu Giá Dịch Vụ Chi Nhánh (UC-S01B)</span>
              <span className="px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 text-xs font-bold font-mono">
                house_service_configs
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Đơn giá được áp dụng tự động khi chốt công tơ và xuất hóa đơn hàng tháng cho cơ sở
            </p>
          </div>
        </div>
        <button onClick={onClose} aria-label="Đóng" className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Facility Selector: Staff chỉ thấy cơ sở của mình, Admin có thể chuyển tab */}
      {isStaff ? (
        <div className="p-3 bg-purple-50/90 border border-purple-200 rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500 font-bold uppercase tracking-wider">Cơ sở đang cấu hình:</div>
              <div className="font-extrabold text-purple-950 text-sm">
                {displayHouseName}
              </div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 text-[11px] font-extrabold border border-purple-200">
            {activeHouseCode} • Chi nhánh của bạn
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1 rounded-xl text-xs font-bold">
          {(boardingHouses.length > 0
            ? boardingHouses.map((h) => ({
                code: h.code || `CS-${h.id}`,
                name: h.name || h.code || `Cơ sở ${h.id}`
              }))
            : [
                { code: 'CS-01', name: 'Cơ Sở 1 - Cầu Giấy' },
                { code: 'CS-02', name: 'Cơ Sở 2 - Bách Khoa' },
                { code: 'CS-03', name: 'Cơ Sở 3 - Đống Đa' }
              ]
          ).map((h) => (
            <button
              key={h.code}
              type="button"
              onClick={() => setActiveHouseCode(h.code)}
              className={`flex-1 min-w-[140px] py-1.5 px-3 rounded-lg transition-all cursor-pointer ${activeHouseCode === h.code
                  ? 'bg-white text-purple-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              {h.name}
            </button>
          ))}
        </div>
      )}

      {/* Toast Save Alert */}
      {saveToast && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* Services List Table */}
      <div className="space-y-2.5">
        {currentConfigs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            Chưa có biểu giá dịch vụ nào cho cơ sở này. Bấm vào nút bên dưới để thêm mới.
          </div>
        ) : (
          currentConfigs.map((cfg) => {
            const currentInputValue = editingValues[cfg.id] !== undefined
              ? editingValues[cfg.id]
              : String(cfg.unitPrice);

            const isProtected = isMandatoryService(cfg);
            const isDirty = isConfigDirty(cfg);

            return (
              <div
                key={cfg.id}
                className={`p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-all border ${isDirty
                    ? 'bg-amber-50/50 border-amber-400 ring-1 ring-amber-300/70 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100/70 border-slate-200/80'
                  }`}
              >
                <div className="flex items-center gap-3">
                    <div
                      className={`w-8 h-8 rounded-lg bg-white border flex items-center justify-center shrink-0 shadow-2xs ${isDirty ? 'border-amber-300' : 'border-slate-200'
                        }`}
                    >
                      {getServiceIcon(cfg.serviceName)}
                    </div>
                    <div>
                        <div className="font-extrabold text-slate-900 text-sm flex items-center gap-2 flex-wrap">
                          <span>{cfg.serviceName}</span>
                          {isProtected && (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200"
                              title="Dịch vụ đo lường bắt buộc theo công tơ"
                            >
                              <Lock className="w-2.5 h-2.5" />
                              <span>Bắt buộc</span>
                            </span>
                          )}
                          {isDirty && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                              Đã chỉnh sửa (gốc: {Number(cfg.unitPrice).toLocaleString('vi-VN')} đ)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-slate-500 text-[11px]">
                          <span>Kiểu tính:</span>
                          <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100">
                            {cfg.calculationType === 'METER'
                              ? 'METER (Theo chỉ số công tơ)'
                              : cfg.calculationType === 'PER_CAPITA'
                                ? 'PER_CAPITA (Theo đầu người)'
                                : 'PER_ROOM (Cố định/phòng)'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:justify-end">
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={Number(currentInputValue || 0).toLocaleString('vi-VN')}
                            onChange={(e) => handlePriceChange(cfg.id, e.target.value)}
                            className={`h-8 w-32 px-3 bg-white border rounded-lg font-mono font-bold text-right text-xs focus:outline-none transition-colors ${isDirty
                                ? 'border-amber-400 text-amber-900 focus:border-amber-500 ring-1 ring-amber-200'
                                : 'border-slate-300 text-purple-700 focus:border-purple-500'
                              }`}
                          />
                          <span className="text-[10px] text-slate-400 font-bold ml-1.5">VNĐ</span>
                        </div>

                        {/* Nút Khôi phục giá trị trước khi chỉnh sửa */}
                        {isDirty && (
                          <button
                            type="button"
                            onClick={() => handleRestoreConfig(cfg.id)}
                            disabled={isSavingAll}
                            className="h-8 shrink-0 whitespace-nowrap px-2.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                            title={`Khôi phục về giá đã lưu trước đó (${Number(cfg.unitPrice).toLocaleString('vi-VN')} đ)`}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Khôi phục</span>
                          </button>
                        )}

                        {/* Nút Xóa dịch vụ */}
                        {isProtected ? (
                          <button
                            type="button"
                            disabled
                            className="p-1.5 text-slate-300 bg-slate-100 rounded-lg cursor-not-allowed border border-slate-200"
                            title="Dịch vụ đo lường công tơ bắt buộc theo hợp đồng, không thể xóa"
                          >
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDeleteConfig(cfg)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer border border-transparent hover:border-red-200"
                            title={`Xóa dịch vụ "${cfg.serviceName}" khỏi cơ sở ${activeHouseCode}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    );
            })
          )}
                  </div>

                  {/* Add Service Section */}
                  {!showAddForm ? (
                    <button
                      type="button"
                      onClick={() => setShowAddForm(true)}
                      className="w-full py-2.5 bg-slate-50 hover:bg-purple-50 hover:text-purple-700 text-slate-700 font-bold text-xs rounded-xl border border-dashed border-slate-300 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Thêm Dịch Vụ Mới Cho Cơ Sở Này</span>
                    </button>
                  ) : (
                    <form onSubmit={handleAddNewService} className="p-4 bg-purple-50/50 border border-purple-200 rounded-xl space-y-3 text-xs">
                      <div className="font-bold text-purple-950 flex items-center justify-between">
                        <span>Thêm loại dịch vụ mới cho {displayHouseName}:</span>
                        <button type="button" onClick={() => setShowAddForm(false)} className="text-slate-400 hover:text-slate-700">
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Tên dịch vụ *</label>
                          <input
                            type="text"
                            required
                            placeholder="Ví dụ: Phí gửi ô tô"
                            value={newServiceName}
                            onChange={(e) => setNewServiceName(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Phương thức tính *</label>
                          <select
                            value={newCalcType}
                            onChange={(e) => setNewCalcType(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                          >
                            <option value="METER">METER (Theo đồng hồ đo)</option>
                            <option value="PER_CAPITA">PER_CAPITA (Theo đầu người)</option>
                            <option value="PER_ROOM">PER_ROOM (Cố định theo phòng)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Đơn giá (VNĐ) *</label>
                          <input
                            type="number"
                            required
                            placeholder="Ví dụ: 800000"
                            value={newUnitPrice}
                            onChange={(e) => setNewUnitPrice(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowAddForm(false)}
                          className="px-3 py-1.5 bg-slate-100 text-slate-700 font-bold rounded-lg"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-1.5 bg-purple-600 text-white font-bold rounded-lg shadow-xs hover:bg-purple-700"
                        >
                          Lưu Dịch Vụ Mới
                        </button>
                      </div>
                    </form>
                  )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center gap-2 text-xs">
                        {dirtyConfigs.length > 0 && (
                          <>
                            <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 font-bold">
                              Đang chỉnh sửa {dirtyConfigs.length} mục
                            </span>
                            <button
                              type="button"
                              onClick={handleRestoreAll}
                              disabled={isSavingAll}
                              className="h-8 shrink-0 whitespace-nowrap px-2.5 text-amber-800 hover:text-amber-950 hover:bg-amber-100 rounded-lg font-bold transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Khôi phục tất cả</span>
                            </button>
                          </>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={handleSaveAllChanges}
                          disabled={dirtyConfigs.length === 0 || isSavingAll}
                          className={`h-8 shrink-0 whitespace-nowrap px-5 font-bold text-xs rounded-xl shadow-md transition-all inline-flex items-center justify-center gap-1.5 ${dirtyConfigs.length > 0 && !isSavingAll
                              ? 'bg-purple-600 hover:bg-purple-700 text-white cursor-pointer'
                              : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                            }`}
                        >
                          <Save className="w-4 h-4" />
                          <span>
                            {isSavingAll
                              ? 'Đang lưu...'
                              : dirtyConfigs.length > 0
                                ? `Lưu Thay Đổi (${dirtyConfigs.length})`
                                : 'Lưu Thay Đổi'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={onClose}
                          className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer"
                        >
                          Đóng Cài Đặt
                        </button>
                      </div>
                    </div>
                  </div>
                </Modal>
                );
}
