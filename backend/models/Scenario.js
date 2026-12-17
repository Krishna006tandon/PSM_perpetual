const mongoose = require('mongoose');

const scenarioSchema = new mongoose.Schema({
  companyCode: { type: String },
  studyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Study', required: true },
  nodeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Node', required: true },
  
  // We can reference existing models, or we can just store strings if we want them decoupled.
  // Based on the user's requirement to "fetch", we will reference the exact documents.
  deviationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Deviation' },
  causeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Cause' },
  
  consequenceGroupId: { type: String },
  consequenceCategory: { type: String, default: '' },
  safeguardGroupId: { type: String },
  consequencesImmediate: { type: String, default: '' },
  consequencesUltimate: { type: String, default: '' },
  
  inherentRiskS: { type: String, default: '' },
  inherentRiskL: { type: String, default: '' },
  inherentRiskRR: { type: String, default: '' },
  
  presentProtection: { type: String, default: '' },
  safeguardType: { type: String, enum: ['', 'P', 'M'], default: '' },
  
  mitigatedRiskS: { type: String, default: '' },
  mitigatedRiskL: { type: String, default: '' },
  mitigatedRiskRR: { type: String, default: '' },
  
  residualRiskS: { type: String, default: '' },
  residualRiskL: { type: String, default: '' },
  residualRiskRR: { type: String, default: '' },
  
  additionalProtection: { type: String, default: '' },
  additionalProtectionType: { type: String, enum: ['', 'P', 'M'], default: '' },
  recommendationNo: { type: String, default: '' },
  recommendationAgainst: { type: String, default: '' },
  recommendationGroupId: { type: String, default: '' },
  remarks: { type: String, default: '' },
  remarksColor: { type: String, default: '' },
  status: { type: String, default: '' },
  isLopa: { type: Boolean, default: false },
  isBowtie: { type: Boolean, default: false },

  // Dynamic custom data maps for new tabs
  safeguardData: { type: Map, of: String, default: {} },
  recommendationData: { type: Map, of: String, default: {} },
  riskData: { type: Map, of: String, default: {} },
  checklistData: { type: Map, of: String, default: {} },
  actionTrackingData: { type: Map, of: String, default: {} },

  // Audit history for Action Tracking status, remarks, assignment, and due date updates
  actionHistory: [{
    field: { type: String, required: true },
    oldValue: { type: String, default: '' },
    newValue: { type: String, default: '' },
    comment: { type: String, default: '' },
    updatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedByName: { type: String, default: '' },
    updatedByEmail: { type: String, default: '' },
    updatedByRole: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now }
  }],

  // Due date extension request & count
  dueDateExtensionCount: { type: Number, default: 0 },
  dueDateExtensionRequest: {
    requestedDueDate: { type: String, default: '' },
    reason: { type: String, default: '' },
    status: { type: String, enum: ['', 'pending', 'approved', 'declined'], default: '' },
    requestedBy: { type: String, default: '' },
    requestedByEmail: { type: String, default: '' },
    requestedAt: { type: Date },
    reviewedBy: { type: String, default: '' },
    reviewedAt: { type: Date },
    reviewComment: { type: String, default: '' }
  },
  lastReminderSentAt: { type: Date },
  lastReminderSentBy: { type: String, default: '' },
  
  // LOPA specific fields (Mixed to support numeric/string SIL like '<1', scientific notation tolerances, and custom LOPA columns)
  lopaData: { type: mongoose.Schema.Types.Mixed, default: {} },
  
  order: { type: Number, default: 0 }
}, { timestamps: true });

scenarioSchema.index({ studyId: 1, nodeId: 1, order: 1 });
scenarioSchema.index({ studyId: 1, order: 1 });
scenarioSchema.index({ studyId: 1, isLopa: 1 });
scenarioSchema.index({ studyId: 1, consequenceGroupId: 1 });
scenarioSchema.index({ companyCode: 1, updatedAt: -1 });

module.exports = mongoose.model('Scenario', scenarioSchema);
