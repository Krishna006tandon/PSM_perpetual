const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Node = require('../models/Node');
const Study = require('../models/Study');
const auth = require('../middleware/auth');
const checkStudyAccess = require('../middleware/checkStudyAccess');
const { requireStudyEditor } = require('../middleware/roleAuth');
const { sortNodes } = require('../utils/nodeSortHelper');

// Multer storage for Node Marked P&ID uploads
const markedPidStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const dir = path.join(__dirname, '..', 'uploads', 'node-marked-pids');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const uploadMarkedPid = multer({ storage: markedPidStorage });

// Apply auth middleware
router.use(auth);
router.use((req, res, next) => (req.method === 'GET' ? next() : requireStudyEditor(req, res, next)));

// PUT to reorder nodes in bulk (globally before :studyId param matcher)
router.put('/reorder', async (req, res) => {
  try {
    const { nodes } = req.body; // Array of { id, order } or array of { id, order, nodeNumber }
    if (!Array.isArray(nodes)) {
      return res.status(400).json({ message: 'nodes array is required' });
    }
    
    // Process bulk updates
    const updatePromises = nodes.map((node, idx) => {
      const id = node.id || node._id;
      const order = typeof node.order === 'number' ? node.order : idx;
      const nodeNumber = node.nodeNumber || String(idx + 1);
      return Node.findByIdAndUpdate(id, { order, nodeNumber });
    });
    
    await Promise.all(updatePromises);
    res.json({ message: 'Reordered successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Apply checkStudyAccess middleware to routes targeting a specific study
router.use('/:studyId', checkStudyAccess);

// PUT to reorder nodes in bulk for a specific study
router.put('/:studyId/reorder', async (req, res) => {
  try {
    const { nodes } = req.body;
    if (!Array.isArray(nodes)) {
      return res.status(400).json({ message: 'nodes array is required' });
    }
    
    const updatePromises = nodes.map((node, idx) => {
      const id = node.id || node._id;
      const order = typeof node.order === 'number' ? node.order : idx;
      const nodeNumber = node.nodeNumber || String(idx + 1);
      return Node.findByIdAndUpdate(id, { order, nodeNumber });
    });
    
    await Promise.all(updatePromises);
    res.json({ message: 'Reordered successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET Node Marked P&IDs for a specific study
router.get('/:studyId/marked-pids', async (req, res) => {
  try {
    const study = await Study.findOne({ _id: req.params.studyId, companyCode: req.user.companyCode }).select('nodeMarkedPids');
    if (!study) {
      return res.status(404).json({ message: 'Study not found' });
    }
    res.json(study.nodeMarkedPids || []);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST upload one or more Node Marked P&IDs for a specific study
router.post('/:studyId/marked-pids', uploadMarkedPid.array('files', 20), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'Please select at least one P&ID file to upload' });
    }

    const study = await Study.findOne({ _id: req.params.studyId, companyCode: req.user.companyCode });
    if (!study) {
      return res.status(404).json({ message: 'Study not found' });
    }

    const { title = '', nodeNumber = '', pidNumber = '', nodeId = '' } = req.body || {};
    const uploadedBy = req.user?.name || req.user?.email || '';

    const newEntries = req.files.map((file) => ({
      ...(nodeId ? { nodeId } : {}),
      title: title.trim() || file.originalname.replace(/\.[^/.]+$/, ''),
      nodeNumber: nodeNumber.trim(),
      pidNumber: pidNumber.trim(),
      attachmentPath: `/uploads/node-marked-pids/${file.filename}`,
      originalFileName: file.originalname,
      mimeType: file.mimetype,
      fileSize: file.size,
      uploadedBy,
      uploadedAt: new Date()
    }));

    study.nodeMarkedPids = [...(study.nodeMarkedPids || []), ...newEntries];
    await study.save();

    res.status(201).json(study.nodeMarkedPids);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE a Node Marked P&ID from a study
router.delete('/:studyId/marked-pids/:pidId', async (req, res) => {
  try {
    const study = await Study.findOne({ _id: req.params.studyId, companyCode: req.user.companyCode });
    if (!study) {
      return res.status(404).json({ message: 'Study not found' });
    }

    const target = (study.nodeMarkedPids || []).find(p => String(p._id) === String(req.params.pidId));
    if (!target) {
      return res.status(404).json({ message: 'Node Marked P&ID not found' });
    }

    if (target.attachmentPath) {
      const filePath = path.join(__dirname, '..', target.attachmentPath.replace(/^\//, ''));
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    study.nodeMarkedPids = (study.nodeMarkedPids || []).filter(p => String(p._id) !== String(req.params.pidId));
    await study.save();

    res.json(study.nodeMarkedPids);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET all nodes for a specific study
router.get('/:studyId', async (req, res) => {
  try {
    const rawNodes = await Node.find({ companyCode: req.user.companyCode, studyId: req.params.studyId }).sort({ order: 1, createdAt: 1 }).lean();
    res.json(sortNodes(rawNodes));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST a new node row (supports appending or inserting in between two nodes)
router.post('/:studyId', async (req, res) => {
  try {
    const { insertAfterNodeId, insertBeforeNodeId, insertIndex, ...nodeData } = req.body;
    
    // Fetch all existing nodes for this study ordered
    const existingNodes = sortNodes(await Node.find({ companyCode: req.user.companyCode, studyId: req.params.studyId }).sort({ order: 1, createdAt: 1 }));
    
    let targetIndex = existingNodes.length; // Default: append at end
    
    if (insertAfterNodeId) {
      const idx = existingNodes.findIndex(n => String(n._id) === String(insertAfterNodeId));
      if (idx !== -1) {
        targetIndex = idx + 1;
      }
    } else if (insertBeforeNodeId) {
      const idx = existingNodes.findIndex(n => String(n._id) === String(insertBeforeNodeId));
      if (idx !== -1) {
        targetIndex = idx;
      }
    } else if (typeof insertIndex === 'number' && !isNaN(insertIndex)) {
      targetIndex = Math.max(0, Math.min(insertIndex, existingNodes.length));
    }
    
    const newNode = new Node({
      companyCode: req.user.companyCode,
      studyId: req.params.studyId,
      order: targetIndex,
      nodeNumber: String(targetIndex + 1),
      ...nodeData
    });

    const savedNode = await newNode.save();

    // Splice new node into existing list and re-index order and nodeNumber for all nodes
    existingNodes.splice(targetIndex, 0, savedNode);
    const updateOps = existingNodes.map((node, i) => 
      Node.findByIdAndUpdate(node._id, {
        order: i,
        nodeNumber: String(i + 1)
      })
    );
    await Promise.all(updateOps);

    res.status(201).json(savedNode);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT to update a specific node (auto-save on cell edit)
router.put('/:id', async (req, res) => {
  try {
    const { _id, __v, createdAt, updatedAt, ...updateFields } = req.body || {};
    const updatedNode = await Node.findByIdAndUpdate(
      req.params.id,
      { $set: updateFields },
      { new: true, runValidators: true }
    );
    
    if (!updatedNode) {
      return res.status(404).json({ message: 'Node not found' });
    }
    
    res.json(updatedNode);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE a specific node row
router.delete('/:id', async (req, res) => {
  try {
    const deletedNode = await Node.findByIdAndDelete(req.params.id);
    if (!deletedNode) {
      return res.status(404).json({ message: 'Node not found' });
    }

    // Re-index remaining nodes for this study
    if (deletedNode.studyId) {
      const remainingNodes = sortNodes(await Node.find({ studyId: deletedNode.studyId }).sort({ order: 1, createdAt: 1 }));
      const updateOps = remainingNodes.map((node, i) => 
        Node.findByIdAndUpdate(node._id, { order: i, nodeNumber: String(i + 1) })
      );
      await Promise.all(updateOps);
    }

    res.json({ message: 'Node deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST duplicate node and all its scenarios
router.post('/:studyId/:nodeId/duplicate', async (req, res) => {
  try {
    const { studyId, nodeId } = req.params;
    const Scenario = require('../models/Scenario');
    
    const sourceNode = await Node.findById(nodeId);
    if (!sourceNode) {
      return res.status(404).json({ message: 'Source node not found' });
    }

    const existingNodes = sortNodes(await Node.find({ companyCode: req.user.companyCode, studyId }).sort({ order: 1, createdAt: 1 }));
    const sourceIdx = existingNodes.findIndex(n => String(n._id) === String(nodeId));
    const targetIdx = sourceIdx !== -1 ? sourceIdx + 1 : existingNodes.length;

    const newNode = new Node({
      companyCode: req.user.companyCode,
      studyId,
      description: req.body.description || `${sourceNode.description} (Copy)`,
      intention: sourceNode.intention,
      boundary: sourceNode.boundary,
      eqCount: sourceNode.eqCount,
      equipments: sourceNode.equipments ? sourceNode.equipments.map(e => ({ ...(e.toObject ? e.toObject() : e), _id: undefined })) : [],
      order: targetIdx,
      nodeNumber: String(targetIdx + 1),
      customData: sourceNode.customData
    });

    const savedNode = await newNode.save();

    existingNodes.splice(targetIdx, 0, savedNode);
    const updateOps = existingNodes.map((n, i) => 
      Node.findByIdAndUpdate(n._id, { order: i, nodeNumber: String(i + 1) })
    );
    await Promise.all(updateOps);

    // Duplicate all scenarios belonging to sourceNode
    const sourceScenarios = await Scenario.find({ studyId, nodeId }).sort({ order: 1 });
    
    if (sourceScenarios.length > 0) {
      const scenarioClones = sourceScenarios.map(sc => {
        const scObj = sc.toObject();
        delete scObj._id;
        delete scObj.createdAt;
        delete scObj.updatedAt;
        scObj.nodeId = savedNode._id;
        return scObj;
      });
      await Scenario.insertMany(scenarioClones);
    }

    res.status(201).json(savedNode);
  } catch (err) {
    console.error('Error duplicating node:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
