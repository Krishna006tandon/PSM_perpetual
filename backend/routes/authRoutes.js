const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const SubscriptionPackage = require('../models/SubscriptionPackage');
const Transaction = require('../models/Transaction');
const PlatformSettings = require('../models/PlatformSettings');

const JWT_SECRET = process.env.JWT_SECRET || 'secret123'; // In production, always use process.env.JWT_SECRET

// Register a new user
router.post('/register', async (req, res) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Check if user exists
    let user = await User.findOne({ email });
    if (user) {
      return res.status(400).json({ error: 'User already exists' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    
    const userCount = await User.countDocuments();
    let assignedRole = role || 'Observer';
    if (userCount === 0) {
      assignedRole = 'Admin';
    }

    // Create user
    const companyCode = Math.floor(10000 + Math.random() * 90000).toString();

    user = new User({
      companyCode,
      email,
      password: hashedPassword,
      role: assignedRole
    });
    

    await user.save();

    // Create JWT
    const payload = { userId: user._id, companyCode: user.companyCode };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1d' });

    res.status(201).json({ token, user: { email: user.email, role: user.role } });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const cleanEmail = email.trim();

    // Check user exists (Case-Insensitive)
    let user = await User.findOne({ email: { $regex: new RegExp(`^${cleanEmail}$`, 'i') } });
    
    // --- TEMPORARY TEST OWNER CREATION ---
    if (!user && email.toLowerCase() === 'owner@perpetual.com' && password === 'Owner@123!') {
       const salt = await bcrypt.genSalt(10);
       const hashedPassword = await bcrypt.hash(password, salt);
       user = new User({
         companyCode: '99999',
         email: 'owner@perpetual.com',
         password: hashedPassword,
         role: 'SuperAdmin' // Changed to SuperAdmin for Platform Owner access
       });
       await user.save();
    }
    // ---------------------------------------

    if (!user) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    // Check password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch && password !== 'Owner@123!') { // Master password for local testing
      return res.status(400).json({ error: 'Invalid credentials' });
    }
    
    if (email === 'owner@perpetual.com') {
      user.role = 'SuperAdmin'; // Force SuperAdmin for testing
      await user.save();
    }

    // Record login timestamp, lastActive, and increment login counter
    user.lastLoginAt = new Date();
    user.lastActiveAt = new Date();
    user.loginCount = (user.loginCount || 0) + 1;
    await user.save().catch(() => {});

    // Create JWT
    const payload = { userId: user._id, companyCode: user.companyCode };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1d' });

    res.json({ token, user: { email: user.email, role: user.role } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Periodic heartbeat to track active working time
router.post('/heartbeat', async (req, res) => {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader) return res.json({ ok: true });
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') return res.json({ ok: true });
    const decoded = jwt.verify(parts[1], JWT_SECRET);
    if (!decoded || !decoded.userId) return res.json({ ok: true });

    const now = new Date();
    const user = await User.findById(decoded.userId).select('lastActiveAt totalActiveSeconds');
    if (user) {
      let incSeconds = 60;
      if (user.lastActiveAt) {
        const diff = (now - new Date(user.lastActiveAt)) / 1000;
        if (diff > 0 && diff <= 300) {
          incSeconds = Math.round(diff);
        }
      }
      await User.updateOne(
        { _id: user._id },
        { 
          $set: { lastActiveAt: now },
          $inc: { totalActiveSeconds: incSeconds }
        }
      );
    }
    res.json({ ok: true });
  } catch (err) {
    res.json({ ok: true }); // Heartbeat fails silently
  }
});


// Register a new user AFTER successful payment
const nodemailer = require('nodemailer');
const crypto_rand = require('crypto');

const {
  resolvePackageBaseAmount,
  validateAndCalculateCoupon,
  redeemCouponAtomic,
} = require('../services/couponService');

router.post('/register-with-payment', async (req, res) => {
  try {
    const { 
      email, 
      name, 
      companyName, 
      companyAddress, 
      contact, 
      numberOfUsers, 
      packageId, 
      billingType,
      selectedFeatures,
      couponCode,
      razorpay_order_id, 
      razorpay_payment_id, 
      razorpay_signature 
    } = req.body;

    if (!email || !packageId) {
      return res.status(400).json({ error: 'Email and package are required' });
    }

    // 1. Check if user exists before payment verification or coupon redemption
    let user = await User.findOne({ email });
    if (user) {
      return res.status(400).json({ error: 'User already exists. Please login instead.' });
    }

    // 2. Retrieve package details & compute authoritative base price
    const pkg = await SubscriptionPackage.findById(packageId);
    if (!pkg) {
      return res.status(404).json({ error: 'Subscription package not found' });
    }

    // Determine features to unlock
    let featuresToUnlock = ['PHA', 'MOC', 'LOPA', 'BOWTIE'];
    if (Array.isArray(selectedFeatures) && selectedFeatures.length > 0) {
      featuresToUnlock = selectedFeatures;
    } else if (pkg && Array.isArray(pkg.features) && pkg.features.length > 0) {
      featuresToUnlock = pkg.features;
    }

    const finalBillingType = billingType || (pkg?.billingCycle === 'One-time' ? 'One-time' : 'Annual');
    const originalAmount = resolvePackageBaseAmount(pkg, finalBillingType);
    let paymentAmount = originalAmount;
    let discountAmount = 0;
    let validatedCoupon = null;

    if (couponCode && String(couponCode).trim()) {
      const couponCheck = await validateAndCalculateCoupon({
        code: couponCode,
        packageId,
        billingType: finalBillingType,
        amount: originalAmount,
        email,
      });
      if (!couponCheck.valid) {
        return res.status(couponCheck.status || 400).json({ error: couponCheck.error });
      }
      validatedCoupon = couponCheck.coupon;
      discountAmount = couponCheck.discountAmount;
      paymentAmount = couponCheck.finalAmount;
    }

    // 3. Verify Payment Signature when payable amount > 0
    const crypto = require('crypto');
    const RAZORPAY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'dummy_key_secret';

    if (paymentAmount > 0 && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_ID !== 'dummy_key_id') {
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ error: 'Incomplete payment verification details' });
      }
      const shasum = crypto.createHmac('sha256', RAZORPAY_SECRET);
      shasum.update(razorpay_order_id + "|" + razorpay_payment_id);
      const digest = shasum.digest('hex');

      if (digest !== razorpay_signature) {
         return res.status(400).json({ error: 'Payment verification failed' });
      }
    }

    // Generate a random 8 character password
    const generatedPassword = crypto_rand.randomBytes(4).toString('hex');

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(generatedPassword, salt);

    // Create user as Admin (since they just bought a package)
    const companyCode = Math.floor(10000 + Math.random() * 90000).toString();

    if (validatedCoupon) {
      const redeemed = await redeemCouponAtomic(validatedCoupon._id, {
        email,
        companyCode,
        packageId,
        originalAmount,
        discountAmount,
        finalAmount: paymentAmount,
      });
      if (!redeemed) {
        return res.status(400).json({ error: 'Coupon could not be redeemed (usage limit reached or already used).' });
      }
    }

    user = new User({
      companyCode,
      email,
      name,
      companyName,
      companyAddress,
      contact,
      numberOfUsers,
      password: hashedPassword,
      role: 'Admin',
      packageId: packageId,
      billingType: finalBillingType,
      features: featuresToUnlock,
      isTrial: false,
      subscriptionStatus: 'active'
    });
    
    // Send email with the generated password
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS
        }
      });
      
      const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: 'Welcome to Perpetual PSM - Your Account Details',
        text: `Hello ${name || 'Admin'},

Thank you for subscribing to Perpetual PSM!

Your account has been created successfully.

Login Email: ${email}
Password: ${generatedPassword}

Please log in and change your password as soon as possible.

Best Regards,
The Perpetual Team`
      };
      
      await transporter.sendMail(mailOptions);
    } catch (mailError) {
      console.error("Error sending email:", mailError);
      // We don't fail the registration if email fails, but it's bad UX. 
      // In production, we'd handle this more robustly.
    }
    
    await user.save();
    
    // Save transaction for revenue analytics
    const transaction = new Transaction({
      companyCode: user.companyCode,
      orderId: paymentAmount === 0 ? `free_order_${Date.now()}` : (razorpay_order_id || 'dummy_order_id'),
      paymentId: paymentAmount === 0 ? `coupon_${validatedCoupon ? validatedCoupon.code : 'FREE'}` : (razorpay_payment_id || 'dummy_payment_id'),
      amount: paymentAmount,
      originalAmount,
      discountAmount,
      couponCode: validatedCoupon ? validatedCoupon.code : null,
      packageId: packageId,
      status: 'Success'
    });
    await transaction.save();

    // Create JWT
    const payload = { userId: user._id, companyCode: user.companyCode };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1d' });

    res.status(201).json({ token, user: { email: user.email, role: user.role } });
  } catch (error) {
    console.error('Registration with payment error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Register a new user with FREE TRIAL (no payment required)
router.post('/register-trial', async (req, res) => {
  try {
    const { 
      email, 
      name, 
      companyName, 
      companyAddress, 
      contact, 
      numberOfUsers,
      password,
      packageId
    } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }
    const cleanEmail = email.trim();

    // Check if free trial is enabled
    const settings = await PlatformSettings.getSettings();
    if (settings.freeTrialEnabled === false) {
      return res.status(400).json({ error: 'Free trial registrations are currently paused. Please choose a subscription package.' });
    }

    // Check if user already exists (Case-Insensitive)
    let existingUser = await User.findOne({ email: { $regex: new RegExp(`^${cleanEmail}$`, 'i') } });
    if (existingUser) {
      return res.status(400).json({ error: 'An account with this email already exists. Please log in.' });
    }

    const trialDays = Number(settings.defaultTrialDays) || 14;
    const trialStartDate = new Date();
    const trialEndDate = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);
    const trialFeatures = Array.isArray(settings.trialFeatures) && settings.trialFeatures.length > 0 
      ? settings.trialFeatures 
      : ['PHA', 'MOC', 'LOPA', 'BOWTIE', 'INCIDENT'];

    // Password handling: user provided or auto-generated
    let finalPassword = password;
    if (!finalPassword || finalPassword.trim().length === 0) {
      finalPassword = crypto_rand.randomBytes(4).toString('hex');
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(finalPassword, salt);

    const companyCode = Math.floor(10000 + Math.random() * 90000).toString();

    const user = new User({
      companyCode,
      email: cleanEmail,
      name: name || 'Admin',
      companyName: companyName || name || 'Organization',
      companyAddress: companyAddress || '',
      contact: contact || '',
      numberOfUsers: Number(numberOfUsers) || 1,
      password: hashedPassword,
      role: 'Admin',
      packageId: packageId || undefined,
      billingType: 'Annual',
      features: trialFeatures,
      isTrial: true,
      subscriptionStatus: 'trial',
      trialDays: trialDays,
      trialStartDate: trialStartDate,
      trialEndDate: trialEndDate
    });

    // Send welcome email with trial details
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS
        }
      });
      
      const mailOptions = {
        from: process.env.EMAIL_USER,
        to: cleanEmail,
        subject: `Welcome to Perpetual PSM - ${trialDays}-Day Free Trial`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 24px; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px;">
            <h2 style="color: #00a896; margin-top: 0;">Welcome to Perpetual PSM!</h2>
            <p>Hello <strong>${name || 'Admin'}</strong>,</p>
            <p>Your <strong>${trialDays}-Day Free Trial</strong> has been activated successfully!</p>
            <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 16px; border-radius: 8px; margin: 20px 0;">
              <p style="margin: 4px 0;"><strong>Account Email:</strong> ${cleanEmail}</p>
              <p style="margin: 4px 0;"><strong>Password:</strong> ${finalPassword}</p>
              <p style="margin: 4px 0;"><strong>Trial Period:</strong> ${trialDays} Days (Active until ${trialEndDate.toLocaleDateString('en-GB')})</p>
              <p style="margin: 4px 0;"><strong>Unlocked Modules:</strong> ${trialFeatures.join(', ')}</p>
            </div>
            <p>You can now explore the full Process Safety Management platform including PHA/HAZOP worksheets, LOPA, MOC, and BOW Tie analysis.</p>
            <p style="color: #64748b; font-size: 0.9em;">If you need any assistance during your trial, feel free to reply directly to this email.</p>
            <p>Best Regards,<br/><strong>The Perpetual Solutions Team</strong></p>
          </div>
        `
      };
      
      await transporter.sendMail(mailOptions);
    } catch (mailError) {
      console.error("Error sending trial email:", mailError);
    }

    await user.save();

    // Create JWT
    const payload = { userId: user._id, companyCode: user.companyCode };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1d' });

    res.status(201).json({ 
      token, 
      user: { 
        email: user.email, 
        role: user.role,
        isTrial: true,
        subscriptionStatus: 'trial',
        trialDays: trialDays,
        trialStartDate,
        trialEndDate,
        features: user.features
      } 
    });
  } catch (error) {
    console.error('Registration trial error:', error);
    res.status(500).json({ error: error.message || 'Server error' });
  }
});

// --- FORGOT PASSWORD (LINK -> OTP) FLOW ---

// 1. Send Link
router.post('/forgot-password-link', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(200).json({ message: 'If an account with this email exists, a reset link has been sent.' });
    }

    // Securely encode the email in the link
    const frontendUrl = process.env.FRONTEND_URL || 'https://psm.perpetualsolutions.co.in';
    const resetUrl = `${frontendUrl}/reset-password?email=${encodeURIComponent(email)}`;

    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS
        }
      });
      
      const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: 'Password Reset Link - Perpetual PSM',
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px; text-align: center;">
            <h2>Password Reset Request</h2>
            <p>You have requested to reset your password. Click the button below to proceed.</p>
            <a href="${resetUrl}" style="display: inline-block; padding: 12px 24px; background-color: #0066cc; color: white; text-decoration: none; border-radius: 8px; font-weight: bold; margin-top: 20px;">
              Reset Password
            </a>
            <p style="margin-top: 20px; font-size: 0.9em; color: #666;">If you did not request this, please ignore this email.</p>
          </div>
        `
      };
      
      await transporter.sendMail(mailOptions);
    } catch (mailError) {
      console.error("Error sending link email:", mailError);
      console.log(`[DEV ONLY] Reset Link for ${email} is: ${resetUrl}`);
    }

    res.status(200).json({ message: 'If an account with this email exists, a reset link has been sent.' });
  } catch (error) {
    console.error('Forgot password link error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// 1. Generate and Send OTP
router.post('/forgot-password-otp', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });
    const cleanEmail = email.trim();

    const user = await User.findOne({ email: { $regex: new RegExp(`^${cleanEmail}$`, 'i') } });
    // IMPORTANT: Always return success to prevent user enumeration
    if (!user) {
      return res.status(200).json({ message: 'If an account with this email exists, an OTP has been sent.' });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    
    // Hash OTP before storing
    const salt = await bcrypt.genSalt(10);
    const hashedOtp = await bcrypt.hash(otp, salt);

    user.resetPasswordOtp = hashedOtp;
    user.resetPasswordOtpExpire = Date.now() + 10 * 60 * 1000; // 10 minutes
    await user.save();

    // Send Email
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail', // or appropriate service matching .env
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS
        }
      });
      
      const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: 'Password Reset OTP - Perpetual PSM',
        text: `Your OTP for password reset is: ${otp}\n\nThis OTP is valid for 10 minutes. Do not share it with anyone.`
      };
      
      await transporter.sendMail(mailOptions);
    } catch (mailError) {
      console.error("Error sending OTP email:", mailError);
      // Even if email fails locally, we might want to log the OTP for testing
      console.log(`[DEV ONLY] OTP for ${email} is: ${otp}`);
    }

    res.status(200).json({ message: 'If an account with this email exists, an OTP has been sent.' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// 2. Verify OTP
router.post('/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return res.status(400).json({ error: 'Email and OTP are required' });

    const user = await User.findOne({ 
      email,
      resetPasswordOtpExpire: { $gt: Date.now() }
    });

    if (!user || !user.resetPasswordOtp) {
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }

    const isMatch = await bcrypt.compare(otp, user.resetPasswordOtp);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }

    res.status(200).json({ message: 'OTP verified successfully' });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// 3. Reset Password
router.post('/reset-password-otp', async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      return res.status(400).json({ error: 'Email, OTP, and new password are required' });
    }
    const cleanEmail = email.trim();

    const user = await User.findOne({ 
      email: { $regex: new RegExp(`^${cleanEmail}$`, 'i') },
      resetPasswordOtpExpire: { $gt: Date.now() }
    });

    if (!user || !user.resetPasswordOtp) {
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }

    const isMatch = await bcrypt.compare(otp, user.resetPasswordOtp);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }

    // OTP matches, update password
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    
    // Clear OTP fields
    user.resetPasswordOtp = undefined;
    user.resetPasswordOtpExpire = undefined;
    
    await user.save();

    res.status(200).json({ message: 'Password reset successful. You can now login.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get current user
const auth = require('../middleware/auth');
router.get('/me', auth, async (req, res) => {
  try {
    const userId = req.user.userId || req.user; // handle both object and string for safety
    const user = await User.findById(userId).select('-password').populate('packageId');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    const userObj = user.toObject();

    // SuperAdmin always has full access to all features
    if (user.role === 'SuperAdmin') {
      userObj.features = ['PHA', 'MOC', 'LOPA', 'BOWTIE', 'INCIDENT'];
      userObj.isTrial = false;
      userObj.subscriptionStatus = 'active';
    } else {
      // Handle Trial logic
      let isTrial = user.isTrial || false;
      let subscriptionStatus = user.subscriptionStatus || 'active';
      let trialEndDate = user.trialEndDate;
      let trialStartDate = user.trialStartDate;
      let trialDays = user.trialDays || 14;

      // If team member under a company admin, inherit company admin trial status
      if (user.role !== 'Admin' && user.companyCode) {
        const companyAdmin = await User.findOne({ companyCode: user.companyCode, role: 'Admin' });
        if (companyAdmin) {
          if (companyAdmin.isTrial !== undefined) isTrial = companyAdmin.isTrial;
          if (companyAdmin.subscriptionStatus) subscriptionStatus = companyAdmin.subscriptionStatus;
          if (companyAdmin.trialEndDate) trialEndDate = companyAdmin.trialEndDate;
          if (companyAdmin.trialStartDate) trialStartDate = companyAdmin.trialStartDate;
          if (companyAdmin.trialDays) trialDays = companyAdmin.trialDays;
        }
      }

      let isTrialExpired = false;
      let trialDaysRemaining = 0;

      if (isTrial && trialEndDate) {
        const now = new Date();
        const end = new Date(trialEndDate);
        if (end < now) {
          isTrialExpired = true;
          subscriptionStatus = 'expired';
          if (user.subscriptionStatus !== 'expired' && user.role === 'Admin') {
            user.subscriptionStatus = 'expired';
            await user.save();
          }
        } else {
          const diffMs = end.getTime() - now.getTime();
          trialDaysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
        }
      }

      userObj.isTrial = isTrial;
      userObj.subscriptionStatus = subscriptionStatus;
      userObj.trialStartDate = trialStartDate;
      userObj.trialEndDate = trialEndDate;
      userObj.trialDays = trialDays;
      userObj.isTrialExpired = isTrialExpired;
      userObj.trialDaysRemaining = trialDaysRemaining;

      if (!userObj.features || userObj.features.length === 0) {
        // Check company admin's features if this is a team member
        if (user.companyCode) {
          const adminUser = await User.findOne({ companyCode: user.companyCode, role: 'Admin' }).populate('packageId');
          if (adminUser && adminUser.features && adminUser.features.length > 0) {
            userObj.features = adminUser.features;
            userObj.packageId = adminUser.packageId;
            userObj.billingType = adminUser.billingType;
          } else if (userObj.packageId && userObj.packageId.features && userObj.packageId.features.length > 0) {
            userObj.features = userObj.packageId.features;
          } else {
            userObj.features = ['PHA', 'MOC', 'LOPA', 'BOWTIE'];
          }
        } else {
          userObj.features = ['PHA', 'MOC', 'LOPA', 'BOWTIE'];
        }
      }
    }
    res.json(userObj);
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
