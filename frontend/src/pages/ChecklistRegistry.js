import React, { useState, useEffect, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import './DynamicRegistry.css';

const API_BASE = (process.env.REACT_APP_API_URL || 'https://api.perpetualsolutions.co.in').replace(/\/$/, '');

const ChecklistRegistry = ({ study, onBack, onNavigate, theme, toggleTheme, canEdit, onUpdate }) => {
  const [items, setItems] = useState([]);
  const [columns, setColumns] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [deviations, setDeviations] = useState([]);
  const [causes, setCauses] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [allStudies, setAllStudies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isManageColumnsOpen, setIsManageColumnsOpen] = useState(false);
  const itemsRef = useRef([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    trackAutoSave,
    handleManualSave
  } = useManualSave({ enabled: !!canEdit });

  useEffect(() => {
    if (study && study._id) {
      fetchData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study?._id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };

      // Fetch Custom Columns, Parking Checklist Items, and lookup data in parallel
      const [colRes, itemsRes, teamRes, nodeRes, devRes, causeRes, docRes, studyRes] = await Promise.all([
        fetch(`${API_BASE}/api/columns/${study._id}/parking-checklist`, { headers }).catch(err => {
          console.error('Error fetching columns:', err);
          return null;
        }),
        fetch(`${API_BASE}/api/studies/${study._id}/parking-checklist`, { headers }).catch(err => {
          console.error('Error fetching parking checklist:', err);
          return null;
        }),
        fetch(`${API_BASE}/api/teams/${study._id}`, { headers }).catch(() => null),
        fetch(`${API_BASE}/api/nodes/${study._id}`, { headers }).catch(() => null),
        fetch(`${API_BASE}/api/deviations/${study._id}`, { headers }).catch(() => null),
        fetch(`${API_BASE}/api/causes/${study._id}`, { headers }).catch(() => null),
        fetch(`${API_BASE}/api/documents/${study._id}`, { headers }).catch(() => null),
        fetch(`${API_BASE}/api/studies/recent`, { headers }).catch(() => null)
      ]);

      // 1. Columns configuration
      let fetchedCols = [];
      if (colRes && colRes.ok) {
        const colData = await colRes.json();
        fetchedCols = colData.columns || [];
      }
      if (fetchedCols.length === 0) {
        fetchedCols = [
          { id: 'at_responsibility', label: 'Responsibility', type: 'fetch', dataSource: 'team' },
          { id: 'at_target_date', label: 'Target Date', type: 'date' },
          { id: 'at_status', label: 'Status', type: 'dropdown', options: ['Open', 'In Progress', 'Closed'] },
          { id: 'at_remarks', label: 'Closure Remarks', type: 'text' }
        ];
        // Auto-save default columns
        fetch(`${API_BASE}/api/columns/${study._id}/parking-checklist`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ columns: fetchedCols })
        }).catch(err => console.error('Failed to auto-save default checklist columns', err));
      }
      setColumns(fetchedCols);

      // 2. Parking Checklist items
      let loadedItems = [];
      if (itemsRes && itemsRes.ok) {
        const data = await itemsRes.json();
        if (Array.isArray(data)) {
          loadedItems = data;
        }
      } else if (study.parkingChecklist && Array.isArray(study.parkingChecklist)) {
        loadedItems = study.parkingChecklist;
      }
      setItems(loadedItems);

      // 3. Lookup data for 'fetch' column dropdowns
      if (teamRes && teamRes.ok) setTeamMembers(await teamRes.json());
      if (nodeRes && nodeRes.ok) setNodes(await nodeRes.json());
      if (devRes && devRes.ok) setDeviations(await devRes.json());
      if (causeRes && causeRes.ok) setCauses(await causeRes.json());
      if (docRes && docRes.ok) setDocuments(await docRes.json());
      if (studyRes && studyRes.ok) setAllStudies(await studyRes.json());

    } catch (error) {
      console.error('Failed to fetch parking checklist data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddItem = async () => {
    if (!canEdit) return;
    const tempId = 'temp_' + Date.now();
    const newItem = {
      _id: tempId,
      quickNotes: '',
      customData: {
        at_status: 'Open',
        at_responsibility: '',
        at_target_date: '',
        at_remarks: ''
      },
      order: items.length
    };

    setItems(prev => [...prev, newItem]);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/studies/${study._id}/parking-checklist`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(newItem)
      });
      if (res.ok) {
        const created = await res.json();
        setItems(prev => prev.map(item => item._id === tempId ? created : item));
        if (onUpdate) {
          onUpdate(prev => prev ? {
            ...prev,
            parkingChecklist: [...(prev.parkingChecklist || []).filter(it => it._id !== tempId), created]
          } : prev);
        }
      }
    } catch (err) {
      console.error('Failed to save new parking checklist item:', err);
    }
  };

  const saveChecklistItemById = (itemId) => {
    const item = itemsRef.current.find(it => it._id === itemId);
    if (!item) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/studies/${study._id}/parking-checklist/${itemId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        quickNotes: item.quickNotes || '',
        customData: { ...(item.customData || item.checklistData || {}) }
      })
    });
  };

  const handleCellChange = (id, field, value) => {
    setItems(prev => {
      const next = prev.map(item => {
        if (item._id === id) {
          if (field === 'quickNotes') {
            return { ...item, quickNotes: value };
          }
          const newCustom = { ...(item.customData || item.checklistData || {}) };
          newCustom[field] = value;
          return { ...item, customData: newCustom, checklistData: newCustom };
        }
        return item;
      });
      itemsRef.current = next;
      return next;
    });
    if (canEdit) {
      markDirty(`chk:${id}`, () => saveChecklistItemById(id));
    }
  };

  const handleBlur = async (id, field, value) => {
    if (!canEdit) return;
    try {
      const token = localStorage.getItem('token');
      const item = itemsRef.current.find(it => it._id === id);
      if (!item) return;

      const payload = {
        quickNotes: field === 'quickNotes' ? value : (item.quickNotes || ''),
        customData: { ...(item.customData || item.checklistData || {}) }
      };
      if (field !== 'quickNotes') {
        payload.customData[field] = value;
      }

      await trackAutoSave(`chk:${id}`, () =>
        fetch(`${API_BASE}/api/studies/${study._id}/parking-checklist/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        })
      );
    } catch (error) {
      console.error('Failed to update parking checklist item:', error);
    }
  };

  const handleDeleteItem = async (id) => {
    if (!canEdit) return;
    if (!window.confirm('Are you sure you want to delete this parking checklist item?')) return;
    
    setItems(prev => prev.filter(it => it._id !== id));
    
    try {
      const token = localStorage.getItem('token');
      await fetch(`${API_BASE}/api/studies/${study._id}/parking-checklist/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (onUpdate) {
        onUpdate(prev => prev ? {
          ...prev,
          parkingChecklist: (prev.parkingChecklist || []).filter(it => it._id !== id)
        } : prev);
      }
    } catch (err) {
      console.error('Failed to delete parking checklist item:', err);
    }
  };

  const handleColumnsSaved = (newCols) => {
    setColumns(newCols);
    setIsManageColumnsOpen(false);
  };

  const renderCustomCell = (item, col) => {
    const value = (item.customData && item.customData[col.id]) !== undefined 
      ? item.customData[col.id] 
      : ((item.checklistData && item.checklistData[col.id]) || '');
    
    if (col.type === 'checkbox') {
      const isChecked = value === 'true' || value === true;
      return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', minHeight: '30px' }}>
          <input 
            disabled={!canEdit} 
            data-gramm="false" 
            spellCheck="false" 
            type="checkbox" 
            checked={isChecked}
            onChange={(e) => {
              const checkedVal = e.target.checked.toString();
              handleCellChange(item._id, col.id, checkedVal);
              handleBlur(item._id, col.id, checkedVal);
            }}
          />
        </div>
      );
    }

    if (col.type === 'dropdown') {
      return (
        <select 
          disabled={!canEdit} 
          value={value} 
          onChange={(e) => {
            handleCellChange(item._id, col.id, e.target.value);
            handleBlur(item._id, col.id, e.target.value);
          }}
        >
          <option value=""></option>
          {(col.options || []).map((opt, i) => (
            <option key={i} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }

    if (col.type === 'fetch') {
      let fetchOptions = [];
      if (col.dataSource === 'team') {
        fetchOptions = teamMembers.map(tm => tm.fullName);
      } else if (col.dataSource === 'nodes') {
        fetchOptions = nodes.map(n => n.description);
      } else if (col.dataSource === 'deviations') {
        fetchOptions = deviations.map(d => d.deviationAuto);
      } else if (col.dataSource === 'causes') {
        fetchOptions = causes.map(c => c.description);
      } else if (col.dataSource === 'documents') {
        fetchOptions = documents.map(d => d.description || d.originalFileName || d.documentType);
      } else if (col.dataSource === 'studies') {
        fetchOptions = allStudies.map(s => s.studyName);
      }
      
      // Remove empty options and duplicates
      fetchOptions = [...new Set(fetchOptions.filter(Boolean))];

      return (
        <select 
          disabled={!canEdit} 
          value={value} 
          onChange={(e) => {
            handleCellChange(item._id, col.id, e.target.value);
            handleBlur(item._id, col.id, e.target.value);
          }}
        >
          <option value=""></option>
          {fetchOptions.map((opt, i) => (
            <option key={i} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }

    if (col.type === 'date') {
      return (
        <input 
          disabled={!canEdit} 
          data-gramm="false" 
          spellCheck="false" 
          type="date"
          value={value} 
          onChange={(e) => {
            handleCellChange(item._id, col.id, e.target.value);
            handleBlur(item._id, col.id, e.target.value);
          }}
          style={{ width: '100%', padding: '5px' }}
        />
      );
    }

    // Default to text
    return (
      <AutoResizeTextarea 
        disabled={!canEdit} 
        dataGramm="false" 
        spellCheck={true} 
        value={value} 
        onChange={(e) => handleCellChange(item._id, col.id, e.target.value)}
        onBlur={(e) => handleBlur(item._id, col.id, e.target.value)}
        minHeight={36}
      />
    );
  };

  if (!study) return null;

  return (
    <StudyLayout activeTab="check-lists" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="dynamic-container">
        <div className="dynamic-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <h2>PARKING CHECKLIST</h2>
            <span className="item-count-badge">
              {items.length} {items.length === 1 ? 'Item' : 'Items'}
            </span>
          </div>
          <span className="editable-indicator-badge">✏️ Highlighted fields are editable</span>
        </div>

        <div className="dynamic-toolbar">
          {canEdit && (
            <ManualSaveButton
              saveState={saveState}
              dirtyCount={dirtyCount}
              lastSavedAt={lastSavedAt}
              saveError={saveError}
              onSave={handleManualSave}
            />
          )}
          {canEdit && (
            <button className="btn-add-item" onClick={handleAddItem}>
              <span className="icon" style={{ fontSize: '15px' }}>+</span> ADD ITEM
            </button>
          )}

          {canEdit && (
            <button className="btn-manage-columns" onClick={() => setIsManageColumnsOpen(true)}>
              <span className="icon">◫</span> MANAGE COLUMNS
            </button>
          )}
        </div>

        <div className="dynamic-table-wrapper">
          {loading ? (
            <div className="registry-loading-container">
              <div className="registry-spinner"></div>
              <span>Loading Parking Checklist...</span>
            </div>
          ) : (
            <table className="dynamic-table">
              <thead>
                <tr>
                  <th style={{ width: '50px', textAlign: 'center' }}>#</th>
                  <th className="col-custom" style={{ width: '320px', minWidth: '240px' }}>QUICK NOTES</th>
                  {columns.map(col => (
                    <th key={col.id} className="col-custom">{col.label}</th>
                  ))}
                  {canEdit && (
                    <th style={{ width: '60px', textAlign: 'center' }}>ACTION</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td 
                      colSpan={columns.length + (canEdit ? 3 : 2)} 
                      style={{ textAlign: 'center', padding: '60px 20px', color: '#64748b' }}
                    >
                      <div style={{ fontSize: '36px', marginBottom: '10px' }}>📋</div>
                      <div style={{ fontWeight: 600, fontSize: '16px', color: 'var(--text-primary, #334155)', marginBottom: '6px' }}>
                        No Parking Checklist Items
                      </div>
                      <div style={{ fontSize: '13px', color: 'var(--text-secondary, #64748b)', marginBottom: '18px' }}>
                        Park action items, notes, or issues identified during the PHA study for later review.
                      </div>
                      {canEdit && (
                        <button 
                          className="btn-add-item" 
                          onClick={handleAddItem}
                          style={{ margin: '0 auto' }}
                        >
                          + Add First Item
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  items.map((item, index) => (
                    <tr key={item._id || index}>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{index + 1}</td>
                      <td className="col-custom">
                        <AutoResizeTextarea 
                          disabled={!canEdit} 
                          dataGramm="false" 
                          spellCheck={true}
                          value={item.quickNotes || ''} 
                          onChange={(e) => handleCellChange(item._id, 'quickNotes', e.target.value)}
                          onBlur={(e) => handleBlur(item._id, 'quickNotes', e.target.value)}
                          placeholder="Add quick notes..."
                          minHeight={36}
                        />
                      </td>
                      {columns.map(col => (
                        <td key={col.id} className="col-custom">
                          {renderCustomCell(item, col)}
                        </td>
                      ))}
                      {canEdit && (
                        <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                          <button 
                            className="btn-delete-row" 
                            title="Delete item" 
                            onClick={() => handleDeleteItem(item._id)}
                          >
                            🗑️
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {isManageColumnsOpen && (
        <ManageColumnsModal 
          studyId={study._id}
          registryType="parking-checklist"
          onClose={() => setIsManageColumnsOpen(false)}
          onSave={handleColumnsSaved}
        />
      )}
    </StudyLayout>
  );
};

export default ChecklistRegistry;
