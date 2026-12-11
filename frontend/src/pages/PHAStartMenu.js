import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { getApiUrl } from '../utils/apiConfig';
import {
  downloadStudyExcelBackup,
  isFullBackupWorkbook,
  parseStudyBackupWorkbook
} from '../utils/studyExcelBackup';
import './PHAStartMenu.css';

const API_BASE = getApiUrl();

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#00a896' }}>
    <circle cx="12" cy="12" r="10"></circle>
    <line x1="12" y1="8" x2="12" y2="16"></line>
    <line x1="8" y1="12" x2="16" y2="12"></line>
  </svg>
);

const FolderIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#8898aa' }}>
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
  </svg>
);

const ClockIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#5e72e4' }}>
    <circle cx="12" cy="12" r="10"></circle>
    <polyline points="12 6 12 12 16 14"></polyline>
  </svg>
);

const FileIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#c3cdd6' }}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
    <polyline points="14 2 14 8 20 8"></polyline>
    <line x1="16" y1="13" x2="8" y2="13"></line>
    <line x1="16" y1="17" x2="8" y2="17"></line>
    <polyline points="10 9 9 9 8 9"></polyline>
  </svg>
);

const PHAStartMenu = ({ onStudyCreated, onLogout, canEdit, isAdmin }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [recentStudies, setRecentStudies] = useState([]);
  const [formData, setFormData] = useState({
    studyName: '',
    studyCoordinator: '',
    contactInfo: '',
    facility: '',
    owner: '',
    plantUnit: '',
    phaType: 'HAZOP',
    studyStatus: 'Planned'
  });
  const [isImporting, setIsImporting] = useState(false);
  const [exportingStudyId, setExportingStudyId] = useState(null);
  const [studyToDelete, setStudyToDelete] = useState(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const adminAllowed = Boolean(isAdmin) || ['admin', 'superadmin', 'owner'].includes(String(currentUser?.role || '').trim().toLowerCase());

  
  useEffect(() => {
    fetchCurrentUser();
  }, []);

  const fetchCurrentUser = async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const user = await res.json();
        setCurrentUser(user);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchRecentStudies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchRecentStudies = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE}/api/studies/recent?all=true`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        setRecentStudies(data);
      } else if (response.status === 401) {
        if (onLogout) onLogout();
      }
    } catch (error) {
      console.error('Failed to fetch recent studies:', error);
    }
  };

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleCreateStudy = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE}/api/studies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        const newStudy = await response.json();
        setIsModalOpen(false);
        if (onStudyCreated) {
          onStudyCreated(newStudy);
        }
      } else if (response.status === 401) {
        console.error('Unauthorized: Token expired or invalid');
        if (onLogout) onLogout();
      } else {
        console.error('Failed to create study');
      }
    } catch (error) {
      console.error('Error creating study:', error);
    }
  };

  const handleExportBackup = async (study) => {
    setExportingStudyId(study._id);
    try {
      const token = localStorage.getItem('token');
      await downloadStudyExcelBackup(study._id, study.studyName, token);
    } catch (err) {
      console.error('Backup export error:', err);
      alert(err.message || 'Failed to download study Excel backup.');
    } finally {
      setExportingStudyId(null);
    }
  };

  const handleConfirmDeleteStudy = async () => {
    if (!studyToDelete) return;
    if (deleteConfirmText.trim() !== String(studyToDelete.studyName || '').trim()) {
      alert('Please type the exact study name to confirm deletion.');
      return;
    }

    setIsDeleting(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/studies/${studyToDelete._id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.message || 'Failed to delete study.');
        return;
      }
      setRecentStudies(prev => prev.filter(s => s._id !== studyToDelete._id));
      setStudyToDelete(null);
      setDeleteConfirmText('');
    } catch (err) {
      console.error('Delete study error:', err);
      alert('Failed to delete study.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setIsImporting(true);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array' });
      const token = localStorage.getItem('token');
      const baseUrl = API_BASE;

      // Full multi-sheet study backup restore (cross-account portable)
      if (isFullBackupWorkbook(workbook)) {
        if (!adminAllowed) {
          alert('Only Admin accounts can import a full Study Backup.');
          return;
        }
        const backupPayload = parseStudyBackupWorkbook(workbook);
        const importRes = await fetch(`${baseUrl}/api/studies/import-backup`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(backupPayload)
        });
        const importData = await importRes.json().catch(() => ({}));
        if (!importRes.ok) {
          throw new Error(importData.message || 'Failed to import study backup.');
        }

        const c = importData.counts || {};
        alert(
          `Study backup restored successfully!\nNodes: ${c.nodes || 0}, Deviations: ${c.deviations || 0}, Causes: ${c.causes || 0}, Scenarios: ${c.scenarios || 0}, BowTies: ${c.bowties || 0}`
        );
        await fetchRecentStudies();
        if (onStudyCreated && importData.study) {
          onStudyCreated(importData.study);
        }
        return;
      }

      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
      console.log("DEBUG: Parsed rows from file:", rows);

      // 1. Create a new Study using the file name
      const fileNameStr = file.name.replace(/\.[^/.]+$/, "");
      const studyRes = await fetch(`${baseUrl}/api/studies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          studyName: fileNameStr,
          studyCoordinator: 'Imported',
          facility: 'Imported',
          plantUnit: 'Imported',
          phaType: 'HAZOP',
          studyStatus: 'Planned'
        })
      });
      
      if (!studyRes.ok) throw new Error('Failed to create study');
      const newStudy = await studyRes.json();
      
      // 2. Create an initial Node
      const nodeRes = await fetch(`${baseUrl}/api/nodes/${newStudy._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ description: 'Imported Node 1' })
      });
      if (!nodeRes.ok) throw new Error('Failed to create node');
      const newNode = await nodeRes.json();
      const targetNodeId = newNode._id;

      // 3. Keep track of created deviations and causes in memory to avoid duplicates
      let localDeviations = [];
      let localCauses = [];
      
      let importedCount = 0;

      for (const row of rows) {
        if (!row['DEVIATION'] && !row['DEVIATION (PARAM)'] && !row['CAUSE'] && !row['CONSEQUENCE (IMMEDIATE)']) {
          console.log("DEBUG: Skipping empty row", row);
          continue;
        }
        
        console.log("DEBUG: Importing row", row);

        const param = row['DEVIATION (PARAM)'] || '';
        const mat = row['DEVIATION (MATERIAL)'] || '';
        const eq = row['DEVIATION (EQUIPMENT)'] || '';
        const ins = row['DEVIATION (INSTRUMENT)'] || '';
        const devAuto = row['DEVIATION'] || '';
        
        let devId = null;
        let existingDev = localDeviations.find(d => 
          (d.deviationAuto && devAuto && d.deviationAuto === devAuto) ||
          (d.parameter === param && d.processFlowMaterial === mat && d.locationFrom === eq && d.locationTo === ins)
        );

        if (existingDev) {
          devId = existingDev._id;
        } else if (devAuto || param || mat) {
          const res = await fetch(`${baseUrl}/api/deviations/${newStudy._id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ parameter: param, processFlowMaterial: mat, locationFrom: eq, locationTo: ins, deviationAuto: devAuto })
          });
          if (res.ok) {
            const newDev = await res.json();
            localDeviations.push(newDev);
            devId = newDev._id;
          }
        }

        const causeDesc = row['CAUSE'] || '';
        let causeId = null;
        if (causeDesc) {
          let existingCause = localCauses.find(c => c.description === causeDesc);
          if (existingCause) {
            causeId = existingCause._id;
          } else {
            const res = await fetch(`${baseUrl}/api/causes/${newStudy._id}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ description: causeDesc })
            });
            if (res.ok) {
              const newCause = await res.json();
              localCauses.push(newCause);
              causeId = newCause._id;
            }
          }
        }

        const calcRisk = (sVal, lVal) => {
          const s = parseInt(sVal) || 0;
          const l = parseInt(lVal) || 0;
          return (s && l) ? (s * l) : '';
        };
        const inRiskRR = row['INHERENT RISK RR'] || calcRisk(row['INHERENT RISK S'], row['INHERENT RISK L']);
        const mitRiskRR = row['MITIGATED RISK RR'] || calcRisk(row['MITIGATED RISK S'], row['MITIGATED RISK L']);
        const resRiskRR = row['RESIDUAL RISK RR'] || calcRisk(row['RESIDUAL RISK S'], row['RESIDUAL RISK L']);

        const scRes = await fetch(`${baseUrl}/api/scenarios/${newStudy._id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            nodeId: targetNodeId,
            ...(devId ? { deviationId: devId } : {}),
            ...(causeId ? { causeId: causeId } : {}),
            consequencesImmediate: row['CONSEQUENCE (IMMEDIATE)'] || '',
            consequencesUltimate: row['CONSEQUENCE (ULTIMATE)'] || '',
            consequenceCategory: row['CAT'] || '',
            inherentRiskS: row['INHERENT RISK S'] || '',
            inherentRiskL: row['INHERENT RISK L'] || '',
            inherentRiskRR: inRiskRR,
            presentProtection: row['PRESENT/PLANNED PROTECTION'] || '',
            mitigatedRiskS: row['MITIGATED RISK S'] || '',
            mitigatedRiskL: row['MITIGATED RISK L'] || '',
            mitigatedRiskRR: mitRiskRR,
            additionalProtection: row['ADDITIONAL PROTECTION'] || '',
            residualRiskS: row['RESIDUAL RISK S'] || '',
            residualRiskL: row['RESIDUAL RISK L'] || '',
            residualRiskRR: resRiskRR,
            remarks: row['REMARKS'] || '',
            status: row['STATUS'] || 'Open'
          })
        });
        
        if (!scRes.ok) {
          const errText = await scRes.text();
          throw new Error(`Failed to save scenario: ${errText}`);
        }
        importedCount++;
      }

      console.log(`DEBUG: Successfully imported ${importedCount} scenarios`);
      alert(`File imported successfully! Imported ${importedCount} scenarios. Opening new study...`);
      if (onStudyCreated) {
        onStudyCreated(newStudy);
      }
    } catch (error) {
      console.error('Import error:', error);
      alert(error?.message || 'Failed to import study from file.');
    } finally {
      setIsImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="pha-container">
      <div className="pha-header">
        <h1 className="pha-title">
          WELCOME <span className="pha-title-separator">—</span> START MENU
        </h1>
        <div className="pha-title-underline"></div>
      </div>

      <div className="pha-content">
        <div className="pha-actions">
          {canEdit && (
            <button className="pha-action-card" onClick={() => setIsModalOpen(true)}>
              <div className="pha-action-icon-wrapper create-icon">
                <PlusIcon />
              </div>
              <div className="pha-action-text">
                <h2>CREATE NEW UNIT</h2>
                <p>Start a fresh PHA study</p>
              </div>
            </button>
          )}

          {(canEdit || adminAllowed) && (
            <>
              <button
                className="pha-action-card"
                disabled={isImporting}
                onClick={() => document.getElementById('dashboard-file-upload').click()}
              >
                <div className="pha-action-icon-wrapper open-icon">
                  <FolderIcon />
                </div>
                <div className="pha-action-text">
                  <h2>{isImporting ? 'IMPORTING...' : 'IMPORT BACKUP / FILE'}</h2>
                  <p>Upload Excel study backup (.xlsx) or sheet</p>
                </div>
              </button>
              <input 
                id="dashboard-file-upload" 
                type="file" 
                accept=".csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel" 
                style={{display: 'none'}} 
                onChange={handleFileUpload} 
              />
            </>
          )}
        </div>

        <div className="pha-recent-studies">
          <div className="pha-recent-header">
            <ClockIcon />
            <span>RECENT STUDIES</span>
          </div>
          
          {recentStudies.length === 0 ? (
            <div className="pha-recent-empty">
              <FileIcon />
              <p>NO STUDIES YET</p>
            </div>
          ) : (
            <div className="pha-recent-list">
              {recentStudies.map(study => (
                <div key={study._id} className="recent-study-item">
                  <div className="recent-study-info">
                    <h4>{study.studyName}</h4>
                    <p>{study.phaType} • {new Date(study.lastAccessed).toLocaleDateString()}</p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    {adminAllowed && (
                      <button
                        type="button"
                        onClick={() => handleExportBackup(study)}
                        disabled={exportingStudyId === study._id}
                        title="Download full study Excel backup (.xlsx)"
                        style={{
                          padding: '6px 12px',
                          backgroundColor: '#ecfdf5',
                          color: '#047857',
                          border: '1px solid #a7f3d0',
                          borderRadius: '6px',
                          fontWeight: 700,
                          fontSize: '12px',
                          cursor: exportingStudyId === study._id ? 'wait' : 'pointer'
                        }}
                      >
                        {exportingStudyId === study._id ? '⏳ Exporting...' : '📥 Excel Backup'}
                      </button>
                    )}
                    <button className="open-study-btn" onClick={() => onStudyCreated(study)}>OPEN</button>
                    {adminAllowed && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudyToDelete(study);
                          setDeleteConfirmText('');
                        }}
                        title="Delete study permanently"
                        style={{
                          padding: '6px 10px',
                          backgroundColor: '#fef2f2',
                          color: '#dc2626',
                          border: '1px solid #fecaca',
                          borderRadius: '6px',
                          fontWeight: 700,
                          fontSize: '12px',
                          cursor: 'pointer'
                        }}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h2>Create New Unit</h2>
              <button className="modal-close" onClick={() => setIsModalOpen(false)}>&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="form-group">
                <label>Study Name</label>
                <input data-gramm="false" spellcheck="false" type="text" name="studyName" value={formData.studyName} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label>Study Coordinator</label>
                <input data-gramm="false" spellcheck="false" type="text" name="studyCoordinator" value={formData.studyCoordinator} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label>Contact Info</label>
                <input data-gramm="false" spellcheck="false" type="text" name="contactInfo" value={formData.contactInfo} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label>Facility</label>
                <input data-gramm="false" spellcheck="false" type="text" name="facility" value={formData.facility} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label>Owner</label>
                <input data-gramm="false" spellcheck="false" type="text" name="owner" value={formData.owner} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label>Plant / Unit</label>
                <input data-gramm="false" spellcheck="false" type="text" name="plantUnit" value={formData.plantUnit} onChange={handleInputChange} />
              </div>
              
              <div className="form-group">
                <label>PHA Type</label>
                <select name="phaType" value={formData.phaType} onChange={handleInputChange}>
                  <option value="HAZOP">HAZOP</option>
                  <option value="LOPA">LOPA</option>
                  <option value="What-If">What-If</option>
                </select>
              </div>
              
              <div className="form-group">
                <label>Study Status</label>
                <select name="studyStatus" value={formData.studyStatus} onChange={handleInputChange}>
                  <option value="Planned">Planned</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
            
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setIsModalOpen(false)}>CANCEL</button>
              <button className="btn-create" onClick={handleCreateStudy}>CREATE</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Study Confirmation Modal */}
      {studyToDelete && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h2 style={{ color: '#dc2626' }}>Delete Study Permanently</h2>
              <button className="modal-close" onClick={() => setStudyToDelete(null)}>&times;</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '13.5px', color: '#334155', lineHeight: 1.5, marginBottom: '12px' }}>
                This will permanently delete <strong>{studyToDelete.studyName}</strong> along with all Nodes, Deviations, Causes, PHA/LOPA Scenarios, BowTies, Team Members, Documents, and Risk Criteria.
              </p>
              <p style={{ fontSize: '12.5px', color: '#64748b', marginBottom: '8px' }}>
                Type <strong>{studyToDelete.studyName}</strong> below to confirm (tip: download an Excel Backup first):
              </p>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={studyToDelete.studyName}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
              />
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setStudyToDelete(null)} disabled={isDeleting}>CANCEL</button>
              <button
                type="button"
                onClick={handleConfirmDeleteStudy}
                disabled={isDeleting || deleteConfirmText.trim() !== String(studyToDelete.studyName || '').trim()}
                style={{
                  padding: '10px 20px',
                  backgroundColor: deleteConfirmText.trim() === String(studyToDelete.studyName || '').trim() ? '#dc2626' : '#fca5a5',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: 700,
                  cursor: isDeleting ? 'wait' : 'pointer'
                }}
              >
                {isDeleting ? 'DELETING...' : 'DELETE STUDY'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PHAStartMenu;
