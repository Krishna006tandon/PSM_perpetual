const mongoose = require('mongoose');

const nodeSchema = new mongoose.Schema({
  companyCode: { type: String },
  studyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Study',
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  intention: {
    type: String,
    default: ''
  },
  boundary: {
    type: String,
    default: ''
  },
  eqCount: {
    type: String,
    default: ''
  },
  equipments: [{
    tagNo: String,
    equipmentName: String,
    operationCondition: String,
    capacity: String,
    moc: String,
    designTemp: String,
    designPressure: String
  }],
  order: {
    type: Number,
    default: 0
  },
  nodeNumber: {
    type: String,
    default: ''
  },
  customData: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

nodeSchema.index({ studyId: 1, order: 1, createdAt: 1 });
nodeSchema.index({ companyCode: 1, studyId: 1 });

module.exports = mongoose.model('Node', nodeSchema);
