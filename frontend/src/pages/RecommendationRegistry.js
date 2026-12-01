import React, { useState, useEffect, useMemo, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import { sortStudyScenarios, buildStudyRecommendationRegistry } from '../utils/recommendationUtils';
import {
  escapeHtml,
  hexToRgb,
  isDarkRgb,
  resolveRiskColorHex,
  computeRiskScore,
  exportRecommendationsOnlyPDF
} from '../utils/recommendationReportUtils';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import './DynamicRegistry.css';

const RecommendationRegistry = ({ study, onBack, onNavigate, theme, toggleTheme , canEdit}) => {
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
  const [undoStack, setUndoStack] = useState([]);
  const [undoToast, setUndoToast] = useState(null);
  const [riskCriteria, setRiskCriteria] = useState(null);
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study._id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      
      // Fetch Custom Columns
      const colRes = await fetch(`https://api.perpetualsolutions.co.in/api/columns/${study._id}/recommendations`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      // Fetch Scenarios (filtered for recommendations for high performance & reliability)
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

      // Fetch Risk Criteria
      const rcRes = await fetch(`https://api.perpetualsolutions.co.in/api/risk-criteria/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (rcRes.ok) setRiskCriteria(await rcRes.json());

    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const getRiskColor = (sVal, lVal, scoreVal = null) => {
    return resolveRiskColorHex(sVal, lVal, scoreVal, riskCriteria);
  };

  const calculateRiskScore = (sVal, lVal) => {
    return computeRiskScore(sVal, lVal, riskCriteria);
  };

  const renderSeverityOptions = (currentVal) => {
    const levels = (riskCriteria?.severityLevels && riskCriteria.severityLevels.length > 0)
      ? riskCriteria.severityLevels.map(l => l.level)
      : [1, 2, 3, 4, 5];
    const strVal = currentVal !== undefined && currentVal !== null ? String(currentVal) : '';
    return (
      <>
        <option value=""></option>
        {strVal && !levels.some(lvl => String(lvl) === strVal) && (
          <option value={strVal}>{strVal}</option>
        )}
        {levels.map(lvl => (
          <option key={lvl} value={String(lvl)}>{lvl}</option>
        ))}
      </>
    );
  };

  const renderLikelihoodOptions = (currentVal) => {
    const levels = (riskCriteria?.likelihoodLevels && riskCriteria.likelihoodLevels.length > 0)
      ? riskCriteria.likelihoodLevels.map(l => l.level)
      : [1, 2, 3, 4, 5];
    const strVal = currentVal !== undefined && currentVal !== null ? String(currentVal) : '';
    return (
      <>
        <option value=""></option>
        {strVal && !levels.some(lvl => String(lvl) === strVal) && (
          <option value={strVal}>{strVal}</option>
        )}
        {levels.map(lvl => (
          <option key={lvl} value={String(lvl)}>{lvl}</option>
        ))}
      </>
    );
  };

  const saveRecScenarioById = (scId) => {
    const latest = scenariosRef.current.find(s => s._id === scId);
    if (!latest) return Promise.resolve();
    const token = localStorage.getItem('token');
    const apiUrl = process.env.REACT_APP_API_URL || 'https://api.perpetualsolutions.co.in';
    return fetch(`${apiUrl}/api/scenarios/${scId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        additionalProtection: latest.additionalProtection || '',
        additionalProtectionType: latest.additionalProtectionType || '',
        inherentRiskS: latest.inherentRiskS || '',
        inherentRiskL: latest.inherentRiskL || '',
        inherentRiskRR: latest.inherentRiskRR || '',
        mitigatedRiskS: latest.mitigatedRiskS || '',
        mitigatedRiskL: latest.mitigatedRiskL || '',
        mitigatedRiskRR: latest.mitigatedRiskRR || '',
        residualRiskS: latest.residualRiskS || '',
        residualRiskL: latest.residualRiskL || '',
        residualRiskRR: latest.residualRiskRR || '',
        recommendationData: latest.recommendationData || {}
      })
    });
  };

  const handleCellChange = (id, field, value, isCustom = false) => {
    const targetUnique = uniqueRecommendations.find(u => u._id === id || u.occurrences?.some(o => o._id === id));
    const targetIds = targetUnique?.occurrences ? targetUnique.occurrences.map(o => o._id) : [id];

    setScenarios(prev => {
      const next = prev.map(sc => {
        if (targetIds.includes(sc._id)) {
          if (isCustom) {
            const newData = { ...(sc.recommendationData || {}) };
            newData[field] = value;
            return { ...sc, recommendationData: newData };
          }
          const updated = { ...sc, [field]: value };
          if (field === 'inherentRiskS' || field === 'inherentRiskL') {
            if (field === 'inherentRiskS') {
              if (!updated.mitigatedRiskS || updated.mitigatedRiskS === sc.inherentRiskS) updated.mitigatedRiskS = value;
              if (!updated.residualRiskS || updated.residualRiskS === sc.inherentRiskS) updated.residualRiskS = value;
            }
            if (field === 'inherentRiskL') {
              if (!updated.mitigatedRiskL) updated.mitigatedRiskL = value;
              if (!updated.residualRiskL) updated.residualRiskL = value;
            }
            updated.inherentRiskRR = calculateRiskScore(updated.inherentRiskS, updated.inherentRiskL);
            updated.mitigatedRiskRR = calculateRiskScore(updated.mitigatedRiskS, updated.mitigatedRiskL);
            updated.residualRiskRR = (updated.residualRiskS && updated.residualRiskL) ? calculateRiskScore(updated.residualRiskS, updated.residualRiskL) : '';
          } else if (field === 'mitigatedRiskS' || field === 'mitigatedRiskL') {
            if (field === 'mitigatedRiskS') {
              updated.mitigatedRiskS = value;
              if (!updated.residualRiskS || updated.residualRiskS === sc.mitigatedRiskS) {
                updated.residualRiskS = value;
              }
            }
            if (field === 'mitigatedRiskL') {
              updated.mitigatedRiskL = value;
            }
            updated.mitigatedRiskRR = calculateRiskScore(updated.mitigatedRiskS, updated.mitigatedRiskL);
            updated.residualRiskRR = (updated.residualRiskS && updated.residualRiskL) ? calculateRiskScore(updated.residualRiskS, updated.residualRiskL) : '';
          } else if (field === 'residualRiskS' || field === 'residualRiskL') {
            if (field === 'residualRiskS') {
              updated.residualRiskS = value;
            }
            if (field === 'residualRiskL') {
              updated.residualRiskL = value;
            }
            updated.residualRiskRR = (updated.residualRiskS && updated.residualRiskL) ? calculateRiskScore(updated.residualRiskS, updated.residualRiskL) : '';
          }
          return updated;
        }
        return sc;
      });
      scenariosRef.current = next;
      return next;
    });

    targetIds.forEach((scId) => {
      markDirty(`rec:${scId}`, () => saveRecScenarioById(scId));
    });
  };

  const handleBlur = async (id, field, value, isCustom = false) => {
    try {
      const token = localStorage.getItem('token');
      const apiUrl = process.env.REACT_APP_API_URL || 'https://api.perpetualsolutions.co.in';
      const targetUnique = uniqueRecommendations.find(u => u._id === id || u.occurrences?.some(o => o._id === id));
      const targetScenarios = targetUnique?.occurrences || [scenariosRef.current.find(s => s._id === id)].filter(Boolean);

      for (const sc of targetScenarios) {
        let payload = {};
        if (isCustom) {
          payload.recommendationData = { ...(sc.recommendationData || {}) };
          payload.recommendationData[field] = value;
        } else {
          payload[field] = value;
          if (field === 'inherentRiskS' || field === 'inherentRiskL') {
            const s = field === 'inherentRiskS' ? value : sc.inherentRiskS;
            const l = field === 'inherentRiskL' ? value : sc.inherentRiskL;
            payload.inherentRiskS = s;
            payload.inherentRiskL = l;
            payload.inherentRiskRR = calculateRiskScore(s, l);
            if (field === 'inherentRiskS') {
              if (!sc.mitigatedRiskS || sc.mitigatedRiskS === sc.inherentRiskS) payload.mitigatedRiskS = value;
              if (!sc.residualRiskS || sc.residualRiskS === sc.inherentRiskS) payload.residualRiskS = value;
            }
            if (field === 'inherentRiskL') {
              if (!sc.mitigatedRiskL) payload.mitigatedRiskL = value;
              if (!sc.residualRiskL) payload.residualRiskL = value;
            }
            const mS = payload.mitigatedRiskS || sc.mitigatedRiskS;
            const mL = payload.mitigatedRiskL || sc.mitigatedRiskL;
            payload.mitigatedRiskRR = calculateRiskScore(mS, mL);
            const rS = payload.residualRiskS || sc.residualRiskS;
            const rL = payload.residualRiskL || sc.residualRiskL;
            payload.residualRiskRR = (rS && rL) ? calculateRiskScore(rS, rL) : '';
          } else if (field === 'mitigatedRiskS' || field === 'mitigatedRiskL') {
            const s = field === 'mitigatedRiskS' ? value : sc.mitigatedRiskS;
            const l = field === 'mitigatedRiskL' ? value : sc.mitigatedRiskL;
            payload.mitigatedRiskS = s;
            payload.mitigatedRiskL = l;
            payload.mitigatedRiskRR = calculateRiskScore(s, l);
            if (field === 'mitigatedRiskS' && (!sc.residualRiskS || sc.residualRiskS === sc.mitigatedRiskS)) {
              payload.residualRiskS = value;
            }
            const rS = payload.residualRiskS || sc.residualRiskS;
            const rL = sc.residualRiskL;
            payload.residualRiskRR = (rS && rL) ? calculateRiskScore(rS, rL) : '';
          } else if (field === 'residualRiskS' || field === 'residualRiskL') {
            const s = field === 'residualRiskS' ? value : (sc.residualRiskS || '');
            const l = field === 'residualRiskL' ? value : (sc.residualRiskL || '');
            payload.residualRiskS = s;
            payload.residualRiskL = l;
            payload.residualRiskRR = (s && l) ? calculateRiskScore(s, l) : '';
          }
        }

        await trackAutoSave(`rec:${sc._id}`, () =>
          fetch(`${apiUrl}/api/scenarios/${sc._id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(payload)
          })
        );
      }
    } catch (error) {
      console.error('Failed to save scenario:', error);
    }
  };

  const handleColumnsSaved = (newCols) => {
    setColumns(newCols);
    setIsManageColumnsOpen(false);
  };

  const renderCustomCell = (sc, col) => {
    const value = (sc.recommendationData && sc.recommendationData[col.id]) || '';
    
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

  // Sort scenarios in exact worksheet visual sequence across the study (Node -> Deviation -> Cause -> Consequence -> Order)
  const sortedStudyScenariosList = useMemo(() => {
    return sortStudyScenarios(scenarios, nodes);
  }, [scenarios, nodes]);

  // Unified sequential recommendation numbering and deduplication:
  // - Matches PHA Worksheet recommendation numbers 100% deterministically
  // - Repeated recommendations share the same R-number
  // - Unique recommendations are numbered sequentially (R1, R2, R3...)
  const { recNumberMap, uniqueRecommendations } = useMemo(() => {
    return buildStudyRecommendationRegistry(sortedStudyScenariosList);
  }, [sortedStudyScenariosList]);

  const filteredRecommendations = useMemo(() => {
    if (!searchTerm.trim()) return uniqueRecommendations;
    const term = searchTerm.toLowerCase();
    return uniqueRecommendations.filter(rec => {
      const recNo = (rec.displayRecNo || recNumberMap[rec._id] || '').toLowerCase();
      const text = (rec.additionalProtection || '').toLowerCase();
      const node = (rec.nodeNames?.join(', ') || rec.nodeId?.description || '').toLowerCase();
      return recNo.includes(term) || text.includes(term) || node.includes(term);
    });
  }, [uniqueRecommendations, recNumberMap, searchTerm]);

  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredRecommendations.length / pageSize));

  const paginatedRecommendations = useMemo(() => {
    if (pageSize === 'all') return filteredRecommendations;
    const start = (currentPage - 1) * pageSize;
    return filteredRecommendations.slice(start, start + pageSize);
  }, [filteredRecommendations, currentPage, pageSize]);

  // Auto-scroll and highlight target recommendation if navigated from Action Tracking
  useEffect(() => {
    const targetId = localStorage.getItem('targetScenarioId');
    if (targetId && !loading && uniqueRecommendations.length > 0) {
      const idx = uniqueRecommendations.findIndex(u => u._id === targetId || u.occurrences?.some(o => o._id === targetId));
      if (idx !== -1 && pageSize !== 'all') {
        const targetPage = Math.floor(idx / pageSize) + 1;
        if (targetPage !== currentPage) {
          setCurrentPage(targetPage);
        }
      }
      setTimeout(() => {
        const el = document.getElementById(`rec-row-${targetId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const origBg = el.style.backgroundColor;
          el.style.backgroundColor = '#fef08a';
          setTimeout(() => {
            el.style.backgroundColor = origBg;
            localStorage.removeItem('targetScenarioId');
          }, 2500);
        }
      }, 350);
    }
  }, [loading, uniqueRecommendations, pageSize]);

  // Delete Recommendation with warning and auto-renumber (Issue 11)
  const handleDeleteRecommendation = async (sc) => {
    const recNo = sc.displayRecNo || recNumberMap[sc._id] || 'this recommendation';
    const occurrences = sc.occurrences || [sc];
    const confirmMsg = occurrences.length > 1
      ? `Recommendation ${recNo} is used in ${occurrences.length} scenarios across nodes (${sc.nodeNames?.join(', ')}). Are you sure you want to delete this recommendation? You can undo this action.`
      : `Are you sure you want to delete recommendation ${recNo}? You can undo this action.`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const apiUrl = process.env.REACT_APP_API_URL || 'https://api.perpetualsolutions.co.in';

      // Save all occurrences into undo stack
      const undoItems = occurrences.map(occ => ({
        scenarioId: occ._id,
        description: `recommendation ${recNo}`,
        fields: {
          additionalProtection: occ.additionalProtection,
          recommendationNo: occ.recommendationNo
        }
      }));

      setUndoStack(prev => [...prev, ...undoItems]);
      setUndoToast({
        message: `Recommendation ${recNo} deleted.`,
        type: 'recommendation'
      });

      const occIds = new Set(occurrences.map(o => o._id));
      for (const occ of occurrences) {
        await fetch(`${apiUrl}/api/scenarios/${occ._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ 
            additionalProtection: '', 
            recommendationNo: '',
            residualRiskS: '',
            residualRiskL: '',
            residualRiskRR: ''
          })
        });
      }

      setScenarios(prev => prev.map(s => occIds.has(s._id) ? { 
        ...s, 
        additionalProtection: '', 
        recommendationNo: '',
        residualRiskS: '',
        residualRiskL: '',
        residualRiskRR: ''
      } : s));
    } catch (err) {
      console.error('Error deleting recommendation:', err);
      alert('Failed to delete recommendation.');
    }
  };

  const handleUndo = async () => {
    if (undoStack.length === 0) return;
    const lastAction = undoStack[undoStack.length - 1];
    setUndoStack(prev => prev.slice(0, prev.length - 1));
    setUndoToast(null);

    try {
      const token = localStorage.getItem('token');
      const apiUrl = process.env.REACT_APP_API_URL || 'https://api.perpetualsolutions.co.in';

      const res = await fetch(`${apiUrl}/api/scenarios/${lastAction.scenarioId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          additionalProtection: lastAction.fields.additionalProtection,
          recommendationNo: lastAction.fields.recommendationNo
        })
      });
      if (res.ok) {
        const updated = await res.json();
        setScenarios(prev => prev.map(s => s._id === lastAction.scenarioId ? updated : s));
        setUndoToast({
          message: `↩️ Restored ${lastAction.description} successfully!`,
          isSuccess: true
        });
      }
    } catch (err) {
      console.error('Failed to undo deletion:', err);
      alert('Failed to undo deletion: ' + err.message);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoStack, scenarios]);

  useEffect(() => {
    if (!undoToast) return;
    const timer = setTimeout(() => {
      setUndoToast(null);
    }, 7000);
    return () => clearTimeout(timer);
  }, [undoToast]);

  // Export Recommendation Sheet to Excel with Colored Risk Ranking (Issue 9)
  const exportToExcel = () => {
    const rowsToExport = filteredRecommendations;
    const colHeaders = columns.map(c => `<th>${escapeHtml(c.label)}</th>`).join('');
    let tableHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <!--[if gte mso 9]>
        <xml>
          <x:ExcelWorkbook>
            <x:ExcelWorksheets>
              <x:ExcelWorksheet>
                <x:Name>Recommendations</x:Name>
                <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
              </x:ExcelWorksheet>
            </x:ExcelWorksheets>
          </x:ExcelWorkbook>
        </xml>
        <![endif]-->
        <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
        <style>
          th { background-color: #0f172a; color: #ffffff; font-weight: bold; border: 1px solid #cbd5e1; padding: 8px; text-align: center; }
          td { border: 1px solid #cbd5e1; padding: 6px; vertical-align: top; }
          .node-hdr { background-color: #e2e8f0; font-weight: bold; font-size: 13px; color: #0f172a; }
        </style>
      </head>
      <body>
        <h2>RECOMMENDATIONS REGISTRY - ${escapeHtml(study.studyName || '')}</h2>
        <p>Project: ${escapeHtml(study.projectName || '')} | Facility: ${escapeHtml(study.facilityName || study.facility || '')} | Generated: ${new Date().toLocaleDateString()}</p>
        <table border="1">
          <thead>
            <tr>
              <th>#</th>
              <th>RECOMMENDATION STATEMENT</th>
              <th>NODE</th>
              <th>DEVIATION</th>
              <th>CAUSE</th>
              <th>CONSEQUENCE</th>
              <th>INHERENT S</th>
              <th>INHERENT L</th>
              <th>INHERENT RR</th>
              <th>MITIGATED S</th>
              <th>MITIGATED L</th>
              <th>MITIGATED RR</th>
              <th>RESIDUAL S</th>
              <th>RESIDUAL L</th>
              <th>RESIDUAL RR</th>
              ${colHeaders}
            </tr>
          </thead>
          <tbody>
    `;

    const buildRiskRankCell = (sVal, lVal, rrVal) => {
      const color = getRiskColor(sVal, lVal, rrVal);
      if (color && color !== 'transparent') {
        const rgb = hexToRgb(color);
        const textColor = isDarkRgb(rgb) ? '#ffffff' : '#000000';
        return `<td align="center" bgcolor="${escapeHtml(color)}" style="background-color: ${escapeHtml(color)}; color: ${textColor}; font-weight: bold; vertical-align: middle;">${escapeHtml(rrVal)}</td>`;
      }
      return `<td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(rrVal)}</td>`;
    };

    let lastNodeId = null;
    rowsToExport.forEach((sc) => {
      const nodeDesc = sc.nodeNames?.join(', ') || sc.nodeId?.description || 'General Node';
      if (sc.nodeId?._id !== lastNodeId) {
        lastNodeId = sc.nodeId?._id;
        tableHtml += `
          <tr class="node-hdr">
            <td colspan="${15 + columns.length}" bgcolor="#e2e8f0" style="background-color: #e2e8f0; font-weight: bold;">📁 NODE: ${escapeHtml(sc.nodeId?.description || 'General Node')}</td>
          </tr>
        `;
      }

      const recNo = sc.displayRecNo || recNumberMap[sc._id] || '';
      const customCells = columns.map(c => `<td>${escapeHtml((sc.recommendationData && sc.recommendationData[c.id]) || '')}</td>`).join('');
      const irRR = sc.inherentRiskRR || calculateRiskScore(sc.inherentRiskS, sc.inherentRiskL);
      const mrRR = sc.mitigatedRiskRR || calculateRiskScore(sc.mitigatedRiskS, sc.mitigatedRiskL);
      const resS = sc.residualRiskS || '';
      const resL = sc.residualRiskL || '';
      const resRR = sc.residualRiskRR || ((resS && resL) ? calculateRiskScore(resS, resL) : '');

      tableHtml += `
        <tr>
          <td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(recNo)}</td>
          <td>${escapeHtml(sc.additionalProtection || '')}</td>
          <td>${escapeHtml(nodeDesc)}</td>
          <td>${escapeHtml(sc.deviationId?.deviationAuto || '')}</td>
          <td>${escapeHtml(sc.causeId?.description || '')}</td>
          <td>${escapeHtml(sc.consequencesImmediate || '')}</td>
          <td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(sc.inherentRiskS || '')}</td>
          <td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(sc.inherentRiskL || '')}</td>
          ${buildRiskRankCell(sc.inherentRiskS, sc.inherentRiskL, irRR)}
          <td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(sc.mitigatedRiskS || '')}</td>
          <td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(sc.mitigatedRiskL || '')}</td>
          ${buildRiskRankCell(sc.mitigatedRiskS, sc.mitigatedRiskL, mrRR)}
          <td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(resS)}</td>
          <td align="center" style="font-weight: bold; vertical-align: middle;">${escapeHtml(resL)}</td>
          ${buildRiskRankCell(resS, resL, resRR)}
          ${customCells}
        </tr>
      `;
    });

    tableHtml += `</tbody></table></body></html>`;

    const blob = new Blob([tableHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const safeStudyName = (study.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
    link.download = `Recommendations_Registry_${safeStudyName}.xls`;
    link.click();
  };

  // Export Recommendation Sheet to Standardized PDF
  const exportToPDF = () => {
    exportRecommendationsOnlyPDF({
      study,
      uniqueRecommendations: filteredRecommendations,
      recNumberMap,
      riskCriteria,
      columns
    });
  };

  // Export Recommendation Sheet to CSV (Issue 9)
  const exportToCSV = () => {
    try {
      const colHeaders = columns.map(c => `"${c.label.replace(/"/g, '""')}"`);
      let csv = `"REC NO","RECOMMENDATION STATEMENT","NODE","DEVIATION","CAUSE","CONSEQUENCE","INHERENT S","INHERENT L","INHERENT RR","MITIGATED S","MITIGATED L","MITIGATED RR","RESIDUAL S","RESIDUAL L","RESIDUAL RR",${colHeaders.join(',')}\n`;

      const escape = (str) => `"${(str || '').toString().replace(/"/g, '""')}"`;
      uniqueRecommendations.forEach((sc) => {
        const recNo = sc.displayRecNo || recNumberMap[sc._id] || '';
        const nodeDesc = sc.nodeNames?.join(', ') || sc.nodeId?.description || 'General Node';
        const customCells = columns.map(c => escape((sc.recommendationData && sc.recommendationData[c.id]) || ''));
        const resS = sc.residualRiskS || '';
        const resL = sc.residualRiskL || '';
        const resRR = sc.residualRiskRR || ((resS && resL) ? calculateRiskScore(resS, resL) : '');
        csv += [
          escape(recNo),
          escape(sc.additionalProtection),
          escape(nodeDesc),
          escape(sc.deviationId?.deviationAuto),
          escape(sc.causeId?.description),
          escape(sc.consequencesImmediate),
          escape(sc.inherentRiskS),
          escape(sc.inherentRiskL),
          escape(sc.inherentRiskRR || calculateRiskScore(sc.inherentRiskS, sc.inherentRiskL)),
          escape(sc.mitigatedRiskS),
          escape(sc.mitigatedRiskL),
          escape(sc.mitigatedRiskRR || calculateRiskScore(sc.mitigatedRiskS, sc.mitigatedRiskL)),
          escape(resS),
          escape(resL),
          escape(resRR),
          ...customCells
        ].join(',') + '\n';
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const safeStudyName = (study.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
      link.download = `Recommendations_Registry_${safeStudyName}.csv`;
      link.click();
    } catch (err) {
      console.error('Error exporting CSV:', err);
      alert(`⚠️ CSV Export Failed:\n\nReason: ${err.message}`);
    }
  };

  if (!study) return null;

  let renderLastNodeId = null;

  return (
    <StudyLayout activeTab="recommendations" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="dynamic-container">
        <div className="dynamic-header">
          <h2>RECOMMENDATIONS REGISTRY</h2>
          <span className="editable-indicator-badge">✏️ Highlighted fields are editable</span>
        </div>

        <div className="dynamic-toolbar" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input 
            type="text" 
            className="registry-search-input" 
            placeholder="🔍 Search recommendation, node, #..." 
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
          {canEdit && (
            <button 
              className="btn-manage-columns" 
              onClick={handleUndo} 
              disabled={undoStack.length === 0}
              title={undoStack.length > 0 ? `Undo ${undoStack[undoStack.length - 1].description}` : 'Undo'}
              style={{ 
                backgroundColor: undoStack.length > 0 ? '#2563eb' : '#64748b', 
                color: '#ffffff', 
                border: 'none',
                opacity: undoStack.length > 0 ? 1 : 0.6
              }}
            >
              ↩️ UNDO {undoStack.length > 0 ? `(${undoStack.length})` : ''}
            </button>
          )}
          <button 
            className="btn-manage-columns" 
            onClick={exportToExcel}
            style={{ backgroundColor: '#10b981', color: '#ffffff', border: 'none' }}
            title="Export Recommendations to Excel with Colored Risk Ranking"
          >
            📥 EXPORT EXCEL
          </button>
          <button 
            className="btn-manage-columns" 
            onClick={exportToPDF}
            style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none' }}
            title="Export Only Recommendations to Formatted PDF"
          >
            📥 EXPORT PDF
          </button>
          <button 
            className="btn-manage-columns" 
            onClick={exportToCSV}
            style={{ backgroundColor: '#0284c7', color: '#ffffff', border: 'none' }}
            title="Export Recommendations to CSV"
          >
            📥 EXPORT CSV
          </button>
        </div>

        <div className="dynamic-table-wrapper">
          <table className="dynamic-table">
            <thead>
              <tr>
                <th rowSpan={2} style={{width:'60px', textAlign:'center'}}>#</th>
                <th rowSpan={2} className="col-custom" style={{width: '280px'}}>RECOMMENDATION STATEMENT</th>
                {scenarios.some(s => !!s.isBowtie || !!s.additionalProtectionType) && (
                  <th rowSpan={2} style={{ width: '80px', minWidth: '80px', textAlign: 'center' }}>TYPE (P/M)</th>
                )}
                
                <th colSpan={3} className="th-risk-inherent" style={{textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.2)'}}>INHERENT RISK</th>
                <th colSpan={3} className="th-risk-mitigated" style={{textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.2)'}}>MITIGATED RISK</th>
                <th colSpan={3} className="th-risk-residual" style={{textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.2)'}}>RESIDUAL RISK</th>
                
                <th rowSpan={2} style={{width: '90px', textAlign: 'center'}}>ACTIONS</th>
                {columns.map(col => (
                  <th key={col.id} rowSpan={2} className="col-custom">{col.label}</th>
                ))}
              </tr>
              <tr>
                {/* Inherent Risk Sub-headers */}
                <th className="th-risk-sub w-risk-s">S</th>
                <th className="th-risk-sub w-risk-l">L</th>
                <th className="th-risk-sub w-risk-rr">IR</th>

                {/* Mitigated Risk Sub-headers */}
                <th className="th-risk-sub w-risk-s">S</th>
                <th className="th-risk-sub w-risk-l">L</th>
                <th className="th-risk-sub w-risk-rr">MR</th>

                {/* Residual Risk Sub-headers */}
                <th className="th-risk-sub w-risk-s">S</th>
                <th className="th-risk-sub w-risk-l">L</th>
                <th className="th-risk-sub w-risk-rr">RR</th>
              </tr>
            </thead>
            <tbody>
              {!loading && paginatedRecommendations.map((sc, index) => {
                const isNewNode = index === 0 || sc.nodeId?._id !== renderLastNodeId;
                if (isNewNode) {
                  renderLastNodeId = sc.nodeId?._id;
                }
                const recNo = sc.displayRecNo || recNumberMap[sc._id] || '';
                const resS = sc.residualRiskS || '';

                return (
                  <React.Fragment key={sc._id}>
                    {isNewNode && (
                      <tr style={{ backgroundColor: '#f1f5f9', fontWeight: 'bold' }}>
                        <td colSpan={(scenarios.some(s => !!s.isBowtie || !!s.additionalProtectionType) ? 13 : 12) + columns.length} style={{ padding: '8px 12px', color: '#0f172a', fontSize: '12px' }}>
                          📁 NODE: {sc.nodeId?.description || 'General Node'}
                        </td>
                      </tr>
                    )}
                    <tr id={`rec-row-${sc._id}`}>
                      <td style={{textAlign:'center', fontWeight:'bold', color:'#0369a1'}}>{recNo}</td>
                      <td className="col-custom">
                        <AutoResizeTextarea disabled={!canEdit} dataGramm="false" spellCheck={true} 
                          value={sc.additionalProtection || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'additionalProtection', e.target.value)}
                          onBlur={(e) => handleBlur(sc._id, 'additionalProtection', e.target.value)}
                          minHeight={36}
                        />
                        {sc.occurrences && sc.occurrences.length > 1 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '10px', backgroundColor: '#e0f2fe', color: '#0369a1', padding: '1px 6px', borderRadius: '4px', fontWeight: 'bold' }}>
                              🔗 Repeated in {sc.occurrences.length} scenarios
                            </span>
                            <span style={{ fontSize: '10px', color: '#64748b' }}>
                              ({sc.nodeNames?.join(', ')})
                            </span>
                          </div>
                        )}
                      </td>
                      {scenarios.some(s => !!s.isBowtie || !!s.additionalProtectionType) && (
                        <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                          <div style={{ display: 'inline-flex', gap: '4px' }}>
                            {['P', 'M'].map(t => (
                              <button
                                key={t}
                                type="button"
                                disabled={!canEdit}
                                onClick={() => {
                                  const nextVal = sc.additionalProtectionType === t ? '' : t;
                                  handleCellChange(sc._id, 'additionalProtectionType', nextVal);
                                  handleBlur(sc._id, 'additionalProtectionType', nextVal);
                                }}
                                title={t === 'P' ? 'Preventive Safeguard' : 'Mitigative Safeguard'}
                                style={{
                                  minWidth: '26px',
                                  height: '24px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: canEdit ? 'pointer' : 'default',
                                  border: sc.additionalProtectionType === t
                                    ? (t === 'P' ? '1.5px solid #2563eb' : '1.5px solid #7c3aed')
                                    : '1px solid #cbd5e1',
                                  backgroundColor: sc.additionalProtectionType === t
                                    ? (t === 'P' ? '#dbeafe' : '#ede9fe')
                                    : '#ffffff',
                                  color: sc.additionalProtectionType === t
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

                      {/* INHERENT RISK */}
                      <td className="w-risk-s">
                        <select 
                          disabled={!canEdit}
                          className="risk-level-select"
                          value={sc.inherentRiskS || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'inherentRiskS', e.target.value)} 
                          onBlur={(e) => handleBlur(sc._id, 'inherentRiskS', e.target.value)}
                        >
                          {renderSeverityOptions(sc.inherentRiskS)}
                        </select>
                      </td>
                      <td className="w-risk-l">
                        <select 
                          disabled={!canEdit}
                          className="risk-level-select"
                          value={sc.inherentRiskL || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'inherentRiskL', e.target.value)} 
                          onBlur={(e) => handleBlur(sc._id, 'inherentRiskL', e.target.value)}
                        >
                          {renderLikelihoodOptions(sc.inherentRiskL)}
                        </select>
                      </td>
                      <td className="w-risk-rr" style={{
                        backgroundColor: getRiskColor(sc.inherentRiskS, sc.inherentRiskL),
                        color: getRiskColor(sc.inherentRiskS, sc.inherentRiskL) !== 'transparent' ? '#000000' : 'inherit',
                        fontWeight: 'bold',
                        textAlign: 'center',
                        verticalAlign: 'middle'
                      }}>
                        {sc.inherentRiskRR || calculateRiskScore(sc.inherentRiskS, sc.inherentRiskL)}
                      </td>

                      {/* MITIGATED RISK */}
                      <td className="w-risk-s">
                        <select 
                          disabled={!canEdit}
                          className="risk-level-select"
                          value={sc.mitigatedRiskS || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'mitigatedRiskS', e.target.value)} 
                          onBlur={(e) => handleBlur(sc._id, 'mitigatedRiskS', e.target.value)}
                        >
                          {renderSeverityOptions(sc.mitigatedRiskS)}
                        </select>
                      </td>
                      <td className="w-risk-l">
                        <select 
                          disabled={!canEdit}
                          className="risk-level-select"
                          value={sc.mitigatedRiskL || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'mitigatedRiskL', e.target.value)} 
                          onBlur={(e) => handleBlur(sc._id, 'mitigatedRiskL', e.target.value)}
                        >
                          {renderLikelihoodOptions(sc.mitigatedRiskL)}
                        </select>
                      </td>
                      <td className="w-risk-rr" style={{
                        backgroundColor: getRiskColor(sc.mitigatedRiskS, sc.mitigatedRiskL),
                        color: getRiskColor(sc.mitigatedRiskS, sc.mitigatedRiskL) !== 'transparent' ? '#000000' : 'inherit',
                        fontWeight: 'bold',
                        textAlign: 'center',
                        verticalAlign: 'middle'
                      }}>
                        {sc.mitigatedRiskRR || calculateRiskScore(sc.mitigatedRiskS, sc.mitigatedRiskL)}
                      </td>

                      {/* RESIDUAL RISK */}
                      <td className="w-risk-s">
                        <select 
                          disabled={!canEdit}
                          className="risk-level-select"
                          value={resS} 
                          onChange={(e) => handleCellChange(sc._id, 'residualRiskS', e.target.value)} 
                          onBlur={(e) => handleBlur(sc._id, 'residualRiskS', e.target.value)}
                        >
                          {renderSeverityOptions(resS)}
                        </select>
                      </td>
                      <td className="w-risk-l">
                        <select 
                          disabled={!canEdit}
                          className="risk-level-select"
                          value={sc.residualRiskL || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'residualRiskL', e.target.value)} 
                          onBlur={(e) => handleBlur(sc._id, 'residualRiskL', e.target.value)}
                        >
                          {renderLikelihoodOptions(sc.residualRiskL)}
                        </select>
                      </td>
                      <td className="w-risk-rr" style={{
                        backgroundColor: getRiskColor(resS, sc.residualRiskL),
                        color: getRiskColor(resS, sc.residualRiskL) !== 'transparent' ? '#000000' : 'inherit',
                        fontWeight: 'bold',
                        textAlign: 'center',
                        verticalAlign: 'middle'
                      }}>
                        {sc.residualRiskRR || ((resS && sc.residualRiskL) ? calculateRiskScore(resS, sc.residualRiskL) : '')}
                      </td>
                      <td style={{textAlign: 'center', whiteSpace: 'nowrap'}}>
                        <span 
                          title="Go to Worksheet" 
                          onClick={() => {
                            if (sc.nodeId?._id) localStorage.setItem('targetNodeId', sc.nodeId._id);
                            if (sc._id) localStorage.setItem('targetScenarioId', sc._id);
                            onNavigate('pha-worksheets');
                          }} 
                          style={{cursor: 'pointer', color: '#0ea5e9', fontSize: '13px', textDecoration: 'underline', marginRight: '8px'}}
                        >
                          View
                        </span>
                        {canEdit && (
                          <span
                            title="Delete Recommendation"
                            onClick={() => handleDeleteRecommendation(sc)}
                            style={{cursor: 'pointer', color: '#ef4444', fontSize: '14px'}}
                          >
                            🗑️
                          </span>
                        )}
                      </td>
                      {columns.map(col => (
                        <td key={col.id} className="col-custom">
                          {renderCustomCell(sc, col)}
                        </td>
                      ))}
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {filteredRecommendations.length > 0 && (
          <div className="registry-pagination-bar">
            <div className="registry-pagination-info">
              <span>
                Showing {pageSize === 'all' ? 1 : Math.min((currentPage - 1) * pageSize + 1, filteredRecommendations.length)} to {pageSize === 'all' ? filteredRecommendations.length : Math.min(currentPage * pageSize, filteredRecommendations.length)} of {filteredRecommendations.length} recommendations
                {searchTerm && ` (filtered from ${uniqueRecommendations.length})`}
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
          registryType="recommendations"
          onClose={() => setIsManageColumnsOpen(false)}
          onSave={handleColumnsSaved}
        />
      )}

      {/* Floating Undo Notification Toast */}
      {undoToast && (
        <div className="pha-undo-toast">
          <span>{undoToast.message}</span>
          {!undoToast.isSuccess && (
            <button className="pha-undo-toast-btn" onClick={handleUndo}>
              ↩️ Undo
            </button>
          )}
          <button className="pha-undo-toast-close" onClick={() => setUndoToast(null)} title="Dismiss">
            ✕
          </button>
        </div>
      )}
    </StudyLayout>
  );
};

export default RecommendationRegistry;
