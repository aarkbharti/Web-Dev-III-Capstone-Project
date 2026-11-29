/**
 * In-process per-slot mutex to serialize overlapping reservation checks & writes
 * cleanly even when running against standalone MongoDB without replica sets.
 */
const slotQueues = new Map();

async function withSlotLock(slotId, fn) {
  const key = String(slotId);
  const previous = slotQueues.get(key) || Promise.resolve();

  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });

  const chained = previous.then(() => current);
  slotQueues.set(key, chained);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (slotQueues.get(key) === chained) {
      slotQueues.delete(key);
    }
  }
}

module.exports = { withSlotLock };
