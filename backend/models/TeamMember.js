const mongoose = require('mongoose');

const teamMemberSchema = new mongoose.Schema({
  companyCode: { type: String },
  studyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Study',
    required: true
  },
  fullName: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true
  },
  phone: {
    type: String
  },
  company: {
    type: String
  },
  role: {
    type: String,
    required: true
  },
  discipline: {
    type: String,
    required: true
  },
  attendanceDates: {
    type: Map,
    of: Boolean,
    default: {}
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

teamMemberSchema.index({ studyId: 1, email: 1 });
teamMemberSchema.index({ email: 1 });

module.exports = mongoose.model('TeamMember', teamMemberSchema);
