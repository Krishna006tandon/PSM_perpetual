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
  lastAccessed: {
    type: Date,
    default: Date.now,
  }
}, { timestamps: true });

module.exports = mongoose.model('Study', studySchema);
