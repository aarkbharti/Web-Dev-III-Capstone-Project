const mongoose = require('mongoose');

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const lotSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Lot name is required'],
      trim: true,
      minlength: [3, 'Lot name must be at least 3 characters'],
      maxlength: [100, 'Lot name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Lot code is required'],
      unique: true,
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9-]{3,16}$/, 'Lot code must be 3-16 alphanumeric or hyphen characters'],
    },
    address: {
      type: String,
      required: [true, 'Address is required'],
      trim: true,
      minlength: [5, 'Address must be at least 5 characters'],
      maxlength: [200, 'Address cannot exceed 200 characters'],
    },
    city: {
      type: String,
      required: [true, 'City is required'],
      trim: true,
      minlength: [2, 'City must be at least 2 characters'],
      maxlength: [80, 'City cannot exceed 80 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [400, 'Description cannot exceed 400 characters'],
      default: '',
    },
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Lot manager is required'],
    },
    hourlyRate: {
      type: Number,
      required: [true, 'Hourly rate is required'],
      min: [0.5, 'Hourly rate must be at least 0.5'],
      max: [500, 'Hourly rate cannot exceed 500'],
    },
    currency: {
      type: String,
      enum: ['USD', 'INR', 'EUR', 'GBP'],
      default: 'USD',
    },
    is24Hours: {
      type: Boolean,
      default: true,
    },
    openTime: {
      type: String,
      default: '00:00',
      match: [TIME_PATTERN, 'openTime must use HH:MM 24-hour format'],
    },
    closeTime: {
      type: String,
      default: '23:59',
      match: [TIME_PATTERN, 'closeTime must use HH:MM 24-hour format'],
    },
    floors: {
      type: [{ type: String, trim: true, uppercase: true }],
      default: ['G'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'A lot must have at least one floor',
      },
    },
    amenities: {
      type: [
        {
          type: String,
          enum: ['covered', 'ev_charging', 'cctv', 'security_24_7', 'accessible', 'valet'],
        },
      ],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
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

lotSchema.index({ city: 1, isActive: 1 });
lotSchema.index({ manager: 1, isActive: 1 });
lotSchema.index({ name: 'text', address: 'text', city: 'text', code: 'text' });

module.exports = mongoose.model('Lot', lotSchema);
