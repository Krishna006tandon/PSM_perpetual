const mongoose = require('mongoose');

const couponRedemptionSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true },
  companyCode: { type: String, default: '' },
  packageId: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPackage' },
  originalAmount: { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  finalAmount: { type: Number, default: 0 },
  redeemedAt: { type: Date, default: Date.now },
}, { _id: false });

const couponSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
    index: true,
  },
  description: { type: String, default: '', trim: true },
  discountType: {
    type: String,
    enum: ['percentage', 'fixed'],
    required: true,
    default: 'percentage',
  },
  discountValue: {
    type: Number,
    required: true,
    min: 0,
  },
  maxDiscountAmount: {
    type: Number,
    default: null,
    min: 0,
  },
  minOrderAmount: {
    type: Number,
    default: 0,
    min: 0,
  },
  validFrom: {
    type: Date,
    default: null,
  },
  validUntil: {
    type: Date,
    default: null,
  },
  maxUses: {
    type: Number,
    default: null,
    min: 1,
  },
  usedCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  onePerUser: {
    type: Boolean,
    default: false,
  },
  applicablePackages: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SubscriptionPackage',
  }],
  isActive: {
    type: Boolean,
    default: true,
  },
  redemptions: {
    type: [couponRedemptionSchema],
    default: [],
  },
}, { timestamps: true });

module.exports = mongoose.model('Coupon', couponSchema);
