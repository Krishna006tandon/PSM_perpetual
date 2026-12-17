import React, { useState, useEffect, useMemo, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import { sortStudyScenarios, buildStudySafeguardRegistry } from '../utils/recommendationUtils';
import { getApiUrl } from '../utils/apiConfig';
import './DynamicRegistry.css';

const API_BASE = getApiUrl();

const SafeguardRegistry = ({ study, onBack, onNavigate, theme, toggleTheme , canEdit}) => {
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
  } = useManualSave({ enabled: !!canEdit });

  useEffect(() => {
    fetchData();
  }, [study._id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      
      // Fetch Custom Columns
      const colRes = await fetch(`${API_BASE}/api/columns/${study._id}/safeguards`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      // Fetch Scenarios (filtered for safeguards)
      const scRes = await fetch(`${API_BASE}/api/scenarios/${study._id}?hasSafeguards=true`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (scRes.ok) {
        const scData = await scRes.json();
        setScenarios(scData);
      }

      // Fetch Team Members
      const teamRes = await fetch(`${API_BASE}/api/teams/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (teamRes.ok) {
        const teamData = await teamRes.json();
        setTeamMembers(teamData);
      }

      // Fetch Nodes
      const nodeRes = await fetch(`${API_BASE}/api/nodes/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (nodeRes.ok) {
        const nodeData = await nodeRes.json();
        setNodes(nodeData);
      }

      // Fetch Deviations
      const devRes = await fetch(`${API_BASE}/api/deviations/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (devRes.ok) setDeviations(await devRes.json());

      // Fetch Causes
      const causeRes = await fetch(`${API_BASE}/api/causes/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (causeRes.ok) setCauses(await causeRes.json());

      // Fetch Documents
      const docRes = await fetch(`${API_BASE}/api/documents/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (docRes.ok) setDocuments(await docRes.json());

      // Fetch Studies
      const studyRes = await fetch(`${API_BASE}/api/studies/recent`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (studyRes.ok) setAllStudies(await studyRes.json());

    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const sanitizeStringMap = (obj) => {
    if (!obj || typeof obj !== 'object') return {};
    const out = {};
    Object.entries(obj).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        out[k] = typeof v === 'string' ? v : String(v);
      }
    });
    return out;
  };

  const saveSafeguardById = (scId) => {
    const latest = scenariosRef.current.find(s => s._id === scId);
    if (!latest) return Promise.resolve();
    const token = localStorage.getItem('token');
    const sanitizeType = (val) => (val === 'P' || val === 'M' ? val : '');
    return fetch(`${API_BASE}/api/scenarios/${scId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        presentProtection: latest.presentProtection || '',
        safeguardType: sanitizeType(latest.safeguardType),
        safeguardData: sanitizeStringMap(latest.safeguardData)
      })
    });
  };

  const handleCellChange = (id, field, value, isCustom = false) => {
    const currentList = scenariosRef.current || [];
    const targetSc = currentList.find(s => s._id === id);
    const targetSafeGroupId = (!isCustom && ['presentProtection', 'safeguardType'].includes(field) && targetSc?.safeguardGroupId)
      ? targetSc.safeguardGroupId
      : null;

    const applyUpdate = (prev) => prev.map(sc => {
      if (sc._id === id || (targetSafeGroupId && sc.safeguardGroupId === targetSafeGroupId)) {
        if (isCustom) {
          const newData = { ...(sc.safeguardData || {}) };
          newData[field] = value;
          return { ...sc, safeguardData: newData };
        }
        return { ...sc, [field]: value };
      }
      return sc;
    });

    const nextList = applyUpdate(currentList);
    scenariosRef.current = nextList;
    setScenarios(applyUpdate);

    const affectedIds = nextList
      .filter(sc => sc._id === id || (targetSafeGroupId && sc.safeguardGroupId === targetSafeGroupId))
      .map(sc => sc._id);
    const ids = affectedIds.length > 0 ? affectedIds : [id];
    ids.forEach((scId) => markDirty(`safe:${scId}`, () => saveSafeguardById(scId)));
  };

  const handleBlur = async (id, field, value, isCustom = false) => {
    try {
      const token = localStorage.getItem('token');
      const sc = scenariosRef.current.find(s => s._id === id);
      if (!sc) return;

      let payload = {};
      if (isCustom) {
        payload.safeguardData = { ...(sc.safeguardData || {}) };
        payload.safeguardData[field] = value;
      } else {
        payload[field] = value;
      }

      const targetSafeGroupId = (!isCustom && ['presentProtection', 'safeguardType'].includes(field) && sc.safeguardGroupId)
        ? sc.safeguardGroupId
        : null;
      const targets = targetSafeGroupId
        ? scenariosRef.current.filter(s => s.safeguardGroupId === targetSafeGroupId)
        : [sc];
      await Promise.all(targets.map(item =>
        trackAutoSave(`safe:${item._id}`, () =>
          fetch(`${API_BASE}/api/scenarios/${item._id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(payload)
          })
        )
      ));
    } catch (error) {
      console.error('Failed to save scenario:', error);
    }
  };

  const handleColumnsSaved = (newCols) => {
    setColumns(newCols);
    setIsManageColumnsOpen(false);
  };

  const renderCustomCell = (sc, col) => {
    const value = (sc.safeguardData && sc.safeguardData[col.id]) || '';
    
    if (col.type === 'checkbox') {
      const isChecked = value === 'true' || value === true;
      return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', minHeight: '30px' }}>
          <input disabled={!canEdit}  data-gramm="false" spellcheck="false" 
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
        <select disabled={!canEdit}  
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
        <select disabled={!canEdit}  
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
      <AutoResizeTextarea disabled={!canEdit} dataGramm="false" spellCheck={true} 
        value={value} 
        onChange={(e) => handleCellChange(sc._id, col.id, e.target.value, true)}
        onBlur={(e) => handleBlur(sc._id, col.id, e.target.value, true)}
        minHeight={36}
      />
    );
  };

  const sortedScenarios = useMemo(() => {
    return sortStudyScenarios(scenarios, nodes);
  }, [scenarios, nodes]);

  const { safeguardNumberMap } = useMemo(() => {
    return buildStudySafeguardRegistry(sortedScenarios);
  }, [sortedScenarios]);

  const filteredScenarios = useMemo(() => {
    if (!searchTerm.trim()) return sortedScenarios;
    const term = searchTerm.toLowerCase();
    return sortedScenarios.filter(sc => {
      const sgNo = (safeguardNumberMap[sc._id] || '').toLowerCase();
      const node = (sc.nodeId?.description || '').toLowerCase();
      const dev = (sc.deviationId?.deviationAuto || '').toLowerCase();
      const cause = (sc.causeId?.description || '').toLowerCase();
      const cons = (sc.consequencesImmediate || '').toLowerCase();
      const safe = (sc.presentProtection || '').toLowerCase();
      const rem = (sc.safeguardData?.remarks || '').toLowerCase();
      return sgNo.includes(term) || node.includes(term) || dev.includes(term) || cause.includes(term) || cons.includes(term) || safe.includes(term) || rem.includes(term);
    });
  }, [sortedScenarios, safeguardNumberMap, searchTerm]);

  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredScenarios.length / pageSize));

  const paginatedScenarios = useMemo(() => {
    if (pageSize === 'all') return filteredScenarios;
    const start = (currentPage - 1) * pageSize;
    return filteredScenarios.slice(start, start + pageSize);
  }, [filteredScenarios, currentPage, pageSize]);

  if (!study) return null;

  return (
    <StudyLayout activeTab="safeguards" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="dynamic-container">
        <div className="dynamic-header">
          <h2>SAFEGUARDS REGISTRY</h2>
          <span className="editable-indicator-badge">✏️ Highlighted fields are editable</span>
        </div>

        <div className="dynamic-toolbar" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input 
            type="text" 
            className="registry-search-input" 
            placeholder="🔍 Search safeguards, nodes, causes..." 
            value={searchTerm} 
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} 
          />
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
                <th className="col-dev">DEVIATION</th>
                <th className="col-cause">CAUSE</th>
                <th className="col-cons">CONSEQUENCE</th>
                <th className="col-custom">EXISTING PROTECTION (SAFEGUARDS)</th>
                {scenarios.some(s => !!s.isBowtie || !!s.safeguardType) && (
                  <th style={{ width: '80px', minWidth: '80px', textAlign: 'center' }}>TYPE (P/M)</th>
                )}
                <th className="col-custom">OWNER</th>
                <th className="col-custom">MAINTENANCE STRATEGY</th>
                <th className="col-custom">MAINTENANCE FREQUENCY</th>
                <th className="col-custom">REMARKS</th>
                {columns.map(col => (
                  <th key={col.id} className="col-custom">{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!loading && paginatedScenarios.map((sc, index) => {
                const globalIndex = pageSize === 'all' ? index + 1 : (currentPage - 1) * pageSize + index + 1;
                const safeNo = safeguardNumberMap[sc._id] || `SG${globalIndex}`;
                return (
                <tr key={sc._id}>
                  <td style={{textAlign:'center', fontWeight:'bold', color:'#0369a1'}}>{safeNo}</td>
                  <td className="col-node">{sc.nodeId?.description || ''}</td>
                  <td className="col-dev">{sc.deviationId?.deviationAuto || ''}</td>
                  <td className="col-cause">{sc.causeId?.description || ''}</td>
                  <td className="col-cons">{sc.consequencesImmediate || ''}</td>
                  <td className="col-custom">
                    <AutoResizeTextarea disabled={!canEdit} dataGramm="false" spellCheck={true} 
                      value={sc.presentProtection || ''} 
                      onChange={(e) => handleCellChange(sc._id, 'presentProtection', e.target.value)}
                      onBlur={(e) => handleBlur(sc._id, 'presentProtection', e.target.value)}
                      minHeight={36}
                    />
                  </td>
                  {scenarios.some(s => !!s.isBowtie || !!s.safeguardType) && (
                    <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                      <div style={{ display: 'inline-flex', gap: '4px' }}>
                        {['P', 'M'].map(t => (
                          <button
                            key={t}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => {
                              const nextVal = sc.safeguardType === t ? '' : t;
                              handleCellChange(sc._id, 'safeguardType', nextVal);
                              handleBlur(sc._id, 'safeguardType', nextVal);
                            }}
                            title={t === 'P' ? 'Preventive Safeguard' : 'Mitigative Safeguard'}
                            style={{
                              minWidth: '26px',
                              height: '24px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: '700',
                              cursor: canEdit ? 'pointer' : 'default',
                              border: sc.safeguardType === t
                                ? (t === 'P' ? '1.5px solid #2563eb' : '1.5px solid #7c3aed')
                                : '1px solid #cbd5e1',
                              backgroundColor: sc.safeguardType === t
                                ? (t === 'P' ? '#dbeafe' : '#ede9fe')
                                : '#ffffff',
                              color: sc.safeguardType === t
                                ? (t === 'P' ? '#1d4ed8' : '#6d28d9')
                                : '#64748b'
                            }}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </td>
                  )}
                  <td className="col-custom">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      value={(sc.safeguardData && sc.safeguardData.owner) || ''}
                      onChange={(e) => handleCellChange(sc._id, 'owner', e.target.value, true)}
                      onBlur={(e) => handleBlur(sc._id, 'owner', e.target.value, true)}
                      minHeight={36}
                      placeholder="Owner..."
                    />
                  </td>
                  <td className="col-custom">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      value={(sc.safeguardData && sc.safeguardData.maintenanceStrategy) || ''}
                      onChange={(e) => handleCellChange(sc._id, 'maintenanceStrategy', e.target.value, true)}
                      onBlur={(e) => handleBlur(sc._id, 'maintenanceStrategy', e.target.value, true)}
                      minHeight={36}
                      placeholder="Maintenance strategy..."
                    />
                  </td>
                  <td className="col-custom">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      value={(sc.safeguardData && sc.safeguardData.maintenanceFrequency) || ''}
                      onChange={(e) => handleCellChange(sc._id, 'maintenanceFrequency', e.target.value, true)}
                      onBlur={(e) => handleBlur(sc._id, 'maintenanceFrequency', e.target.value, true)}
                      minHeight={36}
                      placeholder="Maintenance frequency..."
                    />
                  </td>
                  <td className="col-custom">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      value={(sc.safeguardData && sc.safeguardData.remarks) || ''}
                      onChange={(e) => handleCellChange(sc._id, 'remarks', e.target.value, true)}
                      onBlur={(e) => handleBlur(sc._id, 'remarks', e.target.value, true)}
                      minHeight={36}
                      placeholder="Add safeguard remarks..."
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
                Showing {pageSize === 'all' ? 1 : Math.min((currentPage - 1) * pageSize + 1, filteredScenarios.length)} to {pageSize === 'all' ? filteredScenarios.length : Math.min(currentPage * pageSize, filteredScenarios.length)} of {filteredScenarios.length} safeguards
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
          registryType="safeguards"
          onClose={() => setIsManageColumnsOpen(false)}
          onSave={handleColumnsSaved}
        />
      )}
    </StudyLayout>
  );
};

export default SafeguardRegistry;
