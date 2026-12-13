import { useState } from 'react';
import {
  Layers,
  Lock,
  User,
  CheckCircle2,
  ArrowRight,
  Building2,
  UserCheck,
  CreditCard,
  Sparkles,
  Phone,
  Mail,
  Camera,
  Upload,
  MapPin,
  X
} from 'lucide-react';
import { useAuth } from '../AuthContext';
import { Navigate, useNavigate } from 'react-router-dom';
import CameraCaptureModal from '../../../components/shared/CameraCaptureModal';

function compressImageToDataUrl(file, maxWidth = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('Chưa chọn tệp ảnh'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Không đọc được định dạng ảnh hợp lệ'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh'));
    reader.readAsDataURL(file);
  });
}

const EMPTY_REG = {
  fullName: '',
  username: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  identityCard: '',
  hometown: '',
  cccdFrontUrl: '',
  cccdBackUrl: ''
};

export default function LoginPage() {
  const [authMode, setAuthMode] = useState('LOGIN'); // 'LOGIN' | 'REGISTER'
  const [selectedRole, setSelectedRole] = useState('STAFF'); // 'STAFF' | 'TENANT'

  // Login Form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Register Form
  const [regData, setRegData] = useState(EMPTY_REG);
  const [cameraSide, setCameraSide] = useState(null); // null | 'front' | 'back'

  const { user, login, register, submitting } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleCccdFileChange = async (side, file) => {
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setRegData((prev) => ({
        ...prev,
        [side === 'front' ? 'cccdFrontUrl' : 'cccdBackUrl']: dataUrl
      }));
    } catch (err) {
      setError(err.message || 'Ảnh CCCD không hợp lệ.');
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const res = await login(username, password);
    if (res?.success) {
      navigate('/');
    } else {
      setError(res?.error || 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.');
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const trimmedName = String(regData.fullName || '').trim();
    const trimmedUser = String(regData.username || '').trim();
    const trimmedEmail = String(regData.email || '').trim().toLowerCase();
    const cleanedPhone = String(regData.phone || '').trim().replace(/[\s.-]/g, '');
    const cleanedCccd = String(regData.identityCard || '').trim().replace(/\s+/g, '');
    const trimmedHometown = String(regData.hometown || '').trim();

    if (!trimmedName || !trimmedUser || !trimmedEmail || !cleanedPhone || !regData.password) {
      setError('Vui lòng điền đầy đủ Họ tên, Tên đăng nhập, Số điện thoại, Email và Mật khẩu.');
      return;
    }

    if (trimmedUser.length < 3 || /\s/.test(trimmedUser)) {
      setError('Tên đăng nhập phải có ít nhất 3 ký tự và không chứa khoảng trắng.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Địa chỉ Email không hợp lệ.');
      return;
    }

    if (!/^(0|\+84)\d{9,10}$/.test(cleanedPhone)) {
      setError('Số điện thoại phải gồm 10–11 chữ số hợp lệ (bắt đầu bằng 0 hoặc +84).');
      return;
    }

    if (!/^\d{12}$/.test(cleanedCccd)) {
      setError('Số CCCD gắn chip phải gồm đúng 12 chữ số.');
      return;
    }

    if (!trimmedHometown) {
      setError('Vui lòng nhập Quê quán / Địa chỉ thường trú.');
      return;
    }

    if (!regData.cccdFrontUrl || !regData.cccdBackUrl) {
      setError('Vui lòng chụp hoặc tải lên đủ ảnh CCCD 2 mặt (Mặt trước và Mặt sau).');
      return;
    }

    if (String(regData.password).length < 6) {
      setError('Mật khẩu phải có độ dài tối thiểu 6 ký tự.');
      return;
    }

    if (regData.password !== regData.confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    const res = await register({
      role: selectedRole,
      fullName: trimmedName,
      username: trimmedUser,
      email: trimmedEmail,
      phone: cleanedPhone,
      password: regData.password,
      identityCard: cleanedCccd,
      hometown: trimmedHometown,
      permanentAddress: trimmedHometown,
      cccdFrontUrl: regData.cccdFrontUrl,
      cccdBackUrl: regData.cccdBackUrl
    });

    if (res?.success) {
      if (res?.pendingKyc) {
        setSuccessMsg(
          'Hồ sơ Chủ trọ và ảnh CCCD 2 mặt đã được gửi tới Quản trị viên (Admin). Bạn sẽ đăng nhập được ngay sau khi Admin phê duyệt KYC!'
        );
        setUsername(trimmedUser);
        setPassword('');
        setRegData(EMPTY_REG);
        setAuthMode('LOGIN');
      } else {
        setSuccessMsg('Đăng ký tài khoản Khách Thuê thành công! Đang chuyển hướng...');
        setTimeout(() => {
          navigate('/');
        }, 1200);
      }
    } else {
      setError(res?.error || 'Đăng ký không thành công. Vui lòng kiểm tra lại thông tin.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-1/6 left-1/5 w-96 h-96 bg-purple-300/40 rounded-full blur-3xl pointer-events-none float-orb-1"></div>
      <div className="absolute bottom-1/6 right-1/5 w-96 h-96 bg-blue-300/40 rounded-full blur-3xl pointer-events-none float-orb-2"></div>
      <div className="absolute top-1/2 right-1/3 w-64 h-64 bg-indigo-200/30 rounded-full blur-2xl pointer-events-none"></div>

      <div className="w-full max-w-xl bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-3xl p-5 sm:p-8 shadow-2xl relative z-10 modal-content-spring my-8">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-600 flex items-center justify-center text-white mx-auto shadow-xl shadow-purple-500/25 mb-3 transition-transform duration-300 hover:scale-110 hover:rotate-3">
            <Layers className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Hệ Thống Quản Lý Chuỗi Nhà Trọ</h1>
          <p className="text-xs text-slate-500 font-medium mt-1">Cổng đăng nhập & đăng ký Microservices Cloud</p>
        </div>

        {/* Tab Toggle Login / Register */}
        <div className="flex p-1 bg-slate-100 rounded-2xl mb-6">
          <button
            type="button"
            onClick={() => { setAuthMode('LOGIN'); setError(''); setSuccessMsg(''); }}
            className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 ${
              authMode === 'LOGIN'
                ? 'bg-white text-purple-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Đăng Nhập</span>
          </button>
          <button
            type="button"
            onClick={() => { setAuthMode('REGISTER'); setError(''); setSuccessMsg(''); }}
            className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 ${
              authMode === 'REGISTER'
                ? 'bg-white text-purple-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Đăng Ký Tài Khoản</span>
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold text-center stagger-item">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold text-center stagger-item flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {authMode === 'LOGIN' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Tên đăng nhập / Email</label>
              <div className="relative group">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 transition-colors group-focus-within:text-purple-600" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-slate-50/80 border border-slate-200/80 rounded-xl pl-9 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 transition-all duration-200"
                  placeholder="admin, staff hoặc tenant"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Mật khẩu</label>
              <div className="relative group">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 transition-colors group-focus-within:text-purple-600" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-50/80 border border-slate-200/80 rounded-xl pl-9 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 transition-all duration-200"
                  placeholder="••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold text-sm rounded-xl shadow-lg shadow-purple-600/25 transition-all flex items-center justify-center gap-2 btn-press disabled:opacity-60"
            >
              <span>{submitting ? 'Đang xác thực...' : 'Đăng Nhập Vào Hệ Thống'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            {/* Chọn vai trò */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">Chọn Loại Tài Khoản:</label>
              <div className="grid grid-cols-2 gap-3">
                <div
                  onClick={() => { setSelectedRole('STAFF'); setError(''); }}
                  className={`p-3 rounded-2xl border-2 cursor-pointer transition-all ${
                    selectedRole === 'STAFF'
                      ? 'border-purple-600 bg-purple-50/70 text-purple-900 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Building2 className={`w-4 h-4 ${selectedRole === 'STAFF' ? 'text-purple-600' : 'text-slate-400'}`} />
                    <span className="font-bold text-xs">Chủ Trọ / Quản Lý</span>
                  </div>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    Gửi hồ sơ CCCD cho Admin duyệt mới được đăng nhập
                  </p>
                </div>

                <div
                  onClick={() => { setSelectedRole('TENANT'); setError(''); }}
                  className={`p-3 rounded-2xl border-2 cursor-pointer transition-all ${
                    selectedRole === 'TENANT'
                      ? 'border-blue-600 bg-blue-50/70 text-blue-900 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <UserCheck className={`w-4 h-4 ${selectedRole === 'TENANT' ? 'text-blue-600' : 'text-slate-400'}`} />
                    <span className="font-bold text-xs">Khách Thuê Phòng</span>
                  </div>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    Khởi tạo hồ sơ cư dân, tìm phòng & đặt cọc ngay
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Họ và tên *</label>
                <input
                  type="text"
                  required
                  value={regData.fullName}
                  onChange={(e) => setRegData({ ...regData, fullName: e.target.value })}
                  className="w-full bg-slate-50/80 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
                  placeholder="Nguyễn Văn A"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tên đăng nhập *</label>
                <input
                  type="text"
                  required
                  value={regData.username}
                  onChange={(e) => setRegData({ ...regData, username: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                  className="w-full bg-slate-50/80 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
                  placeholder="nguyenvana"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Số điện thoại *</label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={regData.phone}
                    onChange={(e) => setRegData({ ...regData, phone: e.target.value })}
                    className="w-full bg-slate-50/80 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
                    placeholder="0912345678"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email *</label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={regData.email}
                    onChange={(e) => setRegData({ ...regData, email: e.target.value })}
                    className="w-full bg-slate-50/80 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
                    placeholder="vana@gmail.com"
                  />
                </div>
              </div>
            </div>

            {/* Định danh CCCD + Quê quán + Ảnh 2 mặt CCCD (bắt buộc cho cả STAFF và TENANT) */}
            <div className={`p-3.5 rounded-2xl border space-y-3 ${selectedRole === 'STAFF' ? 'bg-purple-50/50 border-purple-200/80' : 'bg-blue-50/50 border-blue-200/80'}`}>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <CreditCard className={`w-3.5 h-3.5 ${selectedRole === 'STAFF' ? 'text-purple-600' : 'text-blue-600'}`} />
                  <span>Định Danh CCCD & Ảnh 2 Mặt *</span>
                </label>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${selectedRole === 'STAFF' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                  {selectedRole === 'STAFF' ? 'Admin Duyệt KYC' : 'Hồ Sơ Cư Dân'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Số CCCD (12 chữ số) *</label>
                  <input
                    type="text"
                    required
                    value={regData.identityCard}
                    onChange={(e) => setRegData({ ...regData, identityCard: e.target.value.replace(/\D/g, '').slice(0, 12) })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 font-mono focus:outline-none focus:border-purple-500"
                    placeholder="001201012345"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Quê quán / Thường trú *</label>
                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={regData.hometown}
                      onChange={(e) => setRegData({ ...regData, hometown: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-500"
                      placeholder="VD: Nam Định"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { key: 'front', label: 'Ảnh CCCD Mặt Trước *', value: regData.cccdFrontUrl },
                  { key: 'back', label: 'Ảnh CCCD Mặt Sau *', value: regData.cccdBackUrl }
                ].map((side) => (
                  <div key={side.key} className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
                    <div className="text-[11px] font-bold text-slate-700">{side.label}</div>
                    {side.value ? (
                      <div className="relative rounded-lg overflow-hidden border border-emerald-200 bg-slate-50">
                        <img src={side.value} alt={side.label} className="w-full h-20 object-cover" />
                        <button
                          type="button"
                          onClick={() => setRegData((prev) => ({ ...prev, [side.key === 'front' ? 'cccdFrontUrl' : 'cccdBackUrl']: '' }))}
                          className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/75 text-white hover:bg-rose-600 transition"
                          title="Xóa ảnh"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="h-20 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 flex items-center justify-center text-[11px] text-slate-400">
                        Chưa có ảnh
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer transition">
                        <Upload className="w-3 h-3" />
                        <span>Chọn ảnh</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleCccdFileChange(side.key, e.target.files?.[0])}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setCameraSide(side.key)}
                        className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold cursor-pointer transition"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Chụp ảnh</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[10px] text-slate-500 leading-snug">
                {selectedRole === 'STAFF'
                  ? '🛡️ Tài khoản Chủ trọ mới sẽ ở trạng thái Chờ duyệt KYC cho tới khi Quản trị viên kiểm tra CCCD 2 mặt và phê duyệt.'
                  : '🪪 Thông tin CCCD, Quê quán và Ảnh 2 mặt sẽ được lưu trực tiếp vào hồ sơ Khách thuê để dùng khi giữ phòng và ký hợp đồng.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mật khẩu *</label>
                <input
                  type="password"
                  required
                  value={regData.password}
                  onChange={(e) => setRegData({ ...regData, password: e.target.value })}
                  className="w-full bg-slate-50/80 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
                  placeholder="••••••"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Xác nhận mật khẩu *</label>
                <input
                  type="password"
                  required
                  value={regData.confirmPassword}
                  onChange={(e) => setRegData({ ...regData, confirmPassword: e.target.value })}
                  className="w-full bg-slate-50/80 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
                  placeholder="••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold text-sm rounded-xl shadow-lg shadow-purple-600/25 transition-all flex items-center justify-center gap-2 btn-press disabled:opacity-60"
            >
              <span>{submitting ? 'Đang gửi hồ sơ...' : 'Đăng Ký & Gửi Hồ Sơ'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>

      <CameraCaptureModal
        isOpen={Boolean(cameraSide)}
        onClose={() => setCameraSide(null)}
        title={cameraSide === 'front' ? 'Chụp CCCD Mặt Trước' : 'Chụp CCCD Mặt Sau'}
        subtitle="Đưa thẻ CCCD vào giữa khung hình rõ nét rồi nhấn Chụp ảnh."
        guideType="cccd"
        fileNamePrefix={cameraSide === 'front' ? 'cccd_front' : 'cccd_back'}
        onCapture={async (file) => {
          const target = cameraSide || 'front';
          setCameraSide(null);
          await handleCccdFileChange(target, file);
        }}
      />
    </div>
  );
}
