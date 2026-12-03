export function getHouseFullAddress(h) {
  return typeof h?.address === 'string' && h.address.trim()
    ? h.address.trim()
    : 'Chưa cập nhật địa chỉ';
}

export function composeHouseAddress({ detail = '', street = '', district = '' } = {}) {
  return [detail, street, district]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');
}

export function parseHouseAddress(address = '') {
  const parts = String(address || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    return {
      detail: parts.slice(0, -2).join(', '),
      street: parts[parts.length - 2],
      district: parts[parts.length - 1],
    };
  }
  if (parts.length === 2) {
    return { detail: '', street: parts[0], district: parts[1] };
  }
  if (parts.length === 1) {
    return { detail: parts[0], street: '', district: '' };
  }
  return { detail: '', street: '', district: '' };
}
