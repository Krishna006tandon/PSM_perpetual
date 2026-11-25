import React, { useState } from 'react';
import { getApiUrl } from '../utils/apiConfig';
import './AddNodeModal.css';

const API_BASE = getApiUrl();

const AddNodeModal = ({ studyId, nodes = [], defaultInsertAfterNodeId = null, onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    description: '',
    intention: '',
    boundary: '',
    eqCount: ''
  });
  const [positionOption, setPositionOption] = useState(defaultInsertAfterNodeId || '__END__');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const token = localStorage.getItem('token');
      const payload = {
        ...formData
      };

      if (positionOption === '__START__') {
        payload.insertIndex = 0;
      } else if (positionOption !== '__END__') {
        payload.insertAfterNodeId = positionOption;
      }

      const response = await fetch(`${API_BASE}/api/nodes/${studyId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const newNode = await response.json();
        onSuccess(newNode);
      } else {
        const errData = await response.json().catch(() => ({}));
        alert(`Failed to add node: ${errData.message || 'Server error'}`);
        setIsSubmitting(false);
      }
    } catch (error) {
      console.error('Error adding node:', error);
      alert(`Error adding node: ${error.message}`);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        <div className="modal-header">
          <h3>{defaultInsertAfterNodeId ? 'Insert Node' : 'Add New Node'}</h3>
          <button className="btn-close" onClick={onClose}>&times;</button>
        </div>
        
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            
            {nodes && nodes.length > 0 && (
              <div className="form-group">
                <label>Node Position / Order</label>
                <select 
                  value={positionOption} 
                  onChange={(e) => setPositionOption(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                    fontSize: '13px',
                    backgroundColor: '#f8fafc',
                    color: '#0f172a'
                  }}
                >
                  <option value="__END__">At the end (Position {nodes.length + 1})</option>
                  <option value="__START__">At the beginning (Position 1)</option>
                  {nodes.map((n, i) => (
                    <option key={n._id} value={n._id}>
                      After Node {n.nodeNumber || i + 1}: {n.description || 'Node'}
                    </option>
                  ))}
                </select>
                <small style={{ color: '#64748b', fontSize: '11px', marginTop: '4px', display: 'block' }}>
                  Select where this node should be inserted in the node list sequence.
                </small>
              </div>
            )}

            <div className="form-group">
              <label>
                Description <span className="required-mark">*</span>
              </label>
              <input data-gramm="false" spellcheck="false" 
                type="text" 
                name="description" 
                value={formData.description} 
                onChange={handleChange} 
                required 
                placeholder="Enter node description..."
                autoFocus
              />
            </div>

            <div className="form-group">
              <label>
                Intention <span className="required-mark">*</span>
              </label>
              <input data-gramm="false" spellcheck="false" 
                type="text" 
                name="intention" 
                value={formData.intention} 
                onChange={handleChange} 
                required 
                placeholder="Enter intention..."
              />
            </div>

            <div className="form-group">
              <label>Boundary</label>
              <input data-gramm="false" spellcheck="false" 
                type="text" 
                name="boundary" 
                value={formData.boundary} 
                onChange={handleChange} 
                placeholder="Enter boundary..."
              />
            </div>

            <div className="form-group">
              <label>EQ. Count</label>
              <input data-gramm="false" spellcheck="false" 
                type="number" 
                name="eqCount" 
                value={formData.eqCount} 
                onChange={handleChange} 
                placeholder="Enter equipment count..."
              />
            </div>

          </div>
          
          <div className="modal-footer">
            <button type="button" className="btn-cancel" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" className="btn-submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : (defaultInsertAfterNodeId ? 'Insert Node' : 'Add Node')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddNodeModal;
