const Coupon = require('../models/Coupon');
const SubscriptionPackage = require('../models/SubscriptionPackage');

/**
 * Resolves the authoritative INR base amount for a SubscriptionPackage and billing type.
 * Matches LandingPage pricing semantics so server-side order totals stay exact.
 */
function resolvePackageBaseAmount(pkg, billingType) {
  if (!pkg) return 0;
  const resolvedBilling = billingType || (pkg.billingCycle === 'One-time' ? 'One-time' : 'Annual');
  if (resolvedBilling === 'One-time') {
    return Number(pkg.oneTimePrice || pkg.price || 0);
  }
  if (pkg.annualPrice) {
    return Number(pkg.annualPrice);
  }
  return pkg.billingCycle !== 'One-time'
    ? Number(pkg.price || 0)
    : Math.round(Number(pkg.price || 0) / 4);
}

/**
 * Pure calculation of discount and final payable INR amount for a validated coupon.
 */
function calculateDiscountBreakdown(coupon, baseAmount) {
  const originalAmount = Math.max(0, Number(baseAmount) || 0);
  let discountAmount = 0;

  if (coupon.discountType === 'percentage') {
    discountAmount = Math.round((originalAmount * Number(coupon.discountValue || 0)) / 100);
    if (coupon.maxDiscountAmount !== null && coupon.maxDiscountAmount !== undefined && Number(coupon.maxDiscountAmount) > 0) {
      discountAmount = Math.min(discountAmount, Number(coupon.maxDiscountAmount));
    }
  } else {
    discountAmount = Math.round(Number(coupon.discountValue || 0));
  }

  discountAmount = Math.max(0, Math.min(originalAmount, discountAmount));
  const finalAmount = Math.max(0, originalAmount - discountAmount);

  return {
    originalAmount,
    discountAmount,
    finalAmount,
  };
}

/**
 * Validates a coupon code against status, schedule, usage caps, package eligibility,
 * minimum order amount, and optional per-email restriction, returning the computed pricing.
 */
async function validateAndCalculateCoupon({ code, packageId, billingType, amount, email }) {
  const normalizedCode = String(code || '').trim().toUpperCase();
  if (!normalizedCode) {
    return { valid: false, status: 400, error: 'Coupon code is required.' };
  }

  let baseAmount = Number(amount || 0);
  let resolvedPackageId = packageId || null;

  if (packageId) {
    const pkg = await SubscriptionPackage.findById(packageId).lean();
    if (!pkg) {
      return { valid: false, status: 404, error: 'Selected subscription package not found.' };
    }
    baseAmount = resolvePackageBaseAmount(pkg, billingType);
    resolvedPackageId = String(pkg._id);
  }

  const coupon = await Coupon.findOne({ code: normalizedCode });
  if (!coupon) {
    return { valid: false, status: 404, error: 'Invalid coupon code.' };
  }
  if (!coupon.isActive) {
    return { valid: false, status: 400, error: 'This coupon is currently inactive.' };
  }

  const now = new Date();
  if (coupon.validFrom && now < new Date(coupon.validFrom)) {
    return { valid: false, status: 400, error: 'This coupon is not active yet.' };
  }
  if (coupon.validUntil && now > new Date(coupon.validUntil)) {
    return { valid: false, status: 400, error: 'This coupon has expired.' };
  }
  if (coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, status: 400, error: 'This coupon has reached its maximum usage limit.' };
  }

  if (Array.isArray(coupon.applicablePackages) && coupon.applicablePackages.length > 0) {
    const allowedIds = coupon.applicablePackages.map((id) => String(id));
    if (!resolvedPackageId || !allowedIds.includes(String(resolvedPackageId))) {
      return { valid: false, status: 400, error: 'This coupon is not valid for the selected subscription package.' };
    }
  }

  if (coupon.minOrderAmount && baseAmount < Number(coupon.minOrderAmount)) {
    return {
      valid: false,
      status: 400,
      error: `Minimum order amount of ₹${Number(coupon.minOrderAmount).toLocaleString('en-IN')} is required for this coupon.`,
    };
  }

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (coupon.onePerUser && normalizedEmail) {
    const alreadyRedeemed = (coupon.redemptions || []).some(
      (entry) => String(entry.email || '').toLowerCase() === normalizedEmail
    );
    if (alreadyRedeemed) {
      return { valid: false, status: 400, error: 'You have already used this coupon with this email.' };
    }
  }

  const breakdown = calculateDiscountBreakdown(coupon, baseAmount);

  return {
    valid: true,
    status: 200,
    coupon,
    couponMeta: {
      _id: coupon._id,
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      maxDiscountAmount: coupon.maxDiscountAmount,
    },
    ...breakdown,
  };
}

/**
 * Atomically increments coupon usage and appends redemption audit metadata.
 * Enforces maxUses and onePerUser atomically at update time to guard against concurrent checkouts.
 */
async function redeemCouponAtomic(couponId, redemptionDetails = {}) {
  const {
    email = '',
    companyCode = '',
    packageId = null,
    originalAmount = 0,
    discountAmount = 0,
    finalAmount = 0,
  } = redemptionDetails;

  const normalizedEmail = String(email || '').trim().toLowerCase();
  const filter = {
    _id: couponId,
    isActive: true,
    $or: [
      { maxUses: null },
      { maxUses: { $exists: false } },
      { $expr: { $lt: ['$usedCount', '$maxUses'] } },
    ],
  };

  if (normalizedEmail) {
    filter.$and = [
      {
        $or: [
          { onePerUser: { $ne: true } },
          { 'redemptions.email': { $ne: normalizedEmail } },
        ],
      },
    ];
  }

  const updated = await Coupon.findOneAndUpdate(
    filter,
    {
      $inc: { usedCount: 1 },
      $push: {
        redemptions: {
          email: normalizedEmail || 'unknown',
          companyCode,
          packageId: packageId || undefined,
          originalAmount,
          discountAmount,
          finalAmount,
          redeemedAt: new Date(),
        },
      },
    },
    { new: true }
  );

  return updated;
}

module.exports = {
  resolvePackageBaseAmount,
  calculateDiscountBreakdown,
  validateAndCalculateCoupon,
  redeemCouponAtomic,
};
