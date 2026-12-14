export function sanitizeDecimalInput(raw) {
  const cleaned = String(raw ?? '').replace(/[^0-9.]/g, '');
  if (!cleaned) return '';
  const dotIndex = cleaned.indexOf('.');
  if (dotIndex === -1) {
    return cleaned.replace(/^0+(?=\d)/, '');
  }
  const intPart = cleaned.slice(0, dotIndex).replace(/^0+(?=\d)/, '') || '0';
  const fracPart = cleaned.slice(dotIndex + 1).replace(/\./g, '');
  return `${intPart}.${fracPart}`;
}

export function formatNumericInputValue(value) {
  if (value === '' || value == null) return '';
  return sanitizeDecimalInput(String(value));
}

export function toNumberOrZero(value) {
  if (value === '' || value == null) return 0;
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}
