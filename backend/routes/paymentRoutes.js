const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');
const crypto = require('crypto');
const Transaction = require('../models/Transaction');
const SubscriptionPackage = require('../models/SubscriptionPackage');
const {
  resolvePackageBaseAmount,
  validateAndCalculateCoupon,
} = require('../services/couponService');
require('dotenv').config();

// Note: Ensure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are in .env
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'dummy_key_id',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'dummy_key_secret',
});

// Create Order
router.get('/config', (req, res) => {
  res.json({ key_id: process.env.RAZORPAY_KEY_ID || 'dummy_key_id' });
});

// Validate Coupon
router.post('/validate-coupon', async (req, res) => {
  try {
    const { code, packageId, billingType, amount, email } = req.body;
    const result = await validateAndCalculateCoupon({
      code,
      packageId,
      billingType,
      amount,
      email,
    });

    if (!result.valid) {
      return res.status(result.status || 400).json({ valid: false, error: result.error });
    }

    return res.json({
      valid: true,
      coupon: result.couponMeta,
      originalAmount: result.originalAmount,
      discountAmount: result.discountAmount,
      finalAmount: result.finalAmount,
    });
  } catch (err) {
    return res.status(500).json({ valid: false, error: err.message });
  }
});

// Create Order
router.post('/create-order', async (req, res) => {
  try {
    const {
      amount,
      currency = 'INR',
      receipt = 'receipt#1',
      packageId,
      billingType,
      couponCode,
      email,
    } = req.body;

    let originalAmount = Number(amount || 0);
    if (packageId) {
      const pkg = await SubscriptionPackage.findById(packageId).lean();
      if (!pkg) {
        return res.status(404).json({ error: 'Subscription package not found' });
      }
      originalAmount = resolvePackageBaseAmount(pkg, billingType);
    }

    let discountAmount = 0;
    let finalAmount = originalAmount;
    let appliedCouponCode = null;

    if (couponCode && String(couponCode).trim()) {
      const validation = await validateAndCalculateCoupon({
        code: couponCode,
        packageId,
        billingType,
        amount: originalAmount,
        email,
      });

      if (!validation.valid) {
        return res.status(validation.status || 400).json({ error: validation.error });
      }

      originalAmount = validation.originalAmount;
      discountAmount = validation.discountAmount;
      finalAmount = validation.finalAmount;
      appliedCouponCode = validation.couponMeta.code;
    }

    if (finalAmount <= 0) {
      return res.json({
        id: `free_order_${Date.now()}`,
        amount: 0,
        currency,
        receipt,
        freeOrder: true,
        originalAmount,
        discountAmount,
        finalAmount: 0,
        couponCode: appliedCouponCode,
      });
    }

    const options = {
      amount: Math.round(finalAmount * 100), // amount in smallest currency unit
      currency,
      receipt
    };
    
    // Check if real keys are present, if not just return a dummy order for testing
    if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_ID !== 'dummy_key_id') {
      const order = await razorpay.orders.create(options);
      res.json({
        ...order,
        freeOrder: false,
        originalAmount,
        discountAmount,
        finalAmount,
        couponCode: appliedCouponCode,
      });
    } else {
      res.json({
        id: 'order_dummy_123',
        amount: options.amount,
        currency: options.currency,
        freeOrder: false,
        originalAmount,
        discountAmount,
        finalAmount,
        couponCode: appliedCouponCode,
      });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Verify Signature
router.post('/verify-signature', async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount, packageId } = req.body;
    
    // If testing without real keys, auto-verify
    if (!process.env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET === 'dummy_key_secret') {
      return res.json({ success: true, message: 'Dummy payment verified successfully' });
    }

    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(body.toString())
      .digest('hex');

    if (expectedSignature === razorpay_signature) {
      const transaction = new Transaction({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        amount: amount || 0,
        packageId: packageId || null
      });
      await transaction.save();
      res.json({ success: true, message: 'Payment verified successfully' });
    } else {
      res.status(400).json({ success: false, message: 'Invalid signature' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
