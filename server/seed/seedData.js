const User = require('../models/User');
const Lot = require('../models/Lot');
const Slot = require('../models/Slot');
const Reservation = require('../models/Reservation');
const { connectDB, disconnectDB } = require('../config/db');
const { calculateParkingFee } = require('../utils/feeCalculator');

function buildSlotsForLot(lotId, layout) {
  const slots = [];
  for (const group of layout) {
    for (let i = 1; i <= group.count; i += 1) {
      const slotNumber = `${group.prefix}-${String(i).padStart(2, '0')}`;
      slots.push({
        lot: lotId,
        slotNumber,
        floor: group.floor,
        zone: group.zone,
        vehicleType: group.vehicleType,
        hourlyRateOverride: group.rateOverride || null,
        status: group.maintenanceIndex === i ? 'maintenance' : 'available',
        notes: group.maintenanceIndex === i ? 'Sensor calibration' : '',
      });
    }
  }
  return slots;
}

async function seedDatabase({ force = false } = {}) {
  const existingUsers = await User.countDocuments();
  const existingLots = await Lot.countDocuments();

  if (!force && (existingUsers > 0 || existingLots > 0)) {
    return { skipped: true };
  }

  if (force) {
    await Promise.all([
      Reservation.deleteMany({}),
      Slot.deleteMany({}),
      Lot.deleteMany({}),
      User.deleteMany({}),
    ]);
  }

  const [admin, manager1, manager2, driver1, driver2] = await User.create([
    {
      name: 'Maya Lin',
      email: 'admin@parkeasy.app',
      password: 'password123',
      role: 'admin',
      phone: '+1-415-555-0101',
    },
    {
      name: 'Rohan Kapoor',
      email: 'manager@parkeasy.app',
      password: 'password123',
      role: 'lot_manager',
      phone: '+1-415-555-0142',
    },
    {
      name: 'Elena Vance',
      email: 'manager2@parkeasy.app',
      password: 'password123',
      role: 'lot_manager',
      phone: '+1-408-555-0193',
    },
    {
      name: 'Alex Rivera',
      email: 'driver@parkeasy.app',
      password: 'password123',
      role: 'driver',
      phone: '+1-415-555-0188',
      defaultVehicleNumber: 'CA 7TRK 492',
    },
    {
      name: 'Samira Patel',
      email: 'driver2@parkeasy.app',
      password: 'password123',
      role: 'driver',
      phone: '+1-415-555-0174',
      defaultVehicleNumber: 'CA 8EVX 210',
    },
  ]);

  const [lot1, lot2, lot3] = await Lot.create([
    {
      name: 'Market Street Garage',
      code: 'LOT-MK-01',
      address: '740 Market St',
      city: 'San Francisco',
      description: 'Underground garage near Powell transit hub. Entry via Stevenson alley.',
      manager: manager1._id,
      hourlyRate: 4.5,
      currency: 'USD',
      is24Hours: true,
      floors: ['G', 'B1'],
      amenities: ['covered', 'cctv', 'ev_charging', 'security_24_7', 'accessible'],
    },
    {
      name: 'Union Station Deck',
      code: 'LOT-US-02',
      address: '215 Station Plaza',
      city: 'San Francisco',
      description: 'Multi-level commuter deck adjacent to main concourse.',
      manager: manager1._id,
      hourlyRate: 3.5,
      currency: 'USD',
      is24Hours: false,
      openTime: '05:30',
      closeTime: '23:30',
      floors: ['L1', 'L2'],
      amenities: ['cctv', 'accessible', 'security_24_7'],
    },
    {
      name: 'TechPark North Lot',
      code: 'LOT-TP-03',
      address: '1180 Innovation Way',
      city: 'San Jose',
      description: 'Surface & solar canopy parking with fast EV bays.',
      manager: manager2._id,
      hourlyRate: 3.0,
      currency: 'USD',
      is24Hours: true,
      floors: ['G'],
      amenities: ['covered', 'ev_charging', 'accessible'],
    },
  ]);

  const lot1Slots = await Slot.insertMany(
    buildSlotsForLot(lot1._id, [
      { prefix: 'A', count: 6, floor: 'G', zone: 'A', vehicleType: 'car', maintenanceIndex: 6 },
      { prefix: 'E', count: 4, floor: 'G', zone: 'B', vehicleType: 'ev', rateOverride: 6.0 },
      { prefix: 'M', count: 4, floor: 'G', zone: 'C', vehicleType: 'bike', rateOverride: 2.0 },
      { prefix: 'B', count: 4, floor: 'B1', zone: 'A', vehicleType: 'car' },
      { prefix: 'H', count: 2, floor: 'B1', zone: 'B', vehicleType: 'accessible' },
    ])
  );

  const lot2Slots = await Slot.insertMany(
    buildSlotsForLot(lot2._id, [
      { prefix: 'L1', count: 6, floor: 'L1', zone: 'A', vehicleType: 'car' },
      { prefix: 'L1B', count: 2, floor: 'L1', zone: 'B', vehicleType: 'accessible' },
      { prefix: 'L2', count: 6, floor: 'L2', zone: 'A', vehicleType: 'car', maintenanceIndex: 5 },
    ])
  );

  const lot3Slots = await Slot.insertMany(
    buildSlotsForLot(lot3._id, [
      { prefix: 'S', count: 6, floor: 'G', zone: 'A', vehicleType: 'car' },
      { prefix: 'EV', count: 4, floor: 'G', zone: 'B', vehicleType: 'ev', rateOverride: 4.5 },
      { prefix: 'BK', count: 2, floor: 'G', zone: 'C', vehicleType: 'bike', rateOverride: 1.5 },
    ])
  );

  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;

  // Seed historical completed bookings for realistic revenue & occupancy reports
  const completedSpecs = [
    {
      code: 'PK-HIST01',
      driver: driver1._id,
      plate: 'CA 7TRK 492',
      lot: lot1,
      slot: lot1Slots[0],
      daysAgo: 6,
      hours: 3,
    },
    {
      code: 'PK-HIST02',
      driver: driver2._id,
      plate: 'CA 8EVX 210',
      lot: lot1,
      slot: lot1Slots[6], // EV slot
      daysAgo: 5,
      hours: 2.5,
    },
    {
      code: 'PK-HIST03',
      driver: driver1._id,
      plate: 'CA 7TRK 492',
      lot: lot2,
      slot: lot2Slots[0],
      daysAgo: 4,
      hours: 4,
    },
    {
      code: 'PK-HIST04',
      driver: driver2._id,
      plate: 'CA 8EVX 210',
      lot: lot3,
      slot: lot3Slots[6],
      daysAgo: 3,
      hours: 2,
    },
    {
      code: 'PK-HIST05',
      driver: driver1._id,
      plate: 'CA 7TRK 492',
      lot: lot1,
      slot: lot1Slots[1],
      daysAgo: 2,
      hours: 5,
    },
    {
      code: 'PK-HIST06',
      driver: driver2._id,
      plate: 'CA 8EVX 210',
      lot: lot2,
      slot: lot2Slots[2],
      daysAgo: 1,
      hours: 3,
    },
    {
      code: 'PK-HIST07',
      driver: driver1._id,
      plate: 'CA 7TRK 492',
      lot: lot1,
      slot: lot1Slots[7],
      daysAgo: 0.5,
      hours: 2,
    },
  ];

  const reservationDocs = completedSpecs.map((item) => {
    const startTime = new Date(now - item.daysAgo * day);
    const endTime = new Date(startTime.getTime() + item.hours * hour);
    const rate = item.slot.hourlyRateOverride ?? item.lot.hourlyRate;
    const calc = calculateParkingFee(startTime, endTime, rate);

    return {
      bookingCode: item.code,
      driver: item.driver,
      lot: item.lot._id,
      slot: item.slot._id,
      vehicleNumber: item.plate,
      vehicleType: item.slot.vehicleType,
      startTime,
      endTime,
      actualEntryTime: startTime,
      actualExitTime: endTime,
      hourlyRate: rate,
      estimatedFee: calc.amount,
      durationMinutes: calc.durationMinutes,
      billedHours: calc.billedHours,
      finalFee: calc.amount,
      status: 'completed',
      paymentStatus: 'paid',
    };
  });

  // Currently active (parked) sessions
  const activeStart1 = new Date(now - 45 * 60 * 1000);
  const activeEnd1 = new Date(now + 2 * hour);
  const activeSlot1 = lot1Slots[2]; // A-03
  const activeRate1 = activeSlot1.hourlyRateOverride ?? lot1.hourlyRate;

  const activeStart2 = new Date(now - 30 * 60 * 1000);
  const activeEnd2 = new Date(now + 1.5 * hour);
  const activeSlot2 = lot2Slots[1]; // L1-02
  const activeRate2 = activeSlot2.hourlyRateOverride ?? lot2.hourlyRate;

  reservationDocs.push(
    {
      bookingCode: 'PK-ACTV01',
      driver: driver2._id,
      lot: lot1._id,
      slot: activeSlot1._id,
      vehicleNumber: 'CA 8EVX 210',
      vehicleType: activeSlot1.vehicleType,
      startTime: activeStart1,
      endTime: activeEnd1,
      actualEntryTime: activeStart1,
      hourlyRate: activeRate1,
      estimatedFee: calculateParkingFee(activeStart1, activeEnd1, activeRate1).amount,
      status: 'active',
      paymentStatus: 'pending',
    },
    {
      bookingCode: 'PK-ACTV02',
      driver: driver1._id,
      lot: lot2._id,
      slot: activeSlot2._id,
      vehicleNumber: 'CA 7TRK 492',
      vehicleType: activeSlot2.vehicleType,
      startTime: activeStart2,
      endTime: activeEnd2,
      actualEntryTime: activeStart2,
      hourlyRate: activeRate2,
      estimatedFee: calculateParkingFee(activeStart2, activeEnd2, activeRate2).amount,
      status: 'active',
      paymentStatus: 'pending',
    }
  );

  // Reserved upcoming slots
  const resStart1 = new Date(now + 15 * 60 * 1000);
  const resEnd1 = new Date(now + 3 * hour);
  const resSlot1 = lot1Slots[3]; // A-04
  const resRate1 = resSlot1.hourlyRateOverride ?? lot1.hourlyRate;

  const resStart2 = new Date(now + 10 * 60 * 1000);
  const resEnd2 = new Date(now + 2 * hour);
  const resSlot2 = lot3Slots[0]; // S-01
  const resRate2 = resSlot2.hourlyRateOverride ?? lot3.hourlyRate;

  reservationDocs.push(
    {
      bookingCode: 'PK-RSVD01',
      driver: driver1._id,
      lot: lot1._id,
      slot: resSlot1._id,
      vehicleNumber: 'CA 7TRK 492',
      vehicleType: resSlot1.vehicleType,
      startTime: resStart1,
      endTime: resEnd1,
      hourlyRate: resRate1,
      estimatedFee: calculateParkingFee(resStart1, resEnd1, resRate1).amount,
      status: 'reserved',
      paymentStatus: 'pending',
    },
    {
      bookingCode: 'PK-RSVD02',
      driver: driver2._id,
      lot: lot3._id,
      slot: resSlot2._id,
      vehicleNumber: 'CA 8EVX 210',
      vehicleType: resSlot2.vehicleType,
      startTime: resStart2,
      endTime: resEnd2,
      hourlyRate: resRate2,
      estimatedFee: calculateParkingFee(resStart2, resEnd2, resRate2).amount,
      status: 'reserved',
      paymentStatus: 'pending',
    }
  );

  await Reservation.insertMany(reservationDocs);

  await Slot.updateMany(
    { _id: { $in: [activeSlot1._id, activeSlot2._id] } },
    { $set: { status: 'occupied' } }
  );

  return {
    skipped: false,
    counts: {
      users: 5,
      lots: 3,
      slots: lot1Slots.length + lot2Slots.length + lot3Slots.length,
      reservations: reservationDocs.length,
    },
  };
}

if (require.main === module) {
  (async () => {
    try {
      await connectDB();
      const result = await seedDatabase({ force: true });
      console.log('[seed] Seed complete:', result);
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      console.error('[seed] Failed:', err);
      process.exit(1);
    }
  })();
}

module.exports = { seedDatabase };
