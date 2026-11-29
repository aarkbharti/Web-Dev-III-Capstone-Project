const mongoose = require('mongoose');

const slotSchema = new mongoose.Schema(
  {
    lot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lot',
      required: [true, 'Lot reference is required'],
    },
    slotNumber: {
      type: String,
      required: [true, 'Slot number is required'],
      trim: true,
      uppercase: true,
      minlength: [1, 'Slot number cannot be empty'],
      maxlength: [16, 'Slot number cannot exceed 16 characters'],
    },
    floor: {
      type: String,
      required: [true, 'Floor is required'],
      trim: true,
      uppercase: true,
      default: 'G',
      maxlength: [12, 'Floor name cannot exceed 12 characters'],
    },
    zone: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'A',
      maxlength: [12, 'Zone cannot exceed 12 characters'],
    },
    vehicleType: {
      type: String,
      enum: {
        values: ['car', 'bike', 'ev', 'accessible'],
        message: 'vehicleType must be car, bike, ev, or accessible',
      },
      default: 'car',
    },
    hourlyRateOverride: {
      type: Number,
      min: [0.5, 'Hourly rate override must be at least 0.5'],
      max: [500, 'Hourly rate override cannot exceed 500'],
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: ['available', 'occupied', 'maintenance'],
        message: 'status must be available, occupied, or maintenance',
      },
      default: 'available',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [120, 'Notes cannot exceed 120 characters'],
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

slotSchema.index({ lot: 1, slotNumber: 1 }, { unique: true });
slotSchema.index({ lot: 1, floor: 1, zone: 1, status: 1 });
slotSchema.index({ lot: 1, vehicleType: 1 });

module.exports = mongoose.model('Slot', slotSchema);
