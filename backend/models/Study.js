const mongoose = require('mongoose');

const studySchema = new mongoose.Schema({
  companyCode: { type: String },
  studyName: {
    type: String,
    required: true,
  },
  studyCoordinator: {
    type: String,
    required: true,
  },
  contactInfo: {
    type: String,
  },
  facility: {
    type: String,
    required: true,
  },
  owner: {
    type: String,
  },
  plantUnit: {
    type: String,
    required: true,
  },
  projectName: { type: String },
  clientName: { type: String },
  facilitator: { type: String },
  siteLocation: { type: String },
  businessUnit: { type: String },
  phaType: {
    type: String,
    default: 'HAZOP',
  },
  studyStatus: {
    type: String,
    default: 'Planned',
  },
  scope: { type: String },
  objective: { type: String },
  executiveSummary: { type: String },
  assumptions: [{
    assumption: String,
    valid: String,
    comments: String
  }],
  meetingDates: {
    type: [String],
    default: []
  },
  momData: {
    type: Map,
    of: String,
    default: {}
  },
  parkingChecklist: [{
    quickNotes: { type: String, default: '' },
    customData: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    order: { type: Number, default: 0 }
  }],
  nodeMarkedPids: [{
    nodeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Node' },
    title: { type: String, default: '' },
    nodeNumber: { type: String, default: '' },
    pidNumber: { type: String, default: '' },
    attachmentPath: { type: String, required: true },
    originalFileName: { type: String, default: '' },
    mimeType: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    uploadedBy: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now }
  }],
  clientLogoPath: {
    type: String,
    default: ''
  },
  reportConfig: {
    documentNo: { type: String, default: '' },
    revisionNo: { type: String, default: 'Rev. 00' },
    documentStatus: { type: String, default: 'Draft HAZOP Report' },
    reportDate: { type: String, default: '' },
    preparedBy: { type: String, default: '' },
    reviewedBy: { type: String, default: '' },
    approvedBy: { type: String, default: '' },
    reasonForIssue: { type: String, default: 'Issued for Client Review' },
    clientIntro: { type: String, default: '' },
    perpetualIntro: { type: String, default: '' },
    studyBackground: { type: String, default: '' },
    reportPurpose: { type: String, default: '' },
    processDescription: { type: String, default: '' },
    conclusionsText: { type: String, default: '' },
    referencesText: { type: String, default: '' },
    disclaimerText: { type: String, default: '' },
    workshopVenue: { type: String, default: '' },
    systemsCovered: { type: String, default: '' },
    softwareUsed: { type: String, default: 'PS-MagnaShield' },
    copyrightText: { type: String, default: 'Copyright © Perpetual Solutions 2026-27' }
  },
  lastAccessed: {
    type: Date,
    default: Date.now,
  }
}, { timestamps: true });

studySchema.index({ companyCode: 1, lastAccessed: -1, updatedAt: -1 });
studySchema.index({ companyCode: 1, owner: 1 });

module.exports = mongoose.model('Study', studySchema);
