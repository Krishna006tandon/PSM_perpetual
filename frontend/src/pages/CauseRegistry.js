import React, { useState, useEffect, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AddCauseModal from '../components/AddCauseModal';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import './CauseRegistry.css';

const AutoResizeTextarea = ({ value, onChange, onBlur, disabled }) => {
  const textareaRef = useRef(null);
  
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [value]);

  return (
    <textarea
      ref={textareaRef}
      disabled={disabled}
      value={value || ''}
      onChange={(e) => {
        if (onChange) onChange(e);
        e.target.style.height = 'auto';
        e.target.style.height = e.target.scrollHeight + 'px';
      }}
      onBlur={onBlur}
      rows={1}
      data-gramm="false" 
      spellCheck={true}
      data-spellcheck="true"
      style={{
        width: '100%',
        minHeight: '28px',
        resize: 'none',
        overflow: 'hidden',
        border: 'none',
        background: 'transparent',
        padding: '6px',
        fontFamily: 'inherit',
        fontSize: 'inherit'
      }}
    />
  );
};

const CauseRegistry = ({ study, onBack, onNavigate, theme, toggleTheme , canEdit}) => {
  const [causes, setCauses] = useState([]);
  const [columns, setColumns] = useState([]);
  const [isManageColumnsOpen, setIsManageColumnsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedRowId, setSelectedRowId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const fetchCauses = async () => {
    try {
      const token = localStorage.getItem('token');
      
      const colRes = await fetch(`https://api.perpetualsolutions.co.in/api/columns/${study._id}/causes`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      const response = await fetch(`https://api.perpetualsolutions.co.in/api/causes/${study._id}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        setCauses(data);
      }
    } catch (error) {
      console.error('Failed to fetch causes:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCauses();
  }, [study._id]);

  const causesRef = useRef([]);
  useEffect(() => {
    causesRef.current = causes;
  }, [causes]);

  const {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    trackAutoSave,
    handleManualSave
  } = useManualSave({ enabled: !!canEdit });

  const saveCauseById = (causeId) => {
    const item = causesRef.current.find(x => x._id === causeId);
    if (!item) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`https://api.perpetualsolutions.co.in/api/causes/${causeId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        description: item.description || '',
        categoryType: item.categoryType || '',
        sourceReference: item.sourceReference || '',
        comments: item.comments || '',
        customData: item.customData || {}
      })
    });
  };

  const handleCellChange = (id, field, value, isCustom = false) => {
    setCauses(prev => {
      const next = prev.map(cause => {
        if (cause._id === id) {
          if (isCustom) {
            const newData = { ...(cause.customData || {}) };
            newData[field] = value;
            return { ...cause, customData: newData };
          }
          return { ...cause, [field]: value };
        }
        return cause;
      });
      causesRef.current = next;
      return next;
    });
    markDirty(`cause:${id}`, () => saveCauseById(id));
  };

  const handleBlur = async (id, field, value, isCustom = false) => {
    try {
      const token = localStorage.getItem('token');
      const item = causesRef.current.find(x => x._id === id);
      if (!item) return;

      let payload = {};
      if (isCustom) {
        payload.customData = { ...(item.customData || {}) };
        payload.customData[field] = value;
      } else {
        payload[field] = value;
      }

      await trackAutoSave(`cause:${id}`, () =>
        fetch(`https://api.perpetualsolutions.co.in/api/causes/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        })
      );
    } catch (error) {
      console.error('Failed to save:', error);
    }
  };

  const handleColumnsSaved = (newCols) => {
    setColumns(newCols);
    setIsManageColumnsOpen(false);
  };

  const renderCustomCell = (cause, col) => {
    const value = (cause.customData && cause.customData[col.id]) || '';
    if (col.type === 'dropdown' && col.options) {
      return (
        <select disabled={!canEdit}  value={value} onChange={(e) => {
          handleCellChange(cause._id, col.id, e.target.value, true);
          handleBlur(cause._id, col.id, e.target.value, true);
        }} style={{ width: '100%', border: 'none', background: 'transparent' }}>
          <option value=""></option>
          {col.options.map((opt, i) => <option key={i} value={opt}>{opt}</option>)}
        </select>
      );
    }
    return (
      <AutoResizeTextarea disabled={!canEdit}  
        value={value} 
        onChange={(e) => handleCellChange(cause._id, col.id, e.target.value, true)}
        onBlur={(e) => handleBlur(cause._id, col.id, e.target.value, true)}
      />
    );
  };

  const handleAddCauseSuccess = (newCause) => {
    setCauses(prev => [...prev, newCause]);
    setIsModalOpen(false);
  };

  const handleDelete = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`https://api.perpetualsolutions.co.in/api/causes/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        setCauses(prev => prev.filter(c => c._id !== id));
        if (selectedRowId === id) setSelectedRowId(null);
      }
    } catch (error) {
      console.error('Failed to delete cause:', error);
    }
  };

  const handleCopy = async () => {
    if (!selectedRowId) return;
    const causeToCopy = causes.find(c => c._id === selectedRowId);
    if (!causeToCopy) return;

    try {
      const token = localStorage.getItem('token');
      const { _id, createdAt, updatedAt, order, ...copyData } = causeToCopy;
      
      
      const colRes = await fetch(`https://api.perpetualsolutions.co.in/api/columns/${study._id}/causes`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      const response = await fetch(`https://api.perpetualsolutions.co.in/api/causes/${study._id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(copyData)
      });
      
      if (response.ok) {
        const newCause = await response.json();
        setCauses(prev => [...prev, newCause]);
      }
    } catch (error) {
      console.error('Failed to copy cause:', error);
    }
  };

  const handleCut = async () => {
    if (!selectedRowId) return;
    await handleCopy();
    await handleDelete(selectedRowId);
  };

  const handleMove = async (direction) => {
    if (!selectedRowId) return;
    const index = causes.findIndex(c => c._id === selectedRowId);
    if (index < 0) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === causes.length - 1) return;

    const newCauses = [...causes];
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    
    const temp = newCauses[index];
    newCauses[index] = newCauses[swapIndex];
    newCauses[swapIndex] = temp;
    
    const updatedCauses = newCauses.map((cause, i) => ({ ...cause, order: i }));
    setCauses(updatedCauses);

    try {
      const token = localStorage.getItem('token');
      await fetch(`https://api.perpetualsolutions.co.in/api/causes/reorder`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ 
          causes: updatedCauses.map(c => ({ id: c._id, order: c.order }))
        })
      });
    } catch (error) {
      console.error('Failed to reorder causes:', error);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExport = () => {
    const headers = ['CAUSE DESCRIPTION', 'CATEGORY / TYPE', 'SOURCE / REFERENCE', 'COMMENTS'];
    const csvRows = [headers.join(',')];
    
    causes.forEach(cause => {
      const row = [
        `"${cause.description || ''}"`,
        `"${cause.categoryType || ''}"`,
        `"${cause.sourceReference || ''}"`,
        `"${cause.comments || ''}"`
      ];
      csvRows.push(row.join(','));
    });
    
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', 'causes_registry_export.csv');
    a.click();
  };

  if (!study) return null;

  return (
    <StudyLayout activeTab="causes-registry" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="causes-container">
      {isManageColumnsOpen && (
        <ManageColumnsModal 
          studyId={study._id} 
          registryType="causes" 
          onClose={() => setIsManageColumnsOpen(false)} 
          onSave={handleColumnsSaved} 
        />
      )}
        <div className="causes-header">
          <div className="causes-header-left" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <h2>CAUSES REGISTRY</h2>
            <span className="editable-indicator-badge">✏️ Highlighted fields are editable</span>
          </div>
          {canEdit && (
            <button className="btn-manage-columns" onClick={() => setIsManageColumnsOpen(true)}>
              <span className="icon">◫</span> MANAGE COLUMNS
            </button>
          )}
        </div>

        <div className="nodes-toolbar">
          {canEdit && (
            <ManualSaveButton
              saveState={saveState}
              dirtyCount={dirtyCount}
              lastSavedAt={lastSavedAt}
              saveError={saveError}
              onSave={handleManualSave}
              compact
            />
          )}
          {canEdit && (

            <button className="toolbar-btn" onClick={() => setIsModalOpen(true)} title="Add Row">
            <span className="icon-plus">⊕</span>
          </button>

          )}
          <div className="toolbar-divider"></div>
          {canEdit && <button className="toolbar-btn" onClick={handleCopy} title="Copy Selected Row">
            <span className="icon">📄</span>
          </button>}
          {canEdit && <button className="toolbar-btn" onClick={handleCut} title="Cut Selected Row">
            <span className="icon">✂️</span>
          </button>}
          {canEdit && <button className="toolbar-btn icon-delete" onClick={() => selectedRowId && handleDelete(selectedRowId)} title="Delete Selected Row">
            <span className="icon">🗑️</span>
          </button>}
          <div className="toolbar-divider"></div>
          {canEdit && <button className="toolbar-btn" onClick={() => handleMove('up')} title="Move Up">
            <span className="icon">↑</span>
          </button>}
          {canEdit && <button className="toolbar-btn" onClick={() => handleMove('down')} title="Move Down">
            <span className="icon">↓</span>
          </button>}
          <div className="toolbar-divider"></div>
          <button className="toolbar-btn" onClick={handlePrint} title="Print">
            <span className="icon">🖨️</span>
          </button>
          <button className="toolbar-btn" onClick={handleExport} title="Export to CSV">
            <span className="icon">📥</span>
          </button>
        </div>

        <div className="causes-table-wrapper">
          <table className="causes-table">
            <thead>
              <tr>
                <th className="col-cause-num">#</th>
                <th className="col-cause-desc">CAUSE DESCRIPTION</th>
                <th className="col-cause-cat">CATEGORY / TYPE</th>
                <th className="col-cause-source">SOURCE / REFERENCE</th>
                <th className="col-cause-comments">COMMENTS</th>
                {columns.map(col => <th key={col.id} className="col-custom">{col.label}</th>)}
                {canEdit && <th className="col-actions">ACTIONS</th>}
              </tr>
            </thead>
            <tbody>
              {!loading && causes.map((cause, index) => (
                <tr 
                  key={cause._id} 
                  className={selectedRowId === cause._id ? 'selected-row' : ''}
                  onClick={() => setSelectedRowId(cause._id)}
                >
                  <td className="col-cause-num">{index + 1}</td>
                  <td className="col-cause-desc">
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={cause.description} 
                      onChange={(e) => handleCellChange(cause._id, 'description', e.target.value)}
                      onBlur={(e) => handleBlur(cause._id, 'description', e.target.value)}
                    />
                  </td>
                  <td className="col-cause-cat">
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={cause.categoryType} 
                      onChange={(e) => handleCellChange(cause._id, 'categoryType', e.target.value)}
                      onBlur={(e) => handleBlur(cause._id, 'categoryType', e.target.value)}
                    />
                  </td>
                  <td className="col-cause-source">
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={cause.sourceReference} 
                      onChange={(e) => handleCellChange(cause._id, 'sourceReference', e.target.value)}
                      onBlur={(e) => handleBlur(cause._id, 'sourceReference', e.target.value)}
                    />
                  </td>
                  <td className="col-cause-comments">
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={cause.comments} 
                      onChange={(e) => handleCellChange(cause._id, 'comments', e.target.value)}
                      onBlur={(e) => handleBlur(cause._id, 'comments', e.target.value)}
                    />
                  </td>
                  {columns.map(col => (
                    <td key={col.id} className="col-custom">
                      {renderCustomCell(cause, col)}
                    </td>
                  ))}
                  {canEdit && (
                    <td className="col-actions" style={{textAlign: 'center', verticalAlign: 'middle'}}>
                      <button 
                        onClick={(e) => { e.stopPropagation(); handleDelete(cause._id); }} 
                        style={{background: 'none', border: 'none', cursor: 'pointer', color: '#dc3545', fontSize: '16px'}}
                        title="Delete Row"
                      >
                        🗑️
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <AddCauseModal 
          studyId={study._id} 
          onClose={() => setIsModalOpen(false)} 
          onSuccess={handleAddCauseSuccess} 
        />
      )}
    </StudyLayout>
  );
};

export default CauseRegistry;
