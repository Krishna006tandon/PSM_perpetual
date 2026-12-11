const express = require('express');
const router = express.Router();
const ColumnSetting = require('../models/ColumnSetting');
const auth = require('../middleware/auth');
const { requireStudyEditor } = require('../middleware/roleAuth');

router.use(auth);
router.use((req, res, next) => (req.method === 'GET' ? next() : requireStudyEditor(req, res, next)));

// GET columns for a specific registry type within a study
router.get('/:studyId/:registryType', async (req, res) => {
  try {
    const type = req.params.registryType;
    let typeQuery = type;
    if (type === 'checklists' || type === 'parking-checklist') {
      typeQuery = { $in: ['checklists', 'parking-checklist'] };
    }
    const query = { studyId: req.params.studyId, registryType: typeQuery };
    if (req.user && req.user.companyCode) {
      query.companyCode = req.user.companyCode;
    }
    let setting = await ColumnSetting.findOne(query);
    if (!setting && req.user && req.user.companyCode) {
      // Fallback without companyCode if not found
      setting = await ColumnSetting.findOne({ studyId: req.params.studyId, registryType: typeQuery });
    }
    
    // If not found, return empty columns array (defaults)
    res.json(setting || { columns: [] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST/PUT to save or update columns
router.put('/:studyId/:registryType', async (req, res) => {
  try {
    const type = req.params.registryType;
    const saveType = (type === 'checklists' || type === 'parking-checklist') ? 'parking-checklist' : type;
    const query = { studyId: req.params.studyId, registryType: { $in: [type, saveType] } };
    const update = { $set: { columns: req.body.columns, registryType: saveType } };
    if (req.user && req.user.companyCode) {
      update.$set.companyCode = req.user.companyCode;
    }
    const updated = await ColumnSetting.findOneAndUpdate(
      query,
      update,
      { new: true, upsert: true, runValidators: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
