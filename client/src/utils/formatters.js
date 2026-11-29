const CURRENCY_SYMBOLS = {
  USD: '$',
  INR: '₹',
  EUR: '€',
  GBP: '£',
};

export function formatMoney(amount, currency = 'USD') {
  const symbol = CURRENCY_SYMBOLS[currency] || '$';
  const num = Number(amount || 0);
  return `${symbol}${num.toFixed(2)}`;
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toLocalDateTimeInput(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function formatDurationMinutes(mins) {
  const total = Math.max(0, Math.round(Number(mins || 0)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatAmenity(key) {
  const labels = {
    covered: 'Covered',
    ev_charging: 'EV Charging',
    cctv: 'CCTV',
    security_24_7: '24/7 Security',
    accessible: 'Accessible',
    valet: 'Valet',
  };
  return labels[key] || key;
}

export function formatVehicleType(type) {
  const labels = {
    car: 'Car',
    ev: 'EV',
    bike: 'Bike',
    accessible: 'Accessible',
  };
  return labels[type] || type;
}
