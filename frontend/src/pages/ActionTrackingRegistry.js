import React, { useState, useEffect, useMemo, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import './DynamicRegistry.css';

const ActionTrackingRegistry = ({ study, onBack, onNavigate, theme, toggleTheme , canEdit }) => {
  const [scenarios, setScenarios] = useState([]);
  const [columns, setColumns] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [deviations, setDeviations] = useState([]);
  const [causes, setCauses] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [allStudies, setAllStudies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isManageColumnsOpen, setIsManageColumnsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const scenariosRef = useRef([]);

  useEffect(() => {
    scenariosRef.current = scenarios;
  }, [scenarios]);

  const {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    trackAutoSave,
    handleManualSave
  } = useManualSave({ enabled: canEdit !== false });

  useEffect(() => {
    fetchData();
  }, [study._id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      
      // Fetch Custom Columns
      const colRes = await fetch(`https://api.perpetualsolutions.co.in/api/columns/${study._id}/actions`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      // Fetch Scenarios (filtered for recommendations)
      const scRes = await fetch(`https://api.perpetualsolutions.co.in/api/scenarios/${study._id}?hasRecommendations=true`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (scRes.ok) {
        const scData = await scRes.json();
        setScenarios(scData);
      }

      // Fetch Team Members
      const teamRes = await fetch(`https://api.perpetualsolutions.co.in/api/teams/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (teamRes.ok) {
        const teamData = await teamRes.json();
        setTeamMembers(teamData);
      }

      // Fetch Nodes
      const nodeRes = await fetch(`https://api.perpetualsolutions.co.in/api/nodes/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (nodeRes.ok) {
        const nodeData = await nodeRes.json();
        setNodes(nodeData);
      }

      // Fetch Deviations
      const devRes = await fetch(`https://api.perpetualsolutions.co.in/api/deviations/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (devRes.ok) setDeviations(await devRes.json());

      // Fetch Causes
      const causeRes = await fetch(`https://api.perpetualsolutions.co.in/api/causes/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (causeRes.ok) setCauses(await causeRes.json());

      // Fetch Documents
      const docRes = await fetch(`https://api.perpetualsolutions.co.in/api/documents/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (docRes.ok) setDocuments(await docRes.json());

      // Fetch Studies
      const studyRes = await fetch(`https://api.perpetualsolutions.co.in/api/studies/recent`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (studyRes.ok) setAllStudies(await studyRes.json());

    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const saveActionScenarioById = (scId) => {
    const latest = scenariosRef.current.find(s => s._id === scId);
    if (!latest) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`https://api.perpetualsolutions.co.in/api/scenarios/${scId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        additionalProtection: latest.additionalProtection || '',
        status: latest.status || '',
        remarks: latest.remarks || '',
        actionTrackingData: latest.actionTrackingData || {}
      })
    });
  };

  const handleCellChange = (id, field, value, isCustom = false) => {
    setScenarios(prev => {
      const next = prev.map(sc => {
        if (sc._id === id) {
          if (isCustom) {
            const newData = { ...(sc.actionTrackingData || {}) };
            newData[field] = value;
            return { ...sc, actionTrackingData: newData };
          }
          return { ...sc, [field]: value };
        }
        return sc;
      });
      scenariosRef.current = next;
      return next;
    });
    markDirty(`action:${id}`, () => saveActionScenarioById(id));
  };

  const handleBlur = async (id, field, value, isCustom = false) => {
    try {
      const token = localStorage.getItem('token');
      const sc = scenariosRef.current.find(s => s._id === id);
      if (!sc) return;

      let payload = {};
      if (isCustom && (field === 'assignAction' || field === 'dueDate')) {
        payload.actionTrackingData = { ...(sc.actionTrackingData || {}) };
        payload.actionTrackingData[field] = value;
      } else if (isCustom) {
        payload.actionTrackingData = { ...(sc.actionTrackingData || {}) };
        payload.actionTrackingData[field] = value;
      } else {
        payload[field] = value;
      }

      await trackAutoSave(`action:${id}`, () =>
        fetch(`https://api.perpetualsolutions.co.in/api/scenarios/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        })
      );
    } catch (error) {
      console.error('Failed to save scenario:', error);
    }
  };

  const handleColumnsSaved = (newCols) => {
    setColumns(newCols);
    setIsManageColumnsOpen(false);
  };

  const renderCustomCell = (sc, col) => {
    const value = (sc.actionTrackingData && sc.actionTrackingData[col.id]) || '';
    
    if (col.type === 'checkbox') {
      const isChecked = value === 'true' || value === true;
      return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', minHeight: '30px' }}>
          <input data-gramm="false" spellcheck="false" 
            type="checkbox" 
            checked={isChecked}
            onChange={(e) => {
              const checkedVal = e.target.checked.toString();
              handleCellChange(sc._id, col.id, checkedVal, true);
              handleBlur(sc._id, col.id, checkedVal, true);
            }}
          />
        </div>
      );
    }

    if (col.type === 'dropdown') {
      return (
        <select 
          value={value} 
          onChange={(e) => {
            handleCellChange(sc._id, col.id, e.target.value, true);
            handleBlur(sc._id, col.id, e.target.value, true);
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
      } else if (col.dataSource === 'scenarios_consequences') {
        fetchOptions = scenarios.map(s => s.consequencesImmediate);
      } else if (col.dataSource === 'scenarios_safeguards') {
        fetchOptions = scenarios.map(s => s.presentProtection);
      } else if (col.dataSource === 'scenarios_recommendations') {
        fetchOptions = scenarios.map(s => s.additionalProtection);
      }
      
      // Remove empty options and duplicates
      fetchOptions = [...new Set(fetchOptions.filter(Boolean))];

      return (
        <select 
          value={value} 
          onChange={(e) => {
            handleCellChange(sc._id, col.id, e.target.value, true);
            handleBlur(sc._id, col.id, e.target.value, true);
          }}
        >
          <option value=""></option>
          {fetchOptions.map((opt, i) => (
            <option key={i} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }

    // Default to text
    return (
      <AutoResizeTextarea dataGramm="false" spellCheck={true} 
        value={value} 
        onChange={(e) => handleCellChange(sc._id, col.id, e.target.value, true)}
        onBlur={(e) => handleBlur(sc._id, col.id, e.target.value, true)}
        minHeight={36}
      />
    );
  };

  const filteredScenarios = useMemo(() => {
    if (!searchTerm.trim()) return scenarios;
    const term = searchTerm.toLowerCase();
    return scenarios.filter(sc => {
      const node = (sc.nodeId?.description || '').toLowerCase();
      const rec = (sc.additionalProtection || '').toLowerCase();
      const actionData = Object.values(sc.actionTrackingData || {}).join(' ').toLowerCase();
      return node.includes(term) || rec.includes(term) || actionData.includes(term);
    });
  }, [scenarios, searchTerm]);

  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredScenarios.length / pageSize));

  const paginatedScenarios = useMemo(() => {
    if (pageSize === 'all') return filteredScenarios;
    const start = (currentPage - 1) * pageSize;
    return filteredScenarios.slice(start, start + pageSize);
  }, [filteredScenarios, currentPage, pageSize]);

  if (!study) return null;

  return (
    <StudyLayout activeTab="action-tracking" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="dynamic-container">
        <div className="dynamic-header">
          <h2>ACTION TRACKING REGISTRY</h2>
          <span className="editable-indicator-badge">✏️ Highlighted fields are editable</span>
        </div>

        <div className="dynamic-toolbar" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input 
            type="text" 
            className="registry-search-input" 
            placeholder="🔍 Search actions, recommendations, nodes..." 
            value={searchTerm} 
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} 
          />
          {canEdit !== false && (
            <ManualSaveButton
              saveState={saveState}
              dirtyCount={dirtyCount}
              lastSavedAt={lastSavedAt}
              saveError={saveError}
              onSave={handleManualSave}
            />
          )}
          <button 
            className="btn-manage-columns" 
            onClick={() => onNavigate('recommendations')}
            style={{ backgroundColor: '#0284c7', color: '#ffffff', border: 'none' }}
            title="Go to Recommendations Registry"
          >
            🎯 RECOMMENDATIONS REGISTRY
          </button>
          {canEdit && (
            <button className="btn-manage-columns" onClick={() => setIsManageColumnsOpen(true)}>
              <span className="icon">◫</span> MANAGE COLUMNS
            </button>
          )}
        </div>

        <div className="dynamic-table-wrapper">
          <table className="dynamic-table">
            <thead>
              <tr>
                <th style={{width:'50px'}}>#</th>
                <th className="col-node">NODE</th>
                <th className="col-custom" style={{width: '200px'}}>RECOMMENDATION</th>
                <th style={{width: '120px', textAlign: 'center'}}>ACTIONS</th>
              <th className="col-custom">RESPONSIBLE PERSON</th>
                <th className="col-custom">TRACK DUE DATE</th>
                <th className="col-custom">UPDATE STATUS</th>
                <th className="col-custom">REMARKS</th>
                {columns.map(col => (
                  <th key={col.id} className="col-custom">{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!loading && paginatedScenarios.map((sc, index) => {
                const globalIndex = pageSize === 'all' ? index + 1 : (currentPage - 1) * pageSize + index + 1;
                return (
                <tr key={sc._id}>
                  <td style={{textAlign:'center'}}>R{globalIndex}</td>
                  <td className="col-node">{sc.nodeId?.description || ''}</td>
                  <td className="col-custom">
                    <AutoResizeTextarea dataGramm="false" spellCheck={true} 
                      value={sc.additionalProtection || ''} 
                      onChange={(e) => handleCellChange(sc._id, 'additionalProtection', e.target.value)}
                      onBlur={(e) => handleBlur(sc._id, 'additionalProtection', e.target.value)}
                      minHeight={36}
                    />
                  </td>
                  <td style={{textAlign: 'center', whiteSpace: 'nowrap'}}>
                    <div style={{display: 'inline-flex', flexDirection: 'column', gap: '3px', alignItems: 'center'}}>
                      <button
                        type="button"
                        onClick={() => {
                          if (sc._id) localStorage.setItem('targetScenarioId', sc._id);
                          onNavigate('recommendations');
                        }}
                        title="Redirect to Recommendations Registry"
                        style={{
                          cursor: 'pointer',
                          color: '#0284c7',
                          background: 'none',
                          border: 'none',
                          padding: '2px 4px',
                          fontSize: '12px',
                          fontWeight: '600',
                          textDecoration: 'underline',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        🎯 View Rec
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (sc.nodeId?._id) localStorage.setItem('targetNodeId', sc.nodeId._id);
                          if (sc._id) localStorage.setItem('targetScenarioId', sc._id);
                          onNavigate('pha-worksheets');
                        }}
                        title="Redirect to PHA Worksheet"
                        style={{
                          cursor: 'pointer',
                          color: '#0ea5e9',
                          background: 'none',
                          border: 'none',
                          padding: '2px 4px',
                          fontSize: '12px',
                          fontWeight: '600',
                          textDecoration: 'underline',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        ⚡ Worksheet
                      </button>
                    </div>
                  </td>
                  <td className="col-custom">
                    <select
                      value={(sc.actionTrackingData && sc.actionTrackingData.assignAction) || ''} 
                      onChange={(e) => {
                        handleCellChange(sc._id, 'assignAction', e.target.value, true);
                        handleBlur(sc._id, 'assignAction', e.target.value, true);
                      }}
                    >
                      <option value=""></option>
                      {teamMembers.map((member, i) => (
                        <option key={i} value={member.fullName}>{member.fullName}</option>
                      ))}
                    </select>
                  </td>
                  <td className="col-custom">
                    <input data-gramm="false" spellcheck="false" 
                      type="date"
                      value={(sc.actionTrackingData && sc.actionTrackingData.dueDate) || ''} 
                      onChange={(e) => handleCellChange(sc._id, 'dueDate', e.target.value, true)}
                      onBlur={(e) => handleBlur(sc._id, 'dueDate', e.target.value, true)}
                    />
                  </td>
                  <td className="col-custom">
                    <select
                      value={sc.status || ''} 
                      onChange={(e) => {
                        handleCellChange(sc._id, 'status', e.target.value);
                        handleBlur(sc._id, 'status', e.target.value);
                      }}
                    >
                      <option value=""></option>
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </td>
                  <td className="col-custom">
                    <AutoResizeTextarea dataGramm="false" spellCheck={true} 
                      value={sc.remarks || ''} 
                      onChange={(e) => handleCellChange(sc._id, 'remarks', e.target.value)}
                      onBlur={(e) => handleBlur(sc._id, 'remarks', e.target.value)}
                      minHeight={36}
                    />
                  </td>
                  {columns.map(col => (
                    <td key={col.id} className="col-custom">
                      {renderCustomCell(sc, col)}
                    </td>
                  ))}
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {filteredScenarios.length > 0 && (
          <div className="registry-pagination-bar">
            <div className="registry-pagination-info">
              <span>
                Showing {pageSize === 'all' ? 1 : Math.min((currentPage - 1) * pageSize + 1, filteredScenarios.length)} to {pageSize === 'all' ? filteredScenarios.length : Math.min(currentPage * pageSize, filteredScenarios.length)} of {filteredScenarios.length} actions
                {searchTerm && ` (filtered from ${scenarios.length})`}
              </span>
              <div className="registry-pagination-pagesize">
                <label>Rows per page:</label>
                <select 
                  value={pageSize} 
                  onChange={(e) => { 
                    const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                    setPageSize(val); 
                    setCurrentPage(1); 
                  }}
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={250}>250</option>
                  <option value="all">All</option>
                </select>
              </div>
            </div>

            {pageSize !== 'all' && totalPages > 1 && (
              <div className="registry-pagination-nav">
                <button 
                  className="registry-pagination-btn" 
                  onClick={() => setCurrentPage(1)} 
                  disabled={currentPage === 1}
                  title="First Page"
                >
                  « First
                </button>
                <button 
                  className="registry-pagination-btn" 
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))} 
                  disabled={currentPage === 1}
                  title="Previous Page"
                >
                  ‹ Prev
                </button>
                
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2)
                  .map((p, i, arr) => (
                    <React.Fragment key={p}>
                      {i > 0 && arr[i - 1] !== p - 1 && <span style={{ padding: '0 4px', color: '#94a3b8' }}>...</span>}
                      <button 
                        className={`registry-pagination-btn ${p === currentPage ? 'active' : ''}`}
                        onClick={() => setCurrentPage(p)}
                      >
                        {p}
                      </button>
                    </React.Fragment>
                  ))
                }

                <button 
                  className="registry-pagination-btn" 
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))} 
                  disabled={currentPage === totalPages}
                  title="Next Page"
                >
                  Next ›
                </button>
                <button 
                  className="registry-pagination-btn" 
                  onClick={() => setCurrentPage(totalPages)} 
                  disabled={currentPage === totalPages}
                  title="Last Page"
                >
                  Last »
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {isManageColumnsOpen && (
        <ManageColumnsModal 
          studyId={study._id}
          registryType="actions"
          onClose={() => setIsManageColumnsOpen(false)}
          onSave={handleColumnsSaved}
        />
      )}
    </StudyLayout>
  );
};

export default ActionTrackingRegistry;
