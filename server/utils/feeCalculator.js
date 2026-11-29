/**
 * Calculates parking duration and fee billed in 15-minute increments with a 1-hour minimum.
 */
function calculateParkingFee(startDate, endDate, hourlyRate) {
  const startMs = new Date(startDate).getTime();
  const endMs = new Date(endDate).getTime();
  const diffMs = Math.max(60 * 1000, endMs - startMs);
  const durationMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  const quarterHours = Math.ceil(durationMinutes / 15);
  const billedHours = Math.max(1, quarterHours / 4);
  const amount = Math.round(billedHours * Number(hourlyRate) * 100) / 100;

  return {
    durationMinutes,
    billedHours,
    amount,
  };
}

module.exports = { calculateParkingFee };
