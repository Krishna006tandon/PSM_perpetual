import React, { useState, useEffect, useMemo, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import { sortStudyScenarios, buildStudyRecommendationRegistry, buildLopaRecommendationRegistry } from '../utils/recommendationUtils';
import { buildBowTieNumberMaps } from '../utils/bowtieNumbering';
import { getLopaMapping, getScenarioText, getInitiatingEventText } from '../utils/lopaMapping';
import { getApiUrl } from '../utils/apiConfig';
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
import './RecommendationRegistry.css';

const API_BASE = getApiUrl();

const RecommendationRegistry = ({ study, onBack, onNavigate, theme, toggleTheme , canEdit}) => {
  const [activeSourceTab, setActiveSourceTab] = useState('PHA'); // 'PHA' | 'LOPA' | 'BOWTIE'
  const [scenarios, setScenarios] = useState([]);
  const [lopaScenarios, setLopaScenarios] = useState([]);
  const [bowties, setBowties] = useState([]);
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
  const [selectedNodeFilter, setSelectedNodeFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const scenariosRef = useRef([]);
  const lopaScenariosRef = useRef([]);
  const bowtiesRef = useRef([]);
  const lopaMapping = useMemo(() => getLopaMapping(), []);

  useEffect(() => {
    scenariosRef.current = scenarios;
  }, [scenarios]);

  useEffect(() => {
    lopaScenariosRef.current = lopaScenarios;
  }, [lopaScenarios]);

  useEffect(() => {
    bowtiesRef.current = bowties;
  }, [bowties]);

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
      const colRes = await fetch(`${API_BASE}/api/columns/${study._id}/recommendations`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      // Fetch Scenarios (filtered for recommendations for high performance & reliability)
      const scRes = await fetch(`${API_BASE}/api/scenarios/${study._id}?hasRecommendations=true`, {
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

      // Fetch Risk Criteria
      const rcRes = await fetch(`${API_BASE}/api/risk-criteria/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (rcRes.ok) setRiskCriteria(await rcRes.json());

      // Fetch LOPA Scenarios
      const lopaRes = await fetch(`${API_BASE}/api/scenarios/${study._id}?isLopa=true`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (lopaRes.ok) {
        const lopaData = await lopaRes.json();
        setLopaScenarios(Array.isArray(lopaData) ? lopaData.filter(s => s.isLopa === true || s.isLopa === 'true') : []);
      }

      // Fetch BowTie Recommendations
      const btRes = await fetch(`${API_BASE}/api/bowtie/study/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (btRes.ok) {
        const btData = await btRes.json();
        setBowties(Array.isArray(btData) ? btData : []);
      }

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

  const saveRecScenarioById = (scId, fallbackScenario = null) => {
    const latest = scenariosRef.current.find(s => s._id === scId) || fallbackScenario;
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
        additionalProtection: latest.additionalProtection || '',
        additionalProtectionType: sanitizeType(latest.additionalProtectionType),
        inherentRiskS: latest.inherentRiskS || '',
        inherentRiskL: latest.inherentRiskL || '',
        inherentRiskRR: latest.inherentRiskRR || '',
        mitigatedRiskS: latest.mitigatedRiskS || '',
        mitigatedRiskL: latest.mitigatedRiskL || '',
        mitigatedRiskRR: latest.mitigatedRiskRR || '',
        residualRiskS: latest.residualRiskS || '',
        residualRiskL: latest.residualRiskL || '',
        residualRiskRR: latest.residualRiskRR || '',
        remarks: latest.remarks || '',
        recommendationData: sanitizeStringMap(latest.recommendationData)
      })
    });
  };

  const handleCellChange = (id, field, value, isCustom = false) => {
    const targetUnique = uniqueRecommendations.find(u => u._id === id || u.occurrences?.some(o => o._id === id));
    const targetIds = targetUnique?.occurrences ? targetUnique.occurrences.map(o => o._id) : [id];

    const applyUpdate = (prev) => prev.map(sc => {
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

    const nextSnapshots = applyUpdate(scenariosRef.current || []);
    scenariosRef.current = nextSnapshots;
    setScenarios(applyUpdate);

    targetIds.forEach((scId) => {
      const snap = nextSnapshots.find(s => s._id === scId);
      markDirty(`rec:${scId}`, () => saveRecScenarioById(scId, snap));
    });
  };

  const handleBlur = async (id, field, value, isCustom = false) => {
    try {
      const targetUnique = uniqueRecommendations.find(u => u._id === id || u.occurrences?.some(o => o._id === id));
      const targetIds = targetUnique?.occurrences ? targetUnique.occurrences.map(o => o._id) : [id];

      const currentSc = (scenariosRef.current || []).find(s => s._id === id);
      const currentVal = isCustom ? currentSc?.recommendationData?.[field] : currentSc?.[field];
      if (!currentSc || currentVal !== value) {
        handleCellChange(id, field, value, isCustom);
      }

      const targetScenarios = targetIds
        .map(scId => (scenariosRef.current || []).find(s => s._id === scId))
        .filter(Boolean);

      await Promise.all(
        targetScenarios.map(sc =>
          trackAutoSave(`rec:${sc._id}`, () => saveRecScenarioById(sc._id, sc))
        )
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
    let list = uniqueRecommendations;
    if (selectedNodeFilter !== 'ALL') {
      list = list.filter(rec =>
        (rec.nodeId?._id || rec.nodeId) === selectedNodeFilter ||
        (rec.occurrences || []).some(o => (o.nodeId?._id || o.nodeId) === selectedNodeFilter)
      );
    }
    if (!searchTerm.trim()) return list;
    const term = searchTerm.toLowerCase();
    return list.filter(rec => {
      const recNo = (rec.displayRecNo || recNumberMap[rec._id] || '').toLowerCase();
      const text = (rec.additionalProtection || '').toLowerCase();
      const node = (rec.nodeNames?.join(', ') || rec.nodeId?.description || '').toLowerCase();
      const rem = (rec.remarks || '').toLowerCase();
      return recNo.includes(term) || text.includes(term) || node.includes(term) || rem.includes(term);
    });
  }, [uniqueRecommendations, recNumberMap, searchTerm, selectedNodeFilter]);

  // Flatten LOPA recommendations from all LOPA scenarios using shared numbering
  const lopaRecommendations = useMemo(() => {
    const { entries } = buildLopaRecommendationRegistry(lopaScenarios, nodes);
    return entries.map(({ recNo, scenarioId, recIdx, rec, scenario: sc }) => {
      const imm = (sc.consequencesImmediate || '').trim();
      const ult = (sc.consequencesUltimate || '').trim();
      const scenarioText = (imm && ult)
        ? `Immediate: ${imm} | Ultimate: ${ult}`
        : (imm || ult || getScenarioText(sc, lopaMapping));
      return {
        key: `${scenarioId}-lopa-${recIdx}`,
        recNo,
        scenarioId,
        recIdx,
        nodeId: sc.nodeId,
        nodeName: sc.nodeId?.description || 'General Node',
        consequencesImmediate: imm,
        consequencesUltimate: ult,
        scenarioText,
        ieText: getInitiatingEventText(sc, lopaMapping),
        description: rec.description || rec.text || '',
        credit: rec.credit ?? '',
        requiredSil: sc.lopaData?.requiredSil || '',
        residualSil: sc.lopaData?.recommendationRequiredSil || '',
        remarks: sc.lopaData?.remarks || '',
        scenarioRaw: sc
      };
    });
  }, [lopaScenarios, nodes, lopaMapping]);

  const filteredLopaRecommendations = useMemo(() => {
    let list = lopaRecommendations;
    if (selectedNodeFilter !== 'ALL') {
      list = list.filter(r => (r.nodeId?._id || r.nodeId) === selectedNodeFilter);
    }
    if (!searchTerm.trim()) return list;
    const q = searchTerm.toLowerCase();
    return list.filter(r =>
      r.recNo.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.nodeName.toLowerCase().includes(q) ||
      r.scenarioText.toLowerCase().includes(q) ||
      r.ieText.toLowerCase().includes(q) ||
      r.remarks.toLowerCase().includes(q)
    );
  }, [lopaRecommendations, searchTerm, selectedNodeFilter]);

  // Flatten BowTie recommendations from all study BowTies
  const bowtieRecommendations = useMemo(() => {
    const list = [];
    let counter = 1;
    (bowties || []).forEach(bt => {
      const { byBarrierId } = buildBowTieNumberMaps(bt.barriers || []);
      (bt.barriers || []).forEach(b => {
        const recText = (b.recommendation || '').trim();
        if (!recText) return;
        const numInfo = byBarrierId.get(String(b._id));
        const barrierDesc = (b.pb && b.pb.length > 0) ? b.pb.join(', ') : '';
        list.push({
          key: `${bt._id}-${b._id}`,
          recNo: `BR${counter++}`,
          barrierNo: numInfo?.barrierNo || (b.barrier_type === 'cause' ? 'PB' : 'MB'),
          bowtieId: bt._id,
          barrierId: b._id,
          consequenceGroupId: bt.consequenceGroupId || '',
          eventName: bt.eventName || 'Top Event',
          section: bt.section || bt.nodeId?.description || 'General',
          barrierType: b.barrier_type === 'cause' ? 'Preventive (P)' : 'Mitigative (M)',
          branchName: b.threat_or_consequence_name || '',
          barrierDesc,
          recommendation: b.recommendation || '',
          rInitial: b.r || (Number(b.c || 0) * Number(b.p || 0)),
          rResidual: b.r_rec || (Number(b.c_rec || 0) * Number(b.p_rec || 0)),
          action_by: b.action_by || '',
          target_completion: b.target_completion ? String(b.target_completion).split('T')[0] : '',
          status: b.status || 'Open',
          remark: b.remark || ''
        });
      });
    });
    return list;
  }, [bowties]);

  const filteredBowtieRecommendations = useMemo(() => {
    if (!searchTerm.trim()) return bowtieRecommendations;
    const q = searchTerm.toLowerCase();
    return bowtieRecommendations.filter(r =>
      r.recNo.toLowerCase().includes(q) ||
      r.barrierNo.toLowerCase().includes(q) ||
      r.recommendation.toLowerCase().includes(q) ||
      r.eventName.toLowerCase().includes(q) ||
      r.section.toLowerCase().includes(q) ||
      r.barrierDesc.toLowerCase().includes(q) ||
      r.action_by.toLowerCase().includes(q) ||
      r.remark.toLowerCase().includes(q)
    );
  }, [bowtieRecommendations, searchTerm]);

  const activeItemsList = activeSourceTab === 'PHA'
    ? filteredRecommendations
    : activeSourceTab === 'LOPA'
      ? filteredLopaRecommendations
      : filteredBowtieRecommendations;

  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(activeItemsList.length / pageSize));

  const paginatedRecommendations = useMemo(() => {
    if (pageSize === 'all') return filteredRecommendations;
    const start = (currentPage - 1) * pageSize;
    return filteredRecommendations.slice(start, start + pageSize);
  }, [filteredRecommendations, currentPage, pageSize]);

  const paginatedLopaRecommendations = useMemo(() => {
    if (pageSize === 'all') return filteredLopaRecommendations;
    const start = (currentPage - 1) * pageSize;
    return filteredLopaRecommendations.slice(start, start + pageSize);
  }, [filteredLopaRecommendations, currentPage, pageSize]);

  const paginatedBowtieRecommendations = useMemo(() => {
    if (pageSize === 'all') return filteredBowtieRecommendations;
    const start = (currentPage - 1) * pageSize;
    return filteredBowtieRecommendations.slice(start, start + pageSize);
  }, [filteredBowtieRecommendations, currentPage, pageSize]);

  // LOPA inline save handlers
  const saveLopaScenario = (scId) => {
    const sc = lopaScenariosRef.current.find(s => s._id === scId);
    if (!sc) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/scenarios/${scId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ lopaData: sc.lopaData })
    });
  };

  const handleLopaRecChange = (scId, recIdx, field, value, isScenarioRemark = false) => {
    const apply = (prev) => prev.map(sc => {
      if (sc._id !== scId) return sc;
      const nextLopa = { ...(sc.lopaData || {}) };
      if (isScenarioRemark) {
        nextLopa.remarks = value;
      } else {
        const recs = [...(nextLopa.recommendations || [])];
        recs[recIdx] = { ...(recs[recIdx] || {}), [field]: value };
        nextLopa.recommendations = recs;
      }
      return { ...sc, lopaData: nextLopa };
    });
    lopaScenariosRef.current = apply(lopaScenariosRef.current || []);
    setLopaScenarios(apply);
    markDirty(`lopa-rec:${scId}`, () => saveLopaScenario(scId));
  };

  const handleLopaRecBlur = async (scId) => {
    try {
      await trackAutoSave(`lopa-rec:${scId}`, () => saveLopaScenario(scId));
    } catch (err) {
      console.error('Failed to save LOPA recommendation:', err);
    }
  };

  const handleDeleteLopaRecommendation = async (item) => {
    if (!window.confirm(`Delete LOPA recommendation ${item.recNo}?`)) return;
    const apply = (prev) => prev.map(sc => {
      if (sc._id !== item.scenarioId) return sc;
      const recs = [...(sc.lopaData?.recommendations || [])];
      recs.splice(item.recIdx, 1);
      return { ...sc, lopaData: { ...sc.lopaData, recommendations: recs } };
    });
    lopaScenariosRef.current = apply(lopaScenariosRef.current || []);
    setLopaScenarios(apply);
    await trackAutoSave(`lopa-rec:${item.scenarioId}`, () => saveLopaScenario(item.scenarioId));
  };

  // BowTie inline save handlers
  const saveBowtieBarrier = (bowtieId, barrierId) => {
    const bt = bowtiesRef.current.find(b => b._id === bowtieId);
    const bar = bt?.barriers?.find(x => x._id === barrierId);
    if (!bar) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/bowtie/detail/${bowtieId}/barrier/${barrierId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        recommendation: bar.recommendation || '',
        action_by: bar.action_by || '',
        target_completion: bar.target_completion || '',
        status: bar.status || 'Open',
        remark: bar.remark || ''
      })
    });
  };

  const handleBowtieRecChange = (bowtieId, barrierId, field, value) => {
    const apply = (prev) => prev.map(bt => {
      if (bt._id !== bowtieId) return bt;
      return {
        ...bt,
        barriers: (bt.barriers || []).map(b => b._id === barrierId ? { ...b, [field]: value } : b)
      };
    });
    bowtiesRef.current = apply(bowtiesRef.current || []);
    setBowties(apply);
    markDirty(`bt-rec:${bowtieId}:${barrierId}`, () => saveBowtieBarrier(bowtieId, barrierId));
  };

  const handleBowtieRecBlur = async (bowtieId, barrierId) => {
    try {
      await trackAutoSave(`bt-rec:${bowtieId}:${barrierId}`, () => saveBowtieBarrier(bowtieId, barrierId));
    } catch (err) {
      console.error('Failed to save BowTie recommendation:', err);
    }
  };

  const handleDeleteBowtieRecommendation = async (item) => {
    if (!window.confirm(`Clear BowTie recommendation ${item.recNo}?`)) return;
    handleBowtieRecChange(item.bowtieId, item.barrierId, 'recommendation', '');
    await trackAutoSave(`bt-rec:${item.bowtieId}:${item.barrierId}`, () => saveBowtieBarrier(item.bowtieId, item.barrierId));
  };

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
    if (activeSourceTab === 'LOPA') {
      const safeStudyName = (study.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
      let html = `<html><head><meta charset="UTF-8"/><style>th{background:#0f172a;color:#fff;padding:8px;border:1px solid #cbd5e1;}td{padding:6px;border:1px solid #cbd5e1;vertical-align:top;}</style></head><body><h2>LOPA RECOMMENDATIONS - ${escapeHtml(study.studyName || '')}</h2><table border="1"><thead><tr><th>#</th><th>NODE</th><th>SCENARIO</th><th>INITIATING EVENT</th><th>RECOMMENDATION</th><th>REC PFD / CREDIT</th><th>TARGET SIL</th><th>RESIDUAL SIL</th><th>REMARKS</th></tr></thead><tbody>`;
      filteredLopaRecommendations.forEach(r => {
        html += `<tr><td><b>${escapeHtml(r.recNo)}</b></td><td>${escapeHtml(r.nodeName)}</td><td>${escapeHtml(r.scenarioText)}</td><td>${escapeHtml(r.ieText)}</td><td>${escapeHtml(r.description)}</td><td>${escapeHtml(r.credit)}</td><td>${escapeHtml(r.requiredSil)}</td><td>${escapeHtml(r.residualSil)}</td><td>${escapeHtml(r.remarks)}</td></tr>`;
      });
      html += `</tbody></table></body></html>`;
      const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `LOPA_Recommendations_${safeStudyName}.xls`;
      link.click();
      return;
    }

    if (activeSourceTab === 'BOWTIE') {
      const safeStudyName = (study.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
      let html = `<html><head><meta charset="UTF-8"/><style>th{background:#0f172a;color:#fff;padding:8px;border:1px solid #cbd5e1;}td{padding:6px;border:1px solid #cbd5e1;vertical-align:top;}</style></head><body><h2>BOWTIE RECOMMENDATIONS - ${escapeHtml(study.studyName || '')}</h2><table border="1"><thead><tr><th>#</th><th>BARRIER NO</th><th>TOP EVENT</th><th>SECTION / NODE</th><th>TYPE</th><th>BARRIER</th><th>RECOMMENDATION</th><th>ACTION BY</th><th>TARGET DATE</th><th>STATUS</th><th>REMARKS</th></tr></thead><tbody>`;
      filteredBowtieRecommendations.forEach(r => {
        html += `<tr><td><b>${escapeHtml(r.recNo)}</b></td><td>${escapeHtml(r.barrierNo)}</td><td>${escapeHtml(r.eventName)}</td><td>${escapeHtml(r.section)}</td><td>${escapeHtml(r.barrierType)}</td><td>${escapeHtml(r.barrierDesc)}</td><td>${escapeHtml(r.recommendation)}</td><td>${escapeHtml(r.action_by)}</td><td>${escapeHtml(r.target_completion)}</td><td>${escapeHtml(r.status)}</td><td>${escapeHtml(r.remark)}</td></tr>`;
      });
      html += `</tbody></table></body></html>`;
      const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `BowTie_Recommendations_${safeStudyName}.xls`;
      link.click();
      return;
    }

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
    if (activeSourceTab === 'LOPA' || activeSourceTab === 'BOWTIE') {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('PDF library is still loading. Please try again in a few seconds.');
        return;
      }
      const doc = new window.jspdf.jsPDF('landscape', 'pt', 'a4');
      doc.setFontSize(15);
      doc.text(`${activeSourceTab} Recommendations: ${study?.studyName || ''}`, 40, 36);
      const head = activeSourceTab === 'LOPA'
        ? [['#', 'Node', 'Scenario', 'Initiating Event', 'Recommendation', 'Rec PFD', 'Target SIL', 'Residual SIL', 'Remarks']]
        : [['#', 'Barrier', 'Top Event', 'Section', 'Type', 'Recommendation', 'Action By', 'Target Date', 'Status', 'Remarks']];
      const body = activeSourceTab === 'LOPA'
        ? filteredLopaRecommendations.map(r => [r.recNo, r.nodeName, r.scenarioText, r.ieText, r.description, String(r.credit ?? ''), r.requiredSil, r.residualSil, r.remarks])
        : filteredBowtieRecommendations.map(r => [r.recNo, r.barrierNo, r.eventName, r.section, r.barrierType, r.recommendation, r.action_by, r.target_completion, r.status, r.remark]);
      doc.autoTable({ startY: 50, head, body, theme: 'grid', styles: { fontSize: 7, cellPadding: 4 }, headStyles: { fillColor: [30, 58, 138], textColor: 255 } });
      const safeStudyName = (study?.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
      doc.save(`${activeSourceTab}_Recommendations_${safeStudyName}.pdf`);
      return;
    }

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
      const escape = (str) => `"${(str || '').toString().replace(/"/g, '""')}"`;
      const safeStudyName = (study.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
      if (activeSourceTab === 'LOPA') {
        let csv = `"REC NO","NODE","SCENARIO","INITIATING EVENT","RECOMMENDATION","REC CREDIT","TARGET SIL","RESIDUAL SIL","REMARKS"\n`;
        filteredLopaRecommendations.forEach(r => {
          csv += [escape(r.recNo), escape(r.nodeName), escape(r.scenarioText), escape(r.ieText), escape(r.description), escape(r.credit), escape(r.requiredSil), escape(r.residualSil), escape(r.remarks)].join(',') + '\n';
        });
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `LOPA_Recommendations_${safeStudyName}.csv`;
        link.click();
        return;
      }
      if (activeSourceTab === 'BOWTIE') {
        let csv = `"REC NO","BARRIER NO","TOP EVENT","SECTION","TYPE","BARRIER","RECOMMENDATION","ACTION BY","TARGET DATE","STATUS","REMARKS"\n`;
        filteredBowtieRecommendations.forEach(r => {
          csv += [escape(r.recNo), escape(r.barrierNo), escape(r.eventName), escape(r.section), escape(r.barrierType), escape(r.barrierDesc), escape(r.recommendation), escape(r.action_by), escape(r.target_completion), escape(r.status), escape(r.remark)].join(',') + '\n';
        });
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `BowTie_Recommendations_${safeStudyName}.csv`;
        link.click();
        return;
      }

      const colHeaders = columns.map(c => `"${c.label.replace(/"/g, '""')}"`);
      let csv = `"REC NO","RECOMMENDATION STATEMENT","NODE","DEVIATION","CAUSE","CONSEQUENCE","INHERENT S","INHERENT L","INHERENT RR","MITIGATED S","MITIGATED L","MITIGATED RR","RESIDUAL S","RESIDUAL L","RESIDUAL RR","REMARKS",${colHeaders.join(',')}\n`;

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
          escape(sc.remarks),
          ...customCells
        ].join(',') + '\n';
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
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
        <div className="rec-hero-header">
          <div className="rec-hero-title-wrap">
            <h2 className="rec-hero-title">🎯 RECOMMENDATIONS REGISTRY</h2>
            <span className="rec-hero-subtitle">
              Unified Recommendation Tracker across PHA Worksheet, LOPA &amp; BowTie Analysis
            </span>
          </div>

          <span className="editable-indicator-badge">✏️ Highlighted fields are editable</span>
        </div>

        <div className="rec-tabs-bar">
          <div className="rec-source-tabs">
            {[
              { id: 'PHA', cls: 'tab-pha', icon: '📋', title: 'PHA', sub: 'HAZOP / Worksheet', count: uniqueRecommendations.length },
              { id: 'LOPA', cls: 'tab-lopa', icon: '🛡️', title: 'LOPA', sub: 'IPLs & Target SIL', count: lopaRecommendations.length },
              { id: 'BOWTIE', cls: 'tab-bowtie', icon: '🎀', title: 'BOWTIE', sub: 'Barrier Controls', count: bowtieRecommendations.length }
            ].map(tab => {
              const isActive = activeSourceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`rec-source-tab ${tab.cls} ${isActive ? 'active' : ''}`}
                  onClick={() => { setActiveSourceTab(tab.id); setCurrentPage(1); }}
                >
                  <div className="rec-tab-left">
                    <span className="rec-tab-icon">{tab.icon}</span>
                    <div className="rec-tab-text">
                      <span className="rec-tab-title">{tab.title}</span>
                      <span className="rec-tab-sub">{tab.sub}</span>
                    </div>
                  </div>
                  <span className="rec-tab-count">{tab.count}</span>
                </button>
              );
            })}
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div className="rec-kpi-pill">
              <span>📌 Total Study Recs:</span>
              <strong style={{ color: '#0f172a' }}>
                {uniqueRecommendations.length + lopaRecommendations.length + bowtieRecommendations.length}
              </strong>
            </div>
            {activeSourceTab === 'BOWTIE' && (
              <div className="rec-kpi-pill">
                <span>🟢 Closed / Open:</span>
                <strong>
                  {bowtieRecommendations.filter(b => b.status === 'Closed').length} / {bowtieRecommendations.filter(b => b.status !== 'Closed').length}
                </strong>
              </div>
            )}
          </div>
        </div>

        <div className="rec-toolbar">
          <div className="rec-toolbar-left">
            <input 
              type="text" 
              className="registry-search-input" 
              placeholder={`🔍 Search ${activeSourceTab} recommendations, node, #...`}
              value={searchTerm} 
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} 
            />
            {activeSourceTab !== 'BOWTIE' && nodes.length > 0 && (
              <select
                className="rec-node-filter-select"
                value={selectedNodeFilter}
                onChange={(e) => { setSelectedNodeFilter(e.target.value); setCurrentPage(1); }}
                title="Filter by Node"
              >
                <option value="ALL">All Nodes ({nodes.length})</option>
                {nodes.map((n, idx) => (
                  <option key={n._id} value={n._id}>
                    {idx + 1}. {n.description || `Node ${idx + 1}`}
                  </option>
                ))}
              </select>
            )}
            {canEdit && (
              <ManualSaveButton
                saveState={saveState}
                dirtyCount={dirtyCount}
                lastSavedAt={lastSavedAt}
                saveError={saveError}
                onSave={handleManualSave}
              />
            )}
          </div>

          <div className="rec-toolbar-right">
            {canEdit && activeSourceTab === 'PHA' && (
              <button className="btn-manage-columns" onClick={() => setIsManageColumnsOpen(true)}>
                <span className="icon">◫</span> MANAGE COLUMNS
              </button>
            )}
            {canEdit && activeSourceTab === 'PHA' && (
              <button 
                className="btn-manage-columns" 
                onClick={handleUndo} 
                disabled={undoStack.length === 0}
                title={undoStack.length > 0 ? `Undo ${undoStack[undoStack.length - 1].description}` : 'Undo'}
                style={{ 
                  backgroundColor: undoStack.length > 0 ? '#2563eb' : '#64748b', 
                  color: '#ffffff', 
                  border: 'none',
                  opacity: undoStack.length > 0 ? 1 : 0.55
                }}
              >
                ↩️ UNDO {undoStack.length > 0 ? `(${undoStack.length})` : ''}
              </button>
            )}
            <button 
              className="btn-manage-columns" 
              onClick={exportToExcel}
              style={{ backgroundColor: '#10b981', color: '#ffffff', border: 'none' }}
              title="Export Active Tab Recommendations to Excel"
            >
              📥 EXPORT EXCEL
            </button>
            <button 
              className="btn-manage-columns" 
              onClick={exportToPDF}
              style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none' }}
              title="Export Active Tab Recommendations to Formatted PDF"
            >
              📥 EXPORT PDF
            </button>
            <button 
              className="btn-manage-columns" 
              onClick={exportToCSV}
              style={{ backgroundColor: '#0284c7', color: '#ffffff', border: 'none' }}
              title="Export Active Tab Recommendations to CSV"
            >
              📥 EXPORT CSV
            </button>
          </div>
        </div>

        <div className="dynamic-table-wrapper">
          {activeSourceTab === 'PHA' && (
          <table className="dynamic-table rec-table">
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
                <th rowSpan={2} className="col-custom" style={{width: '210px'}}>REMARKS</th>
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
                      <tr className="rec-node-banner">
                        <td colSpan={(scenarios.some(s => !!s.isBowtie || !!s.additionalProtectionType) ? 14 : 13) + columns.length}>
                          📁 NODE: {sc.nodeId?.description || 'General Node'}
                        </td>
                      </tr>
                    )}
                    <tr id={`rec-row-${sc._id}`}>
                      <td style={{textAlign:'center', verticalAlign:'middle'}}>
                        <span className="rec-id-badge pha">{recNo}</span>
                      </td>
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
                      <td className="col-custom">
                        <AutoResizeTextarea disabled={!canEdit} dataGramm="false" spellCheck={true}
                          value={sc.remarks || ''}
                          onChange={(e) => handleCellChange(sc._id, 'remarks', e.target.value)}
                          onBlur={(e) => handleBlur(sc._id, 'remarks', e.target.value)}
                          placeholder="Add remarks..."
                          minHeight={36}
                        />
                      </td>
                      <td style={{textAlign: 'center', whiteSpace: 'nowrap', verticalAlign: 'middle'}}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <button
                            type="button"
                            className="rec-action-btn view"
                            title="Go to PHA Worksheet"
                            onClick={() => {
                              if (sc.nodeId?._id) localStorage.setItem('targetNodeId', sc.nodeId._id);
                              if (sc._id) localStorage.setItem('targetScenarioId', sc._id);
                              onNavigate('pha-worksheets');
                            }}
                          >
                            ↗ View
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              className="rec-action-btn delete"
                              title="Delete Recommendation"
                              onClick={() => handleDeleteRecommendation(sc)}
                            >
                              🗑️
                            </button>
                          )}
                        </div>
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
          )}

          {activeSourceTab === 'LOPA' && (
          <table className="dynamic-table rec-table">
            <thead>
              <tr>
                <th style={{ width: '65px', textAlign: 'center' }}>#</th>
                <th className="col-node">NODE</th>
                <th className="col-cons">SCENARIO / CONSEQUENCE</th>
                <th className="col-cause">INITIATING EVENT</th>
                <th className="col-rec">LOPA RECOMMENDATION / PROPOSED SIF</th>
                <th style={{ width: '95px', textAlign: 'center' }}>REC CREDIT / PFD</th>
                <th style={{ width: '90px', textAlign: 'center' }}>TARGET SIL</th>
                <th style={{ width: '95px', textAlign: 'center' }}>RESIDUAL SIL</th>
                <th className="col-custom" style={{ width: '210px' }}>REMARKS</th>
                <th style={{ width: '90px', textAlign: 'center' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {!loading && paginatedLopaRecommendations.length === 0 && (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                    No LOPA recommendations found. Add recommendations in the <strong>LOPA Worksheet</strong> and they will appear here automatically.
                  </td>
                </tr>
              )}
              {!loading && paginatedLopaRecommendations.map((item) => (
                <tr key={item.key}>
                  <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                    <span className="rec-id-badge lopa">{item.recNo}</span>
                  </td>
                  <td className="col-node">{item.nodeName}</td>
                  <td className="col-cons">
                    {item.consequencesImmediate || item.consequencesUltimate ? (
                      <div className="rec-lopa-cons-stack">
                        {item.consequencesImmediate && (
                          <div className="rec-lopa-cons-card immediate">
                            <span className="rec-lopa-cons-label">⚡ Immediate</span>
                            <span>{item.consequencesImmediate}</span>
                          </div>
                        )}
                        {item.consequencesUltimate && (
                          <div className="rec-lopa-cons-card ultimate">
                            <span className="rec-lopa-cons-label">🔥 Ultimate</span>
                            <span>{item.consequencesUltimate}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      item.scenarioText
                    )}
                  </td>
                  <td className="col-cause">{item.ieText}</td>
                  <td className="col-rec">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      value={item.description}
                      onChange={(e) => handleLopaRecChange(item.scenarioId, item.recIdx, 'description', e.target.value)}
                      onBlur={() => handleLopaRecBlur(item.scenarioId)}
                      minHeight={36}
                    />
                  </td>
                  <td>
                    <input
                      disabled={!canEdit}
                      type="number"
                      step="any"
                      style={{ textAlign: 'center' }}
                      value={item.credit}
                      onChange={(e) => handleLopaRecChange(item.scenarioId, item.recIdx, 'credit', e.target.value)}
                      onBlur={() => handleLopaRecBlur(item.scenarioId)}
                    />
                  </td>
                  <td style={{ textAlign: 'center', fontWeight: '700' }}>{item.requiredSil || '-'}</td>
                  <td style={{ textAlign: 'center', fontWeight: '700', color: '#047857' }}>{item.residualSil || '-'}</td>
                  <td className="col-custom">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      placeholder="Add remarks..."
                      value={item.remarks}
                      onChange={(e) => handleLopaRecChange(item.scenarioId, item.recIdx, 'remarks', e.target.value, true)}
                      onBlur={() => handleLopaRecBlur(item.scenarioId)}
                      minHeight={36}
                    />
                  </td>
                  <td style={{ textAlign: 'center', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <button
                        type="button"
                        className="rec-action-btn view"
                        title="Open LOPA Worksheet"
                        onClick={() => onNavigate('lopa')}
                      >
                        ↗ View
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          className="rec-action-btn delete"
                          title="Delete LOPA Recommendation"
                          onClick={() => handleDeleteLopaRecommendation(item)}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )}

          {activeSourceTab === 'BOWTIE' && (
          <table className="dynamic-table rec-table">
            <thead>
              <tr>
                <th style={{ width: '65px', textAlign: 'center' }}>#</th>
                <th style={{ width: '85px', textAlign: 'center' }}>BARRIER NO</th>
                <th className="col-node">TOP EVENT / SECTION</th>
                <th style={{ width: '115px', textAlign: 'center' }}>TYPE</th>
                <th className="col-safe">BARRIER</th>
                <th className="col-rec">RECOMMENDATION STATEMENT</th>
                <th style={{ width: '140px' }}>ACTION BY</th>
                <th style={{ width: '130px' }}>TARGET DATE</th>
                <th style={{ width: '115px' }}>STATUS</th>
                <th className="col-custom" style={{ width: '200px' }}>REMARKS</th>
                <th style={{ width: '90px', textAlign: 'center' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {!loading && paginatedBowtieRecommendations.length === 0 && (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                    No BowTie recommendations found. Add recommendations to barriers in <strong>BowTie Analysis</strong> and they will appear here automatically.
                  </td>
                </tr>
              )}
              {!loading && paginatedBowtieRecommendations.map((item) => (
                <tr key={item.key}>
                  <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                    <span className="rec-id-badge bowtie">{item.recNo}</span>
                  </td>
                  <td style={{ textAlign: 'center', fontWeight: '700' }}>{item.barrierNo}</td>
                  <td className="col-node">
                    <div style={{ fontWeight: 700 }}>{item.eventName}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>{item.section}</div>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{
                      padding: '2px 7px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: '700',
                      background: item.barrierType.startsWith('Preventive') ? '#dbeafe' : '#ede9fe',
                      color: item.barrierType.startsWith('Preventive') ? '#1d4ed8' : '#6d28d9'
                    }}>
                      {item.barrierType}
                    </span>
                  </td>
                  <td className="col-safe">
                    <div>{item.barrierDesc || '-'}</div>
                    {item.branchName && <div style={{ fontSize: '11px', color: '#64748b' }}>{item.branchName}</div>}
                  </td>
                  <td className="col-rec">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      value={item.recommendation}
                      onChange={(e) => handleBowtieRecChange(item.bowtieId, item.barrierId, 'recommendation', e.target.value)}
                      onBlur={() => handleBowtieRecBlur(item.bowtieId, item.barrierId)}
                      minHeight={36}
                    />
                  </td>
                  <td>
                    <input
                      disabled={!canEdit}
                      type="text"
                      placeholder="Action by..."
                      value={item.action_by}
                      onChange={(e) => handleBowtieRecChange(item.bowtieId, item.barrierId, 'action_by', e.target.value)}
                      onBlur={() => handleBowtieRecBlur(item.bowtieId, item.barrierId)}
                    />
                  </td>
                  <td>
                    <input
                      disabled={!canEdit}
                      type="date"
                      value={item.target_completion}
                      onChange={(e) => handleBowtieRecChange(item.bowtieId, item.barrierId, 'target_completion', e.target.value)}
                      onBlur={() => handleBowtieRecBlur(item.bowtieId, item.barrierId)}
                    />
                  </td>
                  <td>
                    <select
                      disabled={!canEdit}
                      value={item.status}
                      onChange={(e) => {
                        handleBowtieRecChange(item.bowtieId, item.barrierId, 'status', e.target.value);
                        handleBowtieRecBlur(item.bowtieId, item.barrierId);
                      }}
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </td>
                  <td className="col-custom">
                    <AutoResizeTextarea
                      disabled={!canEdit}
                      dataGramm="false"
                      spellCheck={true}
                      placeholder="Add remarks..."
                      value={item.remark}
                      onChange={(e) => handleBowtieRecChange(item.bowtieId, item.barrierId, 'remark', e.target.value)}
                      onBlur={() => handleBowtieRecBlur(item.bowtieId, item.barrierId)}
                      minHeight={36}
                    />
                  </td>
                  <td style={{ textAlign: 'center', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <button
                        type="button"
                        className="rec-action-btn view"
                        title="Open BowTie Analysis"
                        onClick={() => {
                          if (item.consequenceGroupId) {
                            localStorage.setItem('bowtie_focus_consequence_group', item.consequenceGroupId);
                          }
                          onNavigate('bowtie');
                        }}
                      >
                        ↗ View
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          className="rec-action-btn delete"
                          title="Clear BowTie Recommendation"
                          onClick={() => handleDeleteBowtieRecommendation(item)}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
        </div>

        {/* Pagination Controls */}
        {activeItemsList.length > 0 && (
          <div className="registry-pagination-bar">
            <div className="registry-pagination-info">
              <span>
                Showing {pageSize === 'all' ? 1 : Math.min((currentPage - 1) * pageSize + 1, activeItemsList.length)} to {pageSize === 'all' ? activeItemsList.length : Math.min(currentPage * pageSize, activeItemsList.length)} of {activeItemsList.length} {activeSourceTab} recommendations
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
