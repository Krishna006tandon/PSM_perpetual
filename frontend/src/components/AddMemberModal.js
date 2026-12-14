import React, { useState, useEffect } from 'react';
import { getApiUrl } from '../utils/apiConfig';
import './AddMemberModal.css';

const API_BASE = getApiUrl();

const ROLES = [
  'Study Leader',
  'Scribe',
  'Process Engineer',
  'Safety Engineer',
  'Instrument Engineer',
  'Electrical Engineer',
  'Mechanical Engineer',
  'Operations Lead',
  'Maintenance Lead',
  'Environmental Engineer',
  'Project Manager',
  'Manager',
  'Facilitator',
  'Subject Matter Expert',
  'Action Owner',
  'External Consultant',
  'Observer',
  'Reviewer'
];

const DISCIPLINES = [
  'Chemical Engineering',
  'Process Safety',
  'Instrumentation & Controls',
  'Electrical',
  'Mechanical',
  'Operations',
  'Maintenance',
  'Environmental',
  'Management',
  'IT & Digitalization',
  'Admin & HR',
  'External Consultant'
];

const AddMemberModal = ({ studyId, member, onClose, onSuccess }) => {
  const isEdit = Boolean(member && member._id);

  const [formData, setFormData] = useState({
    fullName: member?.fullName || '',
    email: member?.email || '',
    phone: member?.phone || '',
    company: member?.company || '',
    role: member?.role || 'Study Leader',
    discipline: member?.discipline || 'Process Safety',
    resetPassword: false
  });

  useEffect(() => {
    if (member) {
      setFormData({
        fullName: member.fullName || '',
        email: member.email || '',
        phone: member.phone || '',
        company: member.company || '',
        role: member.role || 'Study Leader',
        discipline: member.discipline || 'Process Safety',
        resetPassword: false
      });
    }
  }, [member]);

  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setFormData({ ...formData, [e.target.name]: value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const token = localStorage.getItem('token');
      const url = isEdit 
        ? `${API_BASE}/api/teams/${member._id}`
        : `${API_BASE}/api/teams/${studyId}`;
      const method = isEdit ? 'PUT' : 'POST';

      const payload = isEdit
        ? (({ resetPassword, ...rest }) => rest)(formData)
        : formData;

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const data = await response.json();
        onSuccess(data);
      } else {
        const error = await response.json();
        alert(`Error: ${error.message || 'Operation failed'}`);
      }
    } catch (error) {
      console.error(isEdit ? 'Failed to update team member:' : 'Failed to add team member:', error);
      alert(isEdit ? 'Failed to update team member' : 'Failed to add team member');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="member-modal">
        <div className="member-modal-header">
          <div className="member-modal-title">
            <span className="icon">{isEdit ? '✏️' : '👥'}</span> {isEdit ? 'EDIT TEAM MEMBER' : 'ADD TEAM MEMBER'}
          </div>
          <button className="member-modal-close" onClick={onClose}>&times;</button>
        </div>

        <form className="member-modal-body" onSubmit={handleSubmit}>
          <div className="form-group-row">
            <label>FULL NAME</label>
            <input data-gramm="false" spellcheck="false" data-spellcheck="false"
              type="text" 
              name="fullName" 
              value={formData.fullName} 
              onChange={handleChange} 
              required 
            />
          </div>
          <div className="form-group-row">
            <label>EMAIL</label>
            <input data-gramm="false" spellcheck="false" 
              type="email" 
              name="email" 
              value={formData.email} 
              onChange={handleChange} 
              required 
            />
          </div>
          <div className="form-group-row">
            <label>PHONE</label>
            <input data-gramm="false" spellcheck="false" 
              type="text" 
              name="phone" 
              value={formData.phone} 
              onChange={handleChange} 
            />
          </div>
          <div className="form-group-row">
            <label>COMPANY / ORGANISATION</label>
            <input data-gramm="false" spellcheck="false" data-spellcheck="false"
              type="text" 
              name="company" 
              value={formData.company} 
              onChange={handleChange} 
            />
          </div>
          <div className="form-group-row">
            <label>ROLE</label>
            <select name="role" value={formData.role} onChange={handleChange}>
              {ROLES.map(role => (
                <option key={role} value={role}>{role}</option>
              ))}
            </select>
          </div>
          <div className="form-group-row">
            <label>DISCIPLINE</label>
            <select name="discipline" value={formData.discipline} onChange={handleChange}>
              {DISCIPLINES.map(disc => (
                <option key={disc} value={disc}>{disc}</option>
              ))}
            </select>
          </div>
          {!isEdit && (
            <div className="form-group-row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <label>CREDENTIALS</label>
              <label
                style={{
                  flex: 1,
                  width: 'auto',
                  textAlign: 'left',
                  paddingRight: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: 'var(--text-primary, #475569)',
                  letterSpacing: 'normal',
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  name="resetPassword"
                  checked={formData.resetPassword}
                  onChange={handleChange}
                  style={{ flex: 'none', width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <span>Generate &amp; email new password if account already exists</span>
              </label>
            </div>
          )}

          <div className="member-modal-footer">
            <button type="button" className="btn-cancel" onClick={onClose}>CANCEL</button>
            <button type="submit" className="btn-save" disabled={loading}>
              {loading ? 'SAVING...' : (isEdit ? 'UPDATE MEMBER' : 'SAVE MEMBER')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddMemberModal;
