export default function StatusBadge({ status, context = 'reservation' }) {
  let cls = 'status-badge ';
  if (context === 'lot' && status === 'occupied') {
    cls += 'status-lot-occupied';
  } else {
    cls += `status-${status}`;
  }

  return <span className={cls}>{status}</span>;
}
