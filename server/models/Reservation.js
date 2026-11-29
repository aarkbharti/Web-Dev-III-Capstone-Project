const mongoose = require('mongoose');

const reservationSchema = new mongoose.Schema(
  {
    bookingCode: {
      type: String,
      required: [true, 'Booking code is required'],
      unique: true,
      uppercase: true,
      trim: true,
    },
    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Driver reference is required'],
    },
    lot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lot',
      required: [true, 'Lot reference is required'],
    },
    slot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Slot',
      required: [true, 'Slot reference is required'],
    },
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle registration plate is required'],
      trim: true,
      uppercase: true,
      minlength: [3, 'Vehicle number must be at least 3 characters'],
      maxlength: [18, 'Vehicle number cannot exceed 18 characters'],
    },
    vehicleType: {
      type: String,
      enum: ['car', 'bike', 'ev', 'accessible'],
      default: 'car',
    },
    startTime: {
      type: Date,
      required: [true, 'Start time is required'],
    },
    endTime: {
      type: Date,
      required: [true, 'End time is required'],
      validate: {
        validator(value) {
          return this.startTime && value > this.startTime;
        },
        message: 'End time must be after start time',
      },
    },
    actualEntryTime: {
      type: Date,
      default: null,
    },
    actualExitTime: {
      type: Date,
      default: null,
    },
    hourlyRate: {
      type: Number,
      required: [true, 'Hourly rate snapshot is required'],
      min: [0.5, 'Hourly rate must be at least 0.5'],
    },
    estimatedFee: {
      type: Number,
      required: true,
      min: 0,
    },
    durationMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    billedHours: {
      type: Number,
      default: 0,
      min: 0,
    },
    finalFee: {
      type: Number,
      default: null,
      min: 0,
    },
    status: {
      type: String,
      enum: {
        values: ['reserved', 'active', 'completed', 'cancelled'],
        message: 'Status must be reserved, active, completed, or cancelled',
      },
      default: 'reserved',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'waived'],
      default: 'pending',
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: [200, 'Cancellation reason cannot exceed 200 characters'],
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

reservationSchema.index({ slot: 1, status: 1, startTime: 1, endTime: 1 });
reservationSchema.index({ lot: 1, status: 1, startTime: 1, endTime: 1 });
reservationSchema.index({ driver: 1, createdAt: -1 });
reservationSchema.index({ status: 1, actualExitTime: -1 });

module.exports = mongoose.model('Reservation', reservationSchema);
