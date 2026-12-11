const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const TeamMember = require('../models/TeamMember');
const Study = require('../models/Study');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const User = require('../models/User');

const auth = require('../middleware/auth');
const checkStudyAccess = require('../middleware/checkStudyAccess');
const { requireStudyEditor } = require('../middleware/roleAuth');

const DEFAULT_FRONTEND_URL = 'https://psm.perpetualsolutions.co.in';

const getFrontendUrl = () =>
  (process.env.FRONTEND_URL || DEFAULT_FRONTEND_URL).trim().replace(/\/+$/, '');

const escapeRegex = (str) => String(str).replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const createMailTransporter = () => {
  const user = process.env.EMAIL_USER || process.env.SMTP_USER;
  const pass = process.env.EMAIL_PASS || process.env.SMTP_PASS;
  if (!user || !pass) return null;

  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass }
  });
};

const generateTempPassword = () =>
  `${crypto.randomBytes(4).toString('hex')}P@1!`;

const getCompanyAdminFeatures = async (companyCode) => {
  if (!companyCode) return undefined;
  const adminUser = await User.findOne({ companyCode, role: 'Admin' }).select('features').lean();
  return Array.isArray(adminUser?.features) && adminUser.features.length > 0
    ? adminUser.features
    : undefined;
};

const buildInvitationEmailHtml = ({
  fullName,
  email,
  role,
  studyName,
  password,
  isNewUser,
  passwordWasReset,
  frontendUrl
}) => {
  const resetUrl = `${frontendUrl}/reset-password?email=${encodeURIComponent(email)}`;
  const projectLabel = studyName
    ? `the HAZOP project <strong>${escapeHtml(studyName)}</strong>`
    : 'a HAZOP project';

  let credentialsSection = '';
  if (password) {
    const introText = isNewUser
      ? 'Your account has been automatically created. Please use the following credentials to log in:'
      : 'Your portal login password has been reset. Please use the following credentials to log in:';
    credentialsSection = `
      <p>${introText}</p>
      <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 14px 16px; border-radius: 8px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Login Email:</strong> ${escapeHtml(email)}</p>
        <p style="margin: 4px 0;"><strong>Password:</strong> ${escapeHtml(password)}</p>
      </div>
      <p style="font-size: 0.9em; color: #475569;"><em>Please change your password after logging in.</em></p>
    `;
  } else {
    credentialsSection = `
      <p>You already have an account on Perpetual PSM. You can log in with your registered email and existing password:</p>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 14px 16px; border-radius: 8px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Login Email:</strong> ${escapeHtml(email)}</p>
        <p style="margin: 4px 0;"><strong>Password:</strong> <em>Use your existing account password</em></p>
      </div>
      <p style="font-size: 0.9em; color: #475569;">
        Forgot your password? <a href="${resetUrl}" style="color: #0066cc; font-weight: bold;">Reset your password here</a>.
      </p>
    `;
  }

  return `
    <div style="font-family: Arial, sans-serif; padding: 24px; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; color: #1e293b;">
      <h2 style="color: #004d80; margin-top: 0;">Welcome ${escapeHtml(fullName)}!</h2>
      <p>You have been added to ${projectLabel} as a <strong>${escapeHtml(role)}</strong>.</p>
      ${credentialsSection}
      <p style="margin: 22px 0;">
        <a href="${frontendUrl}" style="display: inline-block; padding: 12px 24px; background-color: #00a896; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
          Login to the Portal
        </a>
      </p>
      <p style="font-size: 0.85em; color: #64748b; word-break: break-all;">
        Portal Link: <a href="${frontendUrl}" style="color: #0066cc;">${frontendUrl}</a>
      </p>
    </div>
  `;
};

// Apply auth middleware to all team routes
router.use(auth);
router.use((req, res, next) => (req.method === 'GET' ? next() : requireStudyEditor(req, res, next)));

// Apply checkStudyAccess middleware to routes targeting a specific study
router.use('/:studyId', checkStudyAccess);

// GET all team members for a specific study
router.get('/:studyId', async (req, res) => {
  try {
    const members = await TeamMember.find({ companyCode: req.user.companyCode, studyId: req.params.studyId }).sort({ createdAt: 1 });
    res.json(members);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST a new team member
router.post('/:studyId', async (req, res) => {
  const {
    fullName,
    email,
    phone,
    company,
    role,
    discipline,
    resetPassword
  } = req.body;

  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!fullName || !cleanEmail) {
    return res.status(400).json({ message: 'Full name and email are required' });
  }

  try {
    // Check if user account exists (case-insensitive across global unique email index)
    let user = await User.findOne({ email: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') } });
    let isNewUser = false;
    let passwordWasReset = false;
    let tempPassword = '';

    if (!user) {
      tempPassword = generateTempPassword();
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(tempPassword, salt);
      const companyFeatures = await getCompanyAdminFeatures(req.user.companyCode);

      user = new User({
        companyCode: req.user.companyCode,
        name: String(fullName).trim(),
        email: cleanEmail,
        password: hashedPassword,
        role: role,
        ...(companyFeatures ? { features: companyFeatures } : {})
      });
      await user.save();
      isNewUser = true;
    } else {
      const existingRoleLower = String(user.role || '').trim().toLowerCase();
      if (!['admin', 'superadmin', 'owner'].includes(existingRoleLower)) {
        const otherMemberships = await TeamMember.countDocuments({
          email: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') },
          studyId: { $ne: req.params.studyId }
        });
        if (otherMemberships === 0 && role) {
          user.role = role;
          await user.save();
        }
      }

      if (resetPassword && user.role !== 'SuperAdmin') {
        tempPassword = generateTempPassword();
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(tempPassword, salt);
        await user.save();
        passwordWasReset = true;
      }
    }

    const newMember = new TeamMember({
      companyCode: req.user.companyCode,
      studyId: req.params.studyId,
      fullName: String(fullName).trim(),
      email: cleanEmail,
      phone,
      company,
      role,
      discipline
    });

    const savedMember = await newMember.save();
    const study = await Study.findById(req.params.studyId).select('studyName projectName').lean().catch(() => null);
    const frontendUrl = getFrontendUrl();
    let emailSent = false;

    // Send email using Nodemailer
    try {
      const transporter = createMailTransporter();
      if (transporter) {
        const sender = process.env.EMAIL_USER || process.env.SMTP_USER;
        const emailHtml = buildInvitationEmailHtml({
          fullName: savedMember.fullName,
          email: user.email || cleanEmail,
          role,
          studyName: study?.studyName || study?.projectName,
          password: tempPassword,
          isNewUser,
          passwordWasReset,
          frontendUrl
        });

        await transporter.sendMail({
          from: sender,
          to: cleanEmail,
          subject: 'Welcome to the HAZOP Project Portal',
          html: emailHtml
        });
        emailSent = true;
        console.log(`Invitation email sent to ${cleanEmail}`);
      }
    } catch (emailErr) {
      console.error('Failed to send email:', emailErr);
      // We don't fail the request if the email fails, just log it
    }

    const accountStatus = isNewUser
      ? 'created'
      : passwordWasReset
        ? 'password_reset'
        : 'existing';

    res.status(201).json({
      ...savedMember.toObject(),
      accountStatus,
      emailSent,
      portalUrl: frontendUrl
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// POST reset password and resend login credentials to an existing team member
router.post('/:id/send-credentials', async (req, res) => {
  try {
    const member = await TeamMember.findOne({ _id: req.params.id, companyCode: req.user.companyCode });
    if (!member) {
      return res.status(404).json({ message: 'Team member not found' });
    }

    const cleanEmail = String(member.email || '').trim().toLowerCase();
    let user = await User.findOne({ email: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') } });
    let isNewUser = false;

    if (user && user.role === 'SuperAdmin') {
      return res.status(403).json({ message: 'Cannot reset SuperAdmin credentials from team management.' });
    }

    const tempPassword = generateTempPassword();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(tempPassword, salt);

    if (!user) {
      const companyFeatures = await getCompanyAdminFeatures(req.user.companyCode);
      user = new User({
        companyCode: req.user.companyCode,
        name: member.fullName,
        email: cleanEmail,
        password: hashedPassword,
        role: member.role,
        ...(companyFeatures ? { features: companyFeatures } : {})
      });
      await user.save();
      isNewUser = true;
    } else {
      user.password = hashedPassword;
      await user.save();
    }

    const transporter = createMailTransporter();
    if (!transporter) {
      return res.status(500).json({ message: 'Email service is not configured on the server.' });
    }

    const study = await Study.findById(member.studyId).select('studyName projectName').lean().catch(() => null);
    const frontendUrl = getFrontendUrl();
    const sender = process.env.EMAIL_USER || process.env.SMTP_USER;

    const emailHtml = buildInvitationEmailHtml({
      fullName: member.fullName,
      email: user.email || cleanEmail,
      role: member.role,
      studyName: study?.studyName || study?.projectName,
      password: tempPassword,
      isNewUser,
      passwordWasReset: !isNewUser,
      frontendUrl
    });

    await transporter.sendMail({
      from: sender,
      to: cleanEmail,
      subject: 'Your HAZOP Project Portal Login Credentials',
      html: emailHtml
    });

    res.json({
      message: `Login credentials sent to ${cleanEmail}`,
      email: cleanEmail,
      portalUrl: frontendUrl
    });
  } catch (err) {
    console.error('Failed to send credentials:', err);
    res.status(500).json({ message: err.message });
  }
});

// PUT update a team member
router.put('/:id', async (req, res) => {
  try {
    const updatedMember = await TeamMember.findOneAndUpdate(
      { _id: req.params.id, companyCode: req.user.companyCode },
      { $set: req.body },
      { new: true }
    );
    if (!updatedMember) return res.status(404).json({ message: 'Team member not found' });
    
    // If role was updated, also try to update the user account's role (preserve Admin / SuperAdmin)
    if (req.body.role) {
      const cleanEmail = String(updatedMember.email || '').trim();
      await User.findOneAndUpdate(
        {
          email: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') },
          companyCode: req.user.companyCode,
          role: { $nin: ['Admin', 'SuperAdmin'] }
        },
        { $set: { role: req.body.role } }
      );
    }
    
    res.json(updatedMember);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE a team member
router.delete('/:id', async (req, res) => {
  try {
    const { reason } = req.body; // Expecting reason in the request body
    const member = await TeamMember.findOneAndDelete({ _id: req.params.id, companyCode: req.user.companyCode });
    if (!member) return res.status(404).json({ message: 'Team member not found' });

    // Send email with the deletion reason
    if (reason) {
      try {
        const transporter = createMailTransporter();
        if (transporter) {
          const mailOptions = {
            from: process.env.EMAIL_USER || process.env.SMTP_USER,
            to: member.email,
            subject: 'Removed from HAZOP Project',
            html: `
              <h2>Hello ${escapeHtml(member.fullName)},</h2>
              <p>You have been removed from the HAZOP project.</p>
              <p><strong>Reason:</strong> ${escapeHtml(reason)}</p>
              <p>If you have any questions, please contact the project administrator.</p>
            `
          };

          await transporter.sendMail(mailOptions);
          console.log(`Removal email sent to ${member.email}`);
        }
      } catch (emailErr) {
        console.error('Failed to send removal email:', emailErr);
      }
    }

    res.json({ message: 'Team member deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
