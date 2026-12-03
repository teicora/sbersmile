export function extractRuLocalDigits(raw: string): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length >= 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    return digits.slice(1, 11);
  }
  return digits.slice(0, 10);
}

export function normalizePhone(raw: string): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  let value = digits;
  if (value.length === 11 && value.startsWith('8')) {
    value = '7' + value.slice(1);
  } else if (value.length === 10) {
    value = '7' + value;
  }
  return '+' + value;
}

export function isCompleteRuPhone(raw: string): boolean {
  const normalized = normalizePhone(raw);
  return /^\+7\d{10}$/.test(normalized);
}
