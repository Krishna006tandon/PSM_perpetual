const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
require('dotenv').config();

const studyRoutes = require('./routes/studyRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();

// Middleware
app.use(cors({
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(compression({
  filter: (req, res) => {
    if (req.path && req.path.startsWith('/uploads')) return false;
    return compression.filter(req, res);
  }
}));
app.use(express.json({ limit: '10gb' }));
app.use(express.urlencoded({ limit: '10gb', extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { acceptRanges: true }));

// Routes from HEAD
const mocRoutes = require('./routes/mocRoutes');
const checklistTemplateRoutes = require('./routes/checklistTemplateRoutes');
const incidentRoutes = require('./routes/incidentRoutes');
app.use('/api/mocs', mocRoutes);
app.use('/api/checklist-templates', checklistTemplateRoutes);
app.use('/api/incidents', incidentRoutes);

// Disallow search bots on the API subdomain
app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    res.send("User-agent: *\nDisallow: /\n");
});

// A simple test route to make sure the server is working
app.get('/api/test', (req, res) => {
    res.json({ message: 'MOC Backend Server is up and running!' });
});

// Routes from origin/main
const authRoutes = require('./routes/authRoutes');
const publicRoutes = require('./routes/publicRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const teamRoutes = require('./routes/teamRoutes');
const documentRoutes = require('./routes/documentRoutes');
const nodeRoutes = require('./routes/nodeRoutes');
const deviationRoutes = require('./routes/deviationRoutes');
const causeRoutes = require('./routes/causeRoutes');
const scenarioRoutes = require('./routes/scenarioRoutes');
const columnRoutes = require('./routes/columnRoutes');
const riskCriteriaRoutes = require('./routes/riskCriteriaRoutes');
const bowtieRoutes = require('./routes/bowtieRoutes');
const ticketRoutes = require('./routes/ticketRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/studies', studyRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/nodes', nodeRoutes);
app.use('/api/deviations', deviationRoutes);
app.use('/api/causes', causeRoutes);
app.use('/api/scenarios', scenarioRoutes);
app.use('/api/columns', columnRoutes);
app.use('/api/risk-criteria', riskCriteriaRoutes);
app.use('/api/bowtie', bowtieRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/analytics', analyticsRoutes);

// Database connection
// Global JSON error handler so CORS headers and readable error details are preserved
app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (!res.headersSent) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    message: err.message || 'Internal Server Error'
  });
});

const { initBackupScheduler } = require('./services/backupService');
const MONGODB_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
const PORT = process.env.PORT || 5000;

mongoose.connect(MONGODB_URI)
  .then(() => {
    console.log('✅ Connected to MongoDB Atlas successfully.');
    // Start automated daily 6:00 PM IST backup scheduler
    initBackupScheduler();
    const httpServer = app.listen(PORT, () => {
      console.log(`🚀 Server is running on port ${PORT}`);
      httpServer.requestTimeout = 0;
      httpServer.headersTimeout = 0;
      httpServer.setTimeout(0);
    });
  })
  .catch(err => {
    console.error('❌ Failed to connect to MongoDB Atlas:', err);
    process.exit(1);
  });



// ---- TEMPORARY SCRIPT TO SEED MOCK REVENUE & PACKAGES ----
const Transaction = require('./models/Transaction');
const SubscriptionPackage = require('./models/SubscriptionPackage');

mongoose.connection.once('open', async () => {
  try {
    const txCount = await Transaction.countDocuments();
    if (txCount === 0) {
      await Transaction.create([
        { orderId: 'mock_1', paymentId: 'mock_pay_1', amount: 14999, status: 'Success' },
        { orderId: 'mock_2', paymentId: 'mock_pay_2', amount: 24999, status: 'Success' },
        { orderId: 'mock_3', paymentId: 'mock_pay_3', amount: 9999, status: 'Success' }
      ]);
      console.log('Seeded mock transactions');
    }

    // Seed default packages only if none exist so owner edits are persisted
    const pkgCount = await SubscriptionPackage.countDocuments();
    if (pkgCount === 0) {
      await SubscriptionPackage.create([
        {
          name: 'HAZOP+LOPA (4 Users)',
          price: 900000,
          billingCycle: 'Both',
          hasAnnual: true,
          annualPrice: 225000,
          hasOneTime: true,
          oneTimePrice: 900000,
          maxProjects: -1,
          maxUsers: 4,
          features: ['PHA', 'LOPA'],
          isActive: true
        },
        {
          name: 'HAZOP Standalone',
          price: 300000,
          billingCycle: 'Both',
          hasAnnual: true,
          annualPrice: 75000,
          hasOneTime: true,
          oneTimePrice: 300000,
          maxProjects: -1,
          maxUsers: 1,
          features: ['PHA'],
          isActive: true
        },
        {
          name: 'LOPA Standalone',
          price: 300000,
          billingCycle: 'Both',
          hasAnnual: true,
          annualPrice: 75000,
          hasOneTime: true,
          oneTimePrice: 300000,
          maxProjects: -1,
          maxUsers: 1,
          features: ['LOPA'],
          isActive: true
        },
        {
          name: 'MOC Standalone',
          price: 300000,
          billingCycle: 'Both',
          hasAnnual: true,
          annualPrice: 75000,
          hasOneTime: true,
          oneTimePrice: 300000,
          maxProjects: -1,
          maxUsers: 1,
          features: ['MOC'],
          isActive: true
        },
        {
          name: 'BOW Tie Standalone',
          price: 300000,
          billingCycle: 'Both',
          hasAnnual: true,
          annualPrice: 75000,
          hasOneTime: true,
          oneTimePrice: 300000,
          maxProjects: -1,
          maxUsers: 1,
          features: ['BOWTIE'],
          isActive: true
        },
        {
          name: 'Full Enterprise PSM Suite',
          price: 1500000,
          billingCycle: 'Both',
          hasAnnual: true,
          annualPrice: 375000,
          hasOneTime: true,
          oneTimePrice: 1500000,
          maxProjects: -1,
          maxUsers: 10,
          features: ['PHA', 'MOC', 'LOPA', 'BOWTIE', 'INCIDENT'],
          isActive: true
        }
      ]);
      console.log('Seeded realistic subscription packages aligned with Excel pricing model');
    }

    // ---- SEED DATA FOR FULL PDF EXPORT ----
    const Study = require('./models/Study');
    const Session = require('./models/Session');
    const StudyRevision = require('./models/StudyRevision');
    const StudyDocument = require('./models/StudyDocument');
    
    const sampleStudy = await Study.findOne();
    if (sampleStudy) {
      // Seed Assumptions
      if (!sampleStudy.assumptions || sampleStudy.assumptions.length === 0) {
        sampleStudy.executiveSummary = 'This report documents the results of the HAZOP study conducted at the facility. The team identified potential hazards and operability issues...';
        sampleStudy.scope = 'Complete HAZOP study of Plant 1';
        sampleStudy.objective = 'Systematically identify potential hazards and operability issues in a process to improve safety and efficiency.';
        sampleStudy.assumptions = [
          { assumption: 'The process will work in accordance to its design.', valid: 'Y', comments: 'Equipment works as expected.' },
          { assumption: 'Operators are competent and well trained.', valid: 'Y', comments: 'Training is provided to all new personnel.' }
        ];
        await sampleStudy.save();
      }

      // Seed Sessions
      const sessionCount = await Session.countDocuments({ studyId: sampleStudy._id });
      if (sessionCount === 0) {
        await Session.create([
          { studyId: sampleStudy._id, date: '23-Apr-25', duration: '7.75', description: 'Initiated with corresponding P&ID, 5 nodes completed.', placesUsed: 'Session: 1.1, 2.1', comment: '' },
          { studyId: sampleStudy._id, date: '24-Apr-25', duration: '8.50', description: 'Continued with Node 6.', placesUsed: 'Session: 6.1, 7.1', comment: '' }
        ]);
      }

      // Seed Revisions
      const revCount = await StudyRevision.countDocuments({ studyId: sampleStudy._id });
      if (revCount === 0) {
        await StudyRevision.create([
          { studyId: sampleStudy._id, revision: '00', startDate: '23-Apr-25', endDate: '24-Jun-25', changesMade: 'Report Preparation', changedBy: 'Admin', reviewBy: 'Manager', approvedBy: 'Director', comments: '' }
        ]);
      }

      // Seed Documents
      const docCount = await StudyDocument.countDocuments({ studyId: sampleStudy._id });
      if (docCount === 0) {
        await StudyDocument.create([
          { studyId: sampleStudy._id, documentType: 'P&ID', revisionNumber: '3', originalFileName: '112120-PR03-CP-0100', attachmentPath: '/docs/1.pdf', comment: '', placesUsed: 'Nodes: 1' },
          { studyId: sampleStudy._id, documentType: 'P&ID', revisionNumber: '4', originalFileName: '112120-PR03-CP-0101', attachmentPath: '/docs/2.pdf', comment: '', placesUsed: 'Nodes: 3' }
        ]);
      }
    }

  } catch(e) {
    console.log('Error seeding data', e);
  }
});
// ------------------------------------------------
