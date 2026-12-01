import React, { useState, useEffect, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import AddNodeModal from '../components/AddNodeModal';
import ManageColumnsModal from '../components/ManageColumnsModal';
import { getApiUrl } from '../utils/apiConfig';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import './NodeRegistry.css';

const API_BASE = getApiUrl();

const AutoResizeTextarea = ({ value, onChange, onBlur, disabled }) => {
  const textareaRef = React.useRef(null);
  
  React.useEffect(() => {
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
      style={{
        width: '100%',
        minHeight: '36px',
        resize: 'none',
        overflow: 'hidden',
        border: 'none',
        background: 'transparent',
        padding: '8px',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        lineHeight: '1.4',
        boxSizing: 'border-box'
      }}
    />
  );
};

const NodeRegistry = ({ study, onBack, onNavigate, theme, toggleTheme , canEdit}) => {
  const [nodes, setNodes] = useState([]);
  const [columns, setColumns] = useState([]);
  const [isManageColumnsOpen, setIsManageColumnsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedRowId, setSelectedRowId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [insertTargetNodeId, setInsertTargetNodeId] = useState(null);
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  const fetchNodes = async () => {
    try {
      const token = localStorage.getItem('token');
      
      const colRes = await fetch(`${API_BASE}/api/columns/${study._id}/nodes`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      const response = await fetch(`${API_BASE}/api/nodes/${study._id}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        setNodes(data);
      }
    } catch (error) {
      console.error('Failed to fetch nodes:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNodes();
  }, [study._id]);

  const nodesRef = useRef([]);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    trackAutoSave,
    handleManualSave
  } = useManualSave({ enabled: !!canEdit });

  const saveNodeById = (nodeId) => {
    const node = nodesRef.current.find(n => n._id === nodeId);
    if (!node) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/nodes/${nodeId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        nodeNumber: node.nodeNumber || '',
        description: node.description || '',
        intention: node.intention || '',
        boundary: node.boundary || '',
        customData: node.customData || {}
      })
    });
  };

  const handleCellChange = (id, field, value, isCustom = false) => {
    setNodes(prevNodes => {
      const next = prevNodes.map(node => {
        if (node._id === id) {
          if (isCustom) {
            const newData = { ...(node.customData || {}) };
            newData[field] = value;
            return { ...node, customData: newData };
          }
          return { ...node, [field]: value };
        }
        return node;
      });
      nodesRef.current = next;
      return next;
    });
    markDirty(`node:${id}`, () => saveNodeById(id));
  };

  const handleBlur = async (id, field, value, isCustom = false) => {
    try {
      const token = localStorage.getItem('token');
      const node = nodesRef.current.find(n => n._id === id);
      if (!node) return;
      
      let payload = {};
      if (isCustom) {
        payload.customData = { ...(node.customData || {}) };
        payload.customData[field] = value;
      } else {
        payload[field] = value;
      }

      await trackAutoSave(`node:${id}`, () =>
        fetch(`${API_BASE}/api/nodes/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        })
      );
    } catch (error) {
      console.error('Failed to save node:', error);
    }
  };

  const handleColumnsSaved = (newCols) => {
    setColumns(newCols);
    setIsManageColumnsOpen(false);
  };

  const renderCustomCell = (node, col) => {
    const value = (node.customData && node.customData[col.id]) || '';
    if (col.type === 'dropdown' && col.options) {
      return (
        <select disabled={!canEdit}  value={value} onChange={(e) => {
          handleCellChange(node._id, col.id, e.target.value, true);
          handleBlur(node._id, col.id, e.target.value, true);
        }} style={{ width: '100%', border: 'none', background: 'transparent' }}>
          <option value=""></option>
          {col.options.map((opt, i) => <option key={i} value={opt}>{opt}</option>)}
        </select>
      );
    }
    return (
      <AutoResizeTextarea disabled={!canEdit}  
        value={value} 
        onChange={(e) => handleCellChange(node._id, col.id, e.target.value, true)}
        onBlur={(e) => handleBlur(node._id, col.id, e.target.value, true)}
      />
    );
  };

  const handleAddNodeSuccess = (newNode) => {
    fetchNodes();
    setIsModalOpen(false);
    setInsertTargetNodeId(null);
  };

  const handleDelete = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE}/api/nodes/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        setNodes(prevNodes => prevNodes.filter(node => node._id !== id));
        if (selectedRowId === id) setSelectedRowId(null);
        fetchNodes();
      }
    } catch (error) {
      console.error('Failed to delete node:', error);
    }
  };

  const handleCopy = async () => {
    if (!selectedRowId) return;
    const nodeToCopy = nodes.find(n => n._id === selectedRowId);
    if (!nodeToCopy) return;

    try {
      const token = localStorage.getItem('token');
      const { _id, createdAt, updatedAt, order, nodeNumber, ...copyData } = nodeToCopy;

      const response = await fetch(`${API_BASE}/api/nodes/${study._id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...copyData,
          insertAfterNodeId: selectedRowId
        })
      });
      
      if (response.ok) {
        fetchNodes();
      }
    } catch (error) {
      console.error('Failed to copy node:', error);
    }
  };

  const handleCut = async () => {
    if (!selectedRowId) return;
    await handleCopy();
    await handleDelete(selectedRowId);
  };

  const handleMove = async (direction) => {
    if (!selectedRowId) return;
    const index = nodes.findIndex(n => n._id === selectedRowId);
    if (index < 0) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === nodes.length - 1) return;

    const newNodes = [...nodes];
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    
    const temp = newNodes[index];
    newNodes[index] = newNodes[swapIndex];
    newNodes[swapIndex] = temp;
    
    const updatedNodes = newNodes.map((node, i) => ({ 
      ...node, 
      order: i,
      nodeNumber: String(i + 1)
    }));
    setNodes(updatedNodes);

    try {
      const token = localStorage.getItem('token');
      await fetch(`${API_BASE}/api/nodes/${study._id}/reorder`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ 
          nodes: updatedNodes.map(n => ({ id: n._id, order: n.order, nodeNumber: n.nodeNumber }))
        })
      });
    } catch (error) {
      console.error('Failed to reorder nodes:', error);
      fetchNodes();
    }
  };

  // Drag and Drop handlers
  const handleDragStart = (e, index) => {
    if (!canEdit) return;
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (e, index) => {
    if (!canEdit) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragLeave = (e, index) => {
    if (dragOverIndex === index) {
      setDragOverIndex(null);
    }
  };

  const handleDrop = async (e, targetIndex) => {
    if (!canEdit) return;
    e.preventDefault();
    const sourceIndex = draggedIndex !== null ? draggedIndex : parseInt(e.dataTransfer.getData('text/plain'), 10);
    setDraggedIndex(null);
    setDragOverIndex(null);

    if (sourceIndex === null || isNaN(sourceIndex) || sourceIndex === targetIndex) return;

    const newNodes = [...nodes];
    const [movedNode] = newNodes.splice(sourceIndex, 1);
    newNodes.splice(targetIndex, 0, movedNode);

    const updatedNodes = newNodes.map((node, i) => ({
      ...node,
      order: i,
      nodeNumber: String(i + 1)
    }));
    setNodes(updatedNodes);

    try {
      const token = localStorage.getItem('token');
      await fetch(`${API_BASE}/api/nodes/${study._id}/reorder`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ 
          nodes: updatedNodes.map(n => ({ id: n._id, order: n.order, nodeNumber: n.nodeNumber }))
        })
      });
    } catch (error) {
      console.error('Failed to reorder nodes:', error);
      fetchNodes();
    }
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleOpenInsertModal = (targetNodeId = null) => {
    setInsertTargetNodeId(targetNodeId);
    setIsModalOpen(true);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExport = () => {
    const headers = ['#', 'DESCRIPTION', 'INTENTION', 'BOUNDARY', 'EQ. COUNT'];
    const csvRows = [headers.join(',')];
    
    nodes.forEach((node, idx) => {
      const row = [
        `"${node.nodeNumber || idx + 1}"`,
        `"${node.description || ''}"`,
        `"${node.intention || ''}"`,
        `"${node.boundary || ''}"`,
        `"${node.eqCount || ''}"`
      ];
      csvRows.push(row.join(','));
    });
    
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', 'nodes_registry_export.csv');
    a.click();
  };

  if (!study) return null;

  return (
    <StudyLayout activeTab="nodes-registry" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="nodes-container">
        <div className="nodes-header">
          <div className="nodes-header-left" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <h2>NODES REGISTRY</h2>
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
            <button 
              className="toolbar-btn" 
              onClick={() => handleOpenInsertModal(null)} 
              title="Add Node at End"
            >
              <span className="icon-plus">⊕</span>
            </button>
          )}
          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={() => handleOpenInsertModal(selectedRowId)} 
              title={selectedRowId ? "Insert Node Below Selected Row" : "Insert Node"}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: '600', color: '#16a34a' }}
            >
              <span style={{ fontSize: '15px' }}>⊞</span>
              <span style={{ fontSize: '11px' }}>Insert Node</span>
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

        <div className="nodes-table-wrapper">
          <table className="nodes-table">
            <thead>
              <tr>
                <th className="col-num" style={{ minWidth: '55px' }}>#</th>
                <th className="col-description">DESCRIPTION</th>
                <th className="col-intention">INTENTION</th>
                <th className="col-boundary">BOUNDARY</th>
                <th className="col-eq-count">EQ. COUNT</th>
                {columns.map(col => <th key={col.id} className="col-custom">{col.label}</th>)}
                {canEdit && <th className="col-actions" style={{ minWidth: '80px' }}>ACTIONS</th>}
              </tr>
            </thead>
            <tbody>
              {!loading && nodes.map((node, index) => (
                <tr 
                  key={node._id} 
                  className={`node-row ${selectedRowId === node._id ? 'selected-row' : ''} ${draggedIndex === index ? 'dragging-row' : ''} ${dragOverIndex === index ? 'drag-over-row' : ''}`}
                  onClick={() => setSelectedRowId(node._id)}
                  draggable={canEdit}
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragLeave={(e) => handleDragLeave(e, index)}
                  onDrop={(e) => handleDrop(e, index)}
                  onDragEnd={handleDragEnd}
                >
                  <td 
                    className="col-num"
                    title={canEdit ? "Drag and drop to reorder / replace position" : ""}
                    style={{ cursor: canEdit ? 'grab' : 'default', userSelect: 'none' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
                      {canEdit && <span className="drag-handle" style={{ color: '#94a3b8', fontSize: '13px' }}>⠿</span>}
                      <span>{node.nodeNumber || index + 1}</span>
                    </div>
                  </td>
                  <td>
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={node.description} 
                      onChange={(e) => handleCellChange(node._id, 'description', e.target.value)}
                      onBlur={(e) => handleBlur(node._id, 'description', e.target.value)}
                    />
                  </td>
                  <td>
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={node.intention} 
                      onChange={(e) => handleCellChange(node._id, 'intention', e.target.value)}
                      onBlur={(e) => handleBlur(node._id, 'intention', e.target.value)}
                    />
                  </td>
                  <td>
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={node.boundary} 
                      onChange={(e) => handleCellChange(node._id, 'boundary', e.target.value)}
                      onBlur={(e) => handleBlur(node._id, 'boundary', e.target.value)}
                    />
                  </td>
                  <td className="col-eq-count">
                    <AutoResizeTextarea disabled={!canEdit}  
                      value={node.eqCount} 
                      onChange={(e) => handleCellChange(node._id, 'eqCount', e.target.value)}
                      onBlur={(e) => handleBlur(node._id, 'eqCount', e.target.value)}
                    />
                  </td>
                  {columns.map(col => (
                    <td key={col.id} className="col-custom">
                      {renderCustomCell(node, col)}
                    </td>
                  ))}
                  {canEdit && (
                    <td className="col-actions" style={{textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap'}}>
                      <button 
                        onClick={(e) => { 
                          e.stopPropagation(); 
                          handleOpenInsertModal(node._id); 
                        }} 
                        style={{background: 'none', border: 'none', cursor: 'pointer', color: '#16a34a', fontSize: '15px', marginRight: '8px'}}
                        title="Insert Node Below"
                      >
                        ➕
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); handleDelete(node._id); }} 
                        style={{background: 'none', border: 'none', cursor: 'pointer', color: '#dc3545', fontSize: '15px'}}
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

      {isManageColumnsOpen && (
        <ManageColumnsModal 
          studyId={study._id} 
          registryType="nodes" 
          onClose={() => setIsManageColumnsOpen(false)} 
          onSave={handleColumnsSaved} 
        />
      )}
      {isModalOpen && (
        <AddNodeModal 
          studyId={study._id} 
          nodes={nodes}
          defaultInsertAfterNodeId={insertTargetNodeId}
          onClose={() => {
            setIsModalOpen(false);
            setInsertTargetNodeId(null);
          }} 
          onSuccess={handleAddNodeSuccess} 
        />
      )}

    </StudyLayout>
  );
};

export default NodeRegistry;
