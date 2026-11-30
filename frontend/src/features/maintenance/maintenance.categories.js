import { Armchair, Droplets, Trash2, Wrench, Zap } from 'lucide-react';

export const MAINTENANCE_CATEGORIES = [
  { id: 'ELECTRICITY', shortLabel: 'Điện', label: 'Điện (đèn, điều hòa, ổ cắm)', icon: Zap, color: 'text-amber-800 bg-amber-50 border-amber-200', border: 'border-amber-400' },
  { id: 'WATER', shortLabel: 'Nước', label: 'Nước (vòi, rò rỉ, bồn cầu)', icon: Droplets, color: 'text-blue-800 bg-blue-50 border-blue-200', border: 'border-blue-400' },
  { id: 'FURNITURE', shortLabel: 'Nội thất', label: 'Nội thất (khóa cửa, giường, tủ)', icon: Armchair, color: 'text-emerald-800 bg-emerald-50 border-emerald-200', border: 'border-emerald-400' },
  { id: 'SANITATION', shortLabel: 'Vệ sinh', label: 'Vệ sinh và môi trường', icon: Trash2, color: 'text-violet-800 bg-violet-50 border-violet-200', border: 'border-violet-400' },
  { id: 'OTHER', shortLabel: 'Khác', label: 'Sự cố khác', icon: Wrench, color: 'text-slate-700 bg-slate-50 border-slate-200', border: 'border-slate-300' },
];

const normalizeCategoryText = value => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .toLowerCase();

const inferMaintenanceCategory = text => {
  const normalized = normalizeCategoryText(text);
  if (!normalized) return null;

  if (/\b(dien|den|chay|chap|cau dao|o cam|day dien|quat|dieu hoa|may lanh)\b/.test(normalized)) return 'ELECTRICITY';
  if (/\b(nuoc|voi|ro ri|ro nuoc|bon cau|bon rua|voi sen|ong nuoc|thiet bi nuoc)\b/.test(normalized)) return 'WATER';
  if (/\b(noi that|giuong|tu do|ban|ghe|khoa|cua|rem)\b/.test(normalized)) return 'FURNITURE';
  if (/\b(ve sinh|rac|con trung|mui hoi|cong tac|cong thoat)\b/.test(normalized)) return 'SANITATION';
  return null;
};

export const getMaintenanceCategory = (id, text = '') => {
  const normalizedId = String(id || '').trim().toUpperCase();
  const category = MAINTENANCE_CATEGORIES.find(item => item.id === normalizedId);
  if (category && category.id !== 'OTHER') return category;

  const inferredId = inferMaintenanceCategory(text);
  return MAINTENANCE_CATEGORIES.find(item => item.id === inferredId)
    || category
    || MAINTENANCE_CATEGORIES.at(-1);
};
