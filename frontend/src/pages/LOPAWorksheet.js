import React, { useState, useEffect, useMemo, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import TolerabilityMatrixModal, { getTolerabilityMatrix } from '../components/TolerabilityMatrixModal';
import LopaHelpModal from '../components/LopaHelpModal';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import { getApiUrl } from '../utils/apiConfig';
import {
  getLopaMapping,
  getScenarioText,
  getInitiatingEventText,
  getIplText,
  getSeverityValue,
  findFieldLabel
} from '../utils/lopaMapping';
import { sortStudyScenarios, buildStudySafeguardRegistry, buildLopaRecommendationRegistry } from '../utils/recommendationUtils';
import { buildBowTieNumberMaps } from '../utils/bowtieNumbering';
import './DynamicRegistry.css';
import './LOPAWorksheet.css';

const API_BASE = getApiUrl();

const DEFAULT_LOPA_COL_WIDTHS = {
  sn: 74,
  node: 165,
  scenario: 250,
  ie: 230,
  ief: 110,
  sev: 85,
  poi: 88,
  time: 98,
  occ: 98,
  iplno: 105,
  ipl: 290,
  iplcredit: 100,
  mef: 115,
  rtf: 110,
  rrf: 92,
  sil: 98,
  rec: 270,
  reccredit: 98,
  fmf: 115,
  rectol: 105,
  recrrf: 95,
  recsil: 105,
  remarks: 220
};

const MIN_LOPA_COL_WIDTHS = {
  sn: 55,
  node: 100,
  scenario: 140,
  ie: 140,
  ief: 75,
  sev: 65,
  poi: 68,
  time: 72,
  occ: 72,
  iplno: 75,
  ipl: 160,
  iplcredit: 75,
  mef: 85,
  rtf: 80,
  rrf: 70,
  sil: 75,
  rec: 160,
  reccredit: 75,
  fmf: 85,
  rectol: 80,
  recrrf: 70,
  recsil: 75,
  remarks: 120
};

const LOPA_COL_VAR_MAP = {
  sn: '--lopa-w-sn',
  node: '--lopa-w-node',
  scenario: '--lopa-w-scenario',
  ie: '--lopa-w-ie',
  ief: '--lopa-w-ief',
  sev: '--lopa-w-sev',
  poi: '--lopa-w-poi',
  time: '--lopa-w-time',
  occ: '--lopa-w-occ',
  iplno: '--lopa-w-iplno',
  ipl: '--lopa-w-ipl',
  iplcredit: '--lopa-w-iplcredit',
  mef: '--lopa-w-mef',
  rtf: '--lopa-w-rtf',
  rrf: '--lopa-w-rrf',
  sil: '--lopa-w-sil',
  rec: '--lopa-w-rec',
  reccredit: '--lopa-w-reccredit',
  fmf: '--lopa-w-fmf',
  rectol: '--lopa-w-rectol',
  recrrf: '--lopa-w-recrrf',
  recsil: '--lopa-w-recsil',
  remarks: '--lopa-w-remarks'
};

const formatFreq = (num) => {
  const n = Number(num);
  if (!isFinite(n)) return '0';
  if (n === 0) return '0';
  if (Math.abs(n) < 0.0001 || Math.abs(n) >= 100000) {
    return n.toExponential(2);
  }
  return parseFloat(n.toFixed(6)).toString();
};

const LOPAWorksheet = ({ study, onBack, onNavigate, theme, toggleTheme, canEdit }) => {
  const [scenarios, setScenarios] = useState([]);
  const [allStudyScenarios, setAllStudyScenarios] = useState([]);
  const [studyBowties, setStudyBowties] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [columns, setColumns] = useState([]);
  const [isManageColumnsOpen, setIsManageColumnsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedNodeFilter, setSelectedNodeFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [lopaMapping, setLopaMapping] = useState(() => getLopaMapping());
  const [isTolerabilityModalOpen, setIsTolerabilityModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchPickerState, setFetchPickerState] = useState(null); // { scenarioId, iplIndex, mode: 'replace' | 'add' }
  const [fetchSearch, setFetchSearch] = useState('');
  const [fetchSourceTab, setFetchSourceTab] = useState('safeguards'); // 'safeguards' | 'bowtie'
  const [studyCriteria, setStudyCriteria] = useState(null);
  const [tolerabilityMatrix, setTolerabilityMatrix] = useState(() => {
    return getTolerabilityMatrix(study._id, null);
  });
  const [columnPreset, setColumnPreset] = useState(() => {
    const stored = localStorage.getItem('lopa_column_preset');
    return (stored === 'advanced' || stored === 'haz360') ? 'advanced' : 'standard';
  });
  const [fontSize, setFontSize] = useState(() => {
    const saved = parseFloat(localStorage.getItem('lopa_font_size'));
    return !isNaN(saved) && saved >= 10 && saved <= 16 ? saved : 12.5;
  });

  const handleFontSizeChange = (delta) => {
    setFontSize(prev => {
      const next = Math.max(10.5, Math.min(15.5, Number((prev + delta).toFixed(1))));
      localStorage.setItem('lopa_font_size', String(next));
      return next;
    });
  };

  const [columnWidths, setColumnWidths] = useState(() => {
    try {
      const saved = localStorage.getItem('lopa_worksheet_col_widths');
      if (saved) {
        return { ...DEFAULT_LOPA_COL_WIDTHS, ...JSON.parse(saved) };
      }
    } catch (err) {
      console.error('Failed to load LOPA column widths', err);
    }
    return DEFAULT_LOPA_COL_WIDTHS;
  });

  const scenariosRef = useRef([]);
  const tableRef = useRef(null);
  const columnWidthsRef = useRef(columnWidths);

  useEffect(() => {
    scenariosRef.current = scenarios;
  }, [scenarios]);

  useEffect(() => {
    columnWidthsRef.current = columnWidths;
  }, [columnWidths]);

  const {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    trackAutoSave,
    handleManualSave
  } = useManualSave({ enabled: !!canEdit });

  const handlePresetChange = (preset) => {
    setColumnPreset(preset);
    localStorage.setItem('lopa_column_preset', preset);
  };

  const isAdvanced = columnPreset === 'advanced' || columnPreset === 'haz360';

  const handleResizeStart = (e, colKey) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = columnWidthsRef.current[colKey] || DEFAULT_LOPA_COL_WIDTHS[colKey] || 150;
    const minWidth = MIN_LOPA_COL_WIDTHS[colKey] || 60;
    const cssVarName = LOPA_COL_VAR_MAP[colKey];
    let latestWidth = startWidth;

    document.body.classList.add('resizing-columns');

    const onMouseMove = (moveEvent) => {
      const delta = moveEvent.clientX - startX;
      const newWidth = Math.max(minWidth, Math.min(1200, Math.round(startWidth + delta)));
      latestWidth = newWidth;
      if (tableRef.current && cssVarName) {
        tableRef.current.style.setProperty(cssVarName, `${newWidth}px`);
      }
    };

    const onMouseUp = () => {
      document.body.classList.remove('resizing-columns');
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);

      setColumnWidths(prev => {
        const next = { ...prev, [colKey]: latestWidth };
        try {
          localStorage.setItem('lopa_worksheet_col_widths', JSON.stringify(next));
        } catch (err) {
          console.error('Failed to save LOPA col widths', err);
        }
        return next;
      });
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleResizeTouchStart = (e, colKey) => {
    if (!e.touches || e.touches.length === 0) return;
    e.stopPropagation();

    const startX = e.touches[0].clientX;
    const startWidth = columnWidthsRef.current[colKey] || DEFAULT_LOPA_COL_WIDTHS[colKey] || 150;
    const minWidth = MIN_LOPA_COL_WIDTHS[colKey] || 60;
    const cssVarName = LOPA_COL_VAR_MAP[colKey];
    let latestWidth = startWidth;

    document.body.classList.add('resizing-columns');

    const onTouchMove = (moveEvent) => {
      if (!moveEvent.touches || moveEvent.touches.length === 0) return;
      const delta = moveEvent.touches[0].clientX - startX;
      const newWidth = Math.max(minWidth, Math.min(1200, Math.round(startWidth + delta)));
      latestWidth = newWidth;
      if (tableRef.current && cssVarName) {
        tableRef.current.style.setProperty(cssVarName, `${newWidth}px`);
      }
    };

    const onTouchEnd = () => {
      document.body.classList.remove('resizing-columns');
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);

      setColumnWidths(prev => {
        const next = { ...prev, [colKey]: latestWidth };
        try {
          localStorage.setItem('lopa_worksheet_col_widths', JSON.stringify(next));
        } catch (err) {
          console.error('Failed to save LOPA col widths', err);
        }
        return next;
      });
    };

    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
  };

  const handleResetAllColWidths = () => {
    Object.entries(DEFAULT_LOPA_COL_WIDTHS).forEach(([colKey, defaultW]) => {
      const cssVarName = LOPA_COL_VAR_MAP[colKey];
      if (tableRef.current && cssVarName) {
        tableRef.current.style.setProperty(cssVarName, `${defaultW}px`);
      }
    });
    setColumnWidths(DEFAULT_LOPA_COL_WIDTHS);
    try {
      localStorage.removeItem('lopa_worksheet_col_widths');
    } catch (err) {
      console.error(err);
    }
  };

  const renderColResizer = (colKey) => (
    <span
      className="lopa-col-resizer"
      onMouseDown={(e) => handleResizeStart(e, colKey)}
      onTouchStart={(e) => handleResizeTouchStart(e, colKey)}
      onClick={(e) => e.stopPropagation()}
      title="Drag to resize column width"
    />
  );

  const tableColStyles = useMemo(() => {
    const styles = { '--lopa-font-size': `${fontSize}px` };
    Object.entries(LOPA_COL_VAR_MAP).forEach(([key, varName]) => {
      styles[varName] = `${columnWidths[key] || DEFAULT_LOPA_COL_WIDTHS[key]}px`;
    });
    return styles;
  }, [columnWidths, fontSize]);

  const getSuggestedSIL = (rrfVal) => {
    const r = parseFloat(rrfVal);
    if (!r || r <= 1) return '';
    if (r < 10) return '<1';
    if (r >= 10 && r < 100) return '1';
    if (r >= 100 && r < 1000) return '2';
    if (r >= 1000 && r < 10000) return '3';
    return '4';
  };

  const getRtfForSeverity = (sev) => {
    if (!sev && sev !== 0) return '';
    const num = parseInt(sev.toString().replace(/\D/g, ''), 10);
    if (isNaN(num)) return '';
    const match = tolerabilityMatrix.find(m => m.level === num);
    return match ? match.rtf : '';
  };

  const handleBatchApplyRtf = async (updatedMatrix) => {
    setTolerabilityMatrix(updatedMatrix);
    const updatedScenarios = scenarios.map(sc => {
      const sev = getSeverityValue(sc, lopaMapping);
      const num = parseInt((sev || '').toString().replace(/\D/g, ''), 10);
      const match = updatedMatrix.find(m => m.level === num);
      if (match && match.rtf && !sc.lopaData?.tolerance) {
        return {
          ...sc,
          lopaData: {
            ...sc.lopaData,
            tolerance: match.rtf
          }
        };
      }
      return sc;
    });
    scenariosRef.current = updatedScenarios;
    setScenarios(updatedScenarios);

    try {
      for (const sc of updatedScenarios) {
        if (sc.lopaData?.tolerance) {
          await trackAutoSave(`lopa:${sc._id}`, () => saveLopaById(sc._id));
        }
      }
    } catch (err) {
      console.error('Failed to batch save tolerance RTF:', err);
    }
  };

  useEffect(() => {
    const handleMappingChange = () => {
      setLopaMapping(getLopaMapping());
    };
    window.addEventListener('pha_lopa_mapping_changed', handleMappingChange);
    return () => {
      window.removeEventListener('pha_lopa_mapping_changed', handleMappingChange);
    };
  }, []);

  useEffect(() => {
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study._id]);

  const handleRefreshLopa = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      if (canEdit) {
        const saveResult = await handleManualSave();
        if (saveResult && saveResult.ok === false) {
          const msg = saveResult.error ? `\n\nReason: ${saveResult.error}` : '';
          const proceed = window.confirm(
            `⚠️ Some unsaved LOPA changes could not be saved before refreshing.${msg}\n\nClick "OK" to refresh anyway (unsaved edits may be lost), or "Cancel" to stay.`
          );
          if (!proceed) return;
        }
      }
      await fetchData();
    } finally {
      setIsRefreshing(false);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };

      const [colRes, scRes, allScRes, nodeRes, critRes, btRes] = await Promise.all([
        fetch(`${API_BASE}/api/columns/${study._id}/lopa`, { headers }),
        fetch(`${API_BASE}/api/scenarios/${study._id}?isLopa=true`, { headers }),
        fetch(`${API_BASE}/api/scenarios/${study._id}?summary=true`, { headers }),
        fetch(`${API_BASE}/api/nodes/${study._id}`, { headers }),
        fetch(`${API_BASE}/api/risk-criteria/${study._id}`, { headers }),
        fetch(`${API_BASE}/api/bowtie/study/${study._id}`, { headers }).catch(() => null)
      ]);

      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      if (allScRes.ok) {
        setAllStudyScenarios(await allScRes.json());
      }

      if (btRes && btRes.ok) {
        setStudyBowties(await btRes.json());
      }

      if (scRes.ok) {
        let scData = await scRes.json();
        scData = scData.filter(sc => sc.isLopa === true || sc.isLopa === 'true');
        const currentMapping = getLopaMapping();

        scData = scData.map(sc => {
          const initialIplDesc = getIplText(sc, currentMapping) || '';
          const defaultLopa = {
            freqOfInitiatingEvent: '',
            severity: '',
            cmPfd: 1,
            cmTimeAtRisk: 1,
            cmOccupancy: 1,
            tolerance: '',
            requiredSil: '',
            recommendationRequiredSil: '',
            iplCredit: 1,
            ipls: [{ no: '', description: initialIplDesc, credit: 1, source: 'pha' }],
            recommendations: [],
            remarks: ''
          };

          if (!sc.lopaData) {
            sc.lopaData = defaultLopa;
            if (currentMapping.transferRecommendations !== false && sc.additionalProtection) {
              sc.lopaData.recommendations.push({ description: sc.additionalProtection, credit: 1 });
            }
          } else {
            if (!Array.isArray(sc.lopaData.recommendations)) sc.lopaData.recommendations = [];
            if (sc.lopaData.iplCredit === undefined) sc.lopaData.iplCredit = 1;
            if (!Array.isArray(sc.lopaData.ipls) || sc.lopaData.ipls.length === 0) {
              sc.lopaData.ipls = [{
                no: sc.lopaData.iplNo || '',
                description: initialIplDesc,
                credit: sc.lopaData.iplCredit ?? 1,
                source: 'pha'
              }];
            } else {
              sc.lopaData.ipls = sc.lopaData.ipls.map(item => ({
                no: item.no || '',
                description: item.description !== undefined ? item.description : '',
                credit: item.credit !== undefined && item.credit !== '' ? item.credit : 1,
                source: item.source || 'manual'
              }));
            }
            if (sc.lopaData.remarks === undefined) sc.lopaData.remarks = '';
          }
          return sc;
        });
        scenariosRef.current = scData;
        setScenarios(scData);
      }

      if (nodeRes.ok) setNodes(await nodeRes.json());

      if (critRes.ok) {
        const critData = await critRes.json();
        setStudyCriteria(critData);
        setTolerabilityMatrix(getTolerabilityMatrix(study._id, critData));
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const getScenarioIpls = (sc) => {
    if (Array.isArray(sc.lopaData?.ipls) && sc.lopaData.ipls.length > 0) {
      return sc.lopaData.ipls;
    }
    return [{
      no: sc.lopaData?.iplNo || '',
      description: getIplText(sc, lopaMapping) || '',
      credit: sc.lopaData?.iplCredit ?? 1
    }];
  };

  const computeIplsCreditProduct = (iplList) => {
    return (iplList || []).reduce((prod, item) => prod * (parseFloat(item.credit) || 1), 1);
  };

  const saveLopaById = (scId) => {
    const sc = scenariosRef.current.find(s => s._id === scId);
    if (!sc) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/scenarios/${scId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ lopaData: sc.lopaData })
    });
  };

  const handleLopaChange = (id, field, value, saveImmediately = false) => {
    const applyUpdate = (prev) => prev.map(sc => {
      if (sc._id === id) {
        return {
          ...sc,
          lopaData: {
            ...sc.lopaData,
            [field]: value
          }
        };
      }
      return sc;
    });
    scenariosRef.current = applyUpdate(scenariosRef.current || []);
    setScenarios(applyUpdate);
    markDirty(`lopa:${id}`, () => saveLopaById(id));
    if (saveImmediately) {
      trackAutoSave(`lopa:${id}`, () => saveLopaById(id)).catch(() => {});
    }
  };

  const handleArrayChange = (id, arrayName, index, field, value) => {
    const applyUpdate = (prev) => prev.map(sc => {
      if (sc._id === id) {
        const baseList = arrayName === 'ipls' ? getScenarioIpls(sc) : (sc.lopaData[arrayName] || []);
        const newArray = [...baseList];
        newArray[index] = { ...newArray[index], [field]: value };
        const nextLopaData = {
          ...sc.lopaData,
          [arrayName]: newArray
        };
        if (arrayName === 'ipls') {
          nextLopaData.iplCredit = computeIplsCreditProduct(newArray);
        }
        return {
          ...sc,
          lopaData: nextLopaData
        };
      }
      return sc;
    });
    scenariosRef.current = applyUpdate(scenariosRef.current || []);
    setScenarios(applyUpdate);
    markDirty(`lopa:${id}`, () => saveLopaById(id));
  };

  const addArrayItem = (id, arrayName, isIpl = false, initialItem = null) => {
    const applyUpdate = (prev) => prev.map(sc => {
      if (sc._id === id) {
        const baseList = arrayName === 'ipls' ? getScenarioIpls(sc) : (sc.lopaData[arrayName] || []);
        const newArray = [...baseList];
        const newItem = initialItem || (isIpl ? { no: '', description: '', credit: 1, source: 'manual' } : { description: '', credit: 1 });
        newArray.push(newItem);
        const nextLopaData = { ...sc.lopaData, [arrayName]: newArray };
        if (arrayName === 'ipls') {
          nextLopaData.iplCredit = computeIplsCreditProduct(newArray);
        }
        return { ...sc, lopaData: nextLopaData };
      }
      return sc;
    });
    scenariosRef.current = applyUpdate(scenariosRef.current || []);
    setScenarios(applyUpdate);
    markDirty(`lopa:${id}`, () => saveLopaById(id));
    trackAutoSave(`lopa:${id}`, () => saveLopaById(id)).catch(() => {});
  };

  const removeArrayItem = (id, arrayName, index) => {
    const applyUpdate = (prev) => prev.map(sc => {
      if (sc._id === id) {
        const baseList = arrayName === 'ipls' ? getScenarioIpls(sc) : (sc.lopaData[arrayName] || []);
        const newArray = [...baseList];
        newArray.splice(index, 1);
        const nextLopaData = { ...sc.lopaData, [arrayName]: newArray };
        if (arrayName === 'ipls') {
          nextLopaData.iplCredit = computeIplsCreditProduct(newArray);
        }
        return { ...sc, lopaData: nextLopaData };
      }
      return sc;
    });
    scenariosRef.current = applyUpdate(scenariosRef.current || []);
    setScenarios(applyUpdate);
    markDirty(`lopa:${id}`, () => saveLopaById(id));
    trackAutoSave(`lopa:${id}`, () => saveLopaById(id)).catch(() => {});
  };

  const applyFetchedIpl = (scenarioId, iplIndex, mode, description, tagNo = '') => {
    const applyUpdate = (prev) => prev.map(sc => {
      if (sc._id === scenarioId) {
        const currentIpls = [...getScenarioIpls(sc)];
        if (mode === 'add') {
          currentIpls.push({
            no: tagNo || '',
            description,
            credit: 0.1,
            source: 'fetched'
          });
        } else {
          const targetIdx = typeof iplIndex === 'number' ? iplIndex : 0;
          currentIpls[targetIdx] = {
            ...(currentIpls[targetIdx] || { credit: 1 }),
            no: currentIpls[targetIdx]?.no || tagNo || '',
            description,
            source: 'fetched'
          };
        }
        return {
          ...sc,
          lopaData: {
            ...sc.lopaData,
            ipls: currentIpls,
            iplCredit: computeIplsCreditProduct(currentIpls)
          }
        };
      }
      return sc;
    });

    scenariosRef.current = applyUpdate(scenariosRef.current || []);
    setScenarios(applyUpdate);
    markDirty(`lopa:${scenarioId}`, () => saveLopaById(scenarioId));
    trackAutoSave(`lopa:${scenarioId}`, () => saveLopaById(scenarioId)).catch(() => {});
    setFetchPickerState(null);
  };

  const handleBlur = async (id) => {
    const sc = scenariosRef.current.find(s => s._id === id);
    if (!sc) return;
    try {
      await trackAutoSave(`lopa:${id}`, () => saveLopaById(id));
    } catch (e) {
      console.error('Failed to save LOPA data:', e);
    }
  };

  const nodeMap = useMemo(() => {
    const map = new Map();
    nodes.forEach((n, i) => map.set(n._id, i + 1));
    return map;
  }, [nodes]);

  // Unique Safeguards registry across entire study for IPL Fetch picker
  const fetchableSafeguards = useMemo(() => {
    const sorted = sortStudyScenarios(allStudyScenarios, nodes);
    const { uniqueSafeguards } = buildStudySafeguardRegistry(sorted);
    return uniqueSafeguards.map(sg => ({
      id: sg._id,
      uniqueNo: sg.displaySafeNo,
      description: sg.presentProtection,
      type: sg.safeguardType || '',
      nodeName: sg.nodeNames.join(', ')
    }));
  }, [allStudyScenarios, nodes]);

  // Unique BowTie Barriers across study for IPL Fetch picker
  const fetchableBowtieBarriers = useMemo(() => {
    const items = [];
    (studyBowties || []).forEach(bt => {
      const { byBarrierId } = buildBowTieNumberMaps(bt.barriers || []);
      (bt.barriers || []).forEach(b => {
        const desc = (b.pb && b.pb.length > 0) ? b.pb.join(', ') : '';
        if (!desc.trim()) return;
        const numInfo = byBarrierId.get(String(b._id));
        items.push({
          id: b._id,
          uniqueNo: numInfo?.barrierNo || (b.barrier_type === 'cause' ? 'PB' : 'MB'),
          description: desc,
          tagNo: (b.pb_tag_no && b.pb_tag_no.length > 0) ? b.pb_tag_no.join(', ') : '',
          eventName: bt.eventName || '',
          barrierType: b.barrier_type === 'cause' ? 'Preventive' : 'Mitigative'
        });
      });
    });
    return items;
  }, [studyBowties]);

  // Compute deterministic study-wide unique IPL numbers across ALL LOPA scenarios
  const globalIplNumbersMap = useMemo(() => {
    const sortedAll = [...scenarios].sort((a, b) => {
      const n1 = a.nodeId?._id || '';
      const n2 = b.nodeId?._id || '';
      if (n1 !== n2) return n1.localeCompare(n2);
      const d1 = a.deviationId?._id || '';
      const d2 = b.deviationId?._id || '';
      if (d1 !== d2) return d1.localeCompare(d2);
      const c1 = a.causeId?._id || '';
      const c2 = b.causeId?._id || '';
      if (c1 !== c2) return c1.localeCompare(c2);
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    const map = new Map(); // `${sc._id}:${idx}` -> 'IPL-1'
    let counter = 1;
    sortedAll.forEach(sc => {
      const list = getScenarioIpls(sc);
      list.forEach((item, idx) => {
        map.set(`${sc._id}:${idx}`, `IPL-${counter++}`);
      });
    });
    return map;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenarios, lopaMapping]);

  // Deterministic study-wide unique LOPA recommendation numbers (LR1, LR2...) matching Recommendations Registry
  const { lopaRecNumberMap } = useMemo(() => {
    return buildLopaRecommendationRegistry(scenarios, nodes);
  }, [scenarios, nodes]);

  // Group scenarios into Consequences, then individual scenarios & IPL sub-rows
  const formattedScenarios = useMemo(() => {
    let sortedList = [...scenarios];
    if (selectedNodeFilter !== 'ALL') {
      sortedList = sortedList.filter(s => (s.nodeId?._id || s.nodeId) === selectedNodeFilter);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      sortedList = sortedList.filter(s => {
        const scText = getScenarioText(s, lopaMapping).toLowerCase();
        const immText = (s.consequencesImmediate || '').toLowerCase();
        const ultText = (s.consequencesUltimate || '').toLowerCase();
        const ieText = getInitiatingEventText(s, lopaMapping).toLowerCase();
        const nodeText = (s.nodeId?.description || '').toLowerCase();
        const iplTexts = getScenarioIpls(s).map(i => `${i.no || ''} ${i.description || ''}`).join(' ').toLowerCase();
        const recTexts = (s.lopaData?.recommendations || []).map(r => r.description || '').join(' ').toLowerCase();
        const remText = (s.lopaData?.remarks || '').toLowerCase();
        return scText.includes(q) || immText.includes(q) || ultText.includes(q) || ieText.includes(q) || nodeText.includes(q) || iplTexts.includes(q) || recTexts.includes(q) || remText.includes(q);
      });
    }

    const sorted = sortedList.sort((a, b) => {
      const n1 = a.nodeId?._id || '';
      const n2 = b.nodeId?._id || '';
      if (n1 !== n2) return n1.localeCompare(n2);

      const d1 = a.deviationId?._id || '';
      const d2 = b.deviationId?._id || '';
      if (d1 !== d2) return d1.localeCompare(d2);

      const c1 = a.causeId?._id || '';
      const c2 = b.causeId?._id || '';
      if (c1 !== c2) return c1.localeCompare(c2);

      const t1 = new Date(a.createdAt).getTime();
      const t2 = new Date(b.createdAt).getTime();
      return t1 - t2;
    });

    let devCounter = 1;
    let causeCounter = 1;
    let consCounter = 1;
    let consGroupIdx = -1;

    let currentNode = null;
    let currentDev = null;
    let currentCause = null;
    let currentCons = null;
    let safeCounter = 1;

    const result = [];

    for (let i = 0; i < sorted.length; i++) {
      const sc = sorted[i];
      const nId = sc.nodeId?._id || null;
      const devId = sc.deviationId?._id || null;
      const causeId = sc.causeId?._id || null;
      const consKey = sc.consequenceGroupId || sc.consequencesImmediate || '';

      if (nId !== currentNode) {
        currentNode = nId;
        devCounter = 1;
        currentDev = null;
      }

      if (devId !== currentDev) {
        currentDev = devId;
        causeCounter = 1;
        currentCause = null;
        if (i > 0 && nId === currentNode) devCounter++;
      }

      if (causeId !== currentCause) {
        currentCause = causeId;
        consCounter = 1;
        currentCons = null;
        if (i > 0 && devId === currentDev) causeCounter++;
      }

      if (consKey !== currentCons) {
        currentCons = consKey;
        safeCounter = 1;
        if (i > 0 && causeId === currentCause) consCounter++;
      } else {
        safeCounter++;
      }

      const nodeNum = nodeMap.get(nId) || 1;
      const devNum = `${nodeNum}.${devCounter}`;
      const causeNum = `${nodeNum}.${devCounter}.${causeCounter}`;
      const consNum = `${nodeNum}.${devCounter}.${causeCounter}.${consCounter}`;
      const safeNum = `${nodeNum}.${devCounter}.${causeCounter}.${consCounter}.${safeCounter}`;

      let isNewCons = false;
      let consSpanCount = 0;
      if (safeCounter === 1) {
        isNewCons = true;
        consGroupIdx++;
        for (let j = i; j < sorted.length; j++) {
          const scJ = sorted[j];
          if (scJ.nodeId?._id === nId && scJ.deviationId?._id === devId && scJ.causeId?._id === causeId && ((scJ.consequenceGroupId || scJ.consequencesImmediate || '') === consKey)) {
            const iplsLen = getScenarioIpls(scJ).length;
            const recsLen = scJ.lopaData?.recommendations?.length || 0;
            consSpanCount += Math.max(1, iplsLen, recsLen);
          } else {
            break;
          }
        }
      }

      result.push({
        ...sc,
        badgeDev: devNum,
        badgeCause: causeNum,
        badgeCons: consNum,
        badgeSafe: safeNum,
        isNewCons,
        consSpanCount,
        consGroupIdx
      });
    }

    return result;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenarios, selectedNodeFilter, searchTerm, nodeMap, lopaMapping]);

  const calculateRRF = (totalCredit, toleranceStr) => {
    const t = parseFloat(toleranceStr);
    const c = parseFloat(totalCredit);
    if (!c || !t) return '';
    const rrf = c / t;
    return rrf >= 1 ? rrf.toFixed(2) : rrf.toFixed(2);
  };

  // Summary metrics for LOPA KPI Strip
  const lopaMetrics = useMemo(() => {
    let totalCons = 0;
    let totalIpls = 0;
    let actionRequired = 0;
    let tolerableCount = 0;

    formattedScenarios.forEach(sc => {
      totalIpls += getScenarioIpls(sc).length;
      if (sc.isNewCons) {
        totalCons++;
        const freq = parseFloat(sc.lopaData?.freqOfInitiatingEvent) || 0;
        const poi = parseFloat(sc.lopaData?.cmPfd) || 1;
        const time = parseFloat(sc.lopaData?.cmTimeAtRisk) || 1;
        const occ = parseFloat(sc.lopaData?.cmOccupancy) || 1;

        let siblingProduct = 1;
        formattedScenarios.forEach(s => {
          if (s.badgeCons === sc.badgeCons) {
            siblingProduct *= computeIplsCreditProduct(getScenarioIpls(s));
          }
        });
        const mef = freq * poi * time * occ * siblingProduct;
        const rtf = parseFloat(sc.lopaData?.tolerance);
        if (mef > 0 && rtf > 0) {
          if (mef / rtf > 1) actionRequired++;
          else tolerableCount++;
        }
      }
    });
    return { totalCons, totalIpls, actionRequired, tolerableCount };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formattedScenarios]);

  const getBothConsequencesText = (sc) => {
    const imm = (sc.consequencesImmediate || '').trim();
    const ult = (sc.consequencesUltimate || '').trim();
    const customSrc = lopaMapping?.scenarioSource;
    if (customSrc && !['consequencesImmediate', 'consequencesUltimate', 'bothConsequences'].includes(customSrc)) {
      const mapped = getScenarioText(sc, lopaMapping);
      if (ult && !mapped.includes(ult)) return `${mapped} | Ultimate: ${ult}`;
      return mapped;
    }
    if (imm && ult) return `Immediate: ${imm} | Ultimate: ${ult}`;
    return imm || ult || '';
  };

  const exportToCSV = () => {
    const scCol = (lopaMapping.scenarioLabel || 'Scenario').toUpperCase();
    const ieCol = (lopaMapping.initiatingEventLabel || 'Initiating Event').toUpperCase();
    const iplCol = (lopaMapping.iplLabel || 'IPL').toUpperCase();
    let csv = isAdvanced
      ? `LOPA ID,NODE,CONSEQUENCE DESCRIPTION,INITIATING EVENT,IEF (PER YR),SEVERITY (S),CM POI,CM TIME AT RISK,CM OCCUPANCY,IPL TAG,IPL DESCRIPTION,IPL PFD,MEF,RTF,RRF,TARGET SIL,PROPOSED SIF / RECOMMENDATION,REC PFD,FINAL MITIGATED FREQUENCY,RTF,RESIDUAL RRF,RESIDUAL SIL,REMARKS\n`
      : `SR.,NODE,${scCol},${ieCol},FREQ OF INITIATING EVENT,SEVERITY,CM POI,CM TIME AT RISK,CM OCCUPANCY,IPL NO,${iplCol},IPL CREDITS,TOTAL IPL CREDIT,TOLERANCE,RRF,REQUIRED SIL,RECOMMENDATION,REC CREDIT,TOTAL REC CREDIT,REC TOLERANCE,REC RRF,REC REQUIRED SIL,REMARKS\n`;

    formattedScenarios.forEach((sc) => {
      const escape = (str) => `"${(str || '').toString().replace(/"/g, '""')}"`;
      const nodeName = sc.nodeId?.description ? `${nodeMap.get(sc.nodeId?._id) || 1}. ${sc.nodeId.description}` : `Node ${nodeMap.get(sc.nodeId?._id) || 1}`;

      const freqi = parseFloat(sc.lopaData?.freqOfInitiatingEvent) || 0;
      const poi = parseFloat(sc.lopaData?.cmPfd) || 1;
      const time = parseFloat(sc.lopaData?.cmTimeAtRisk) || 1;
      const occ = parseFloat(sc.lopaData?.cmOccupancy) || 1;

      let siblingProduct = 1;
      let siblingRecProduct = 1;
      for (const s of formattedScenarios) {
        if (s.badgeCons === sc.badgeCons) {
          siblingProduct *= computeIplsCreditProduct(getScenarioIpls(s));
          const srecs = s.lopaData?.recommendations || [];
          for (const r of srecs) {
            siblingRecProduct *= (parseFloat(r.credit) || 1);
          }
        }
      }
      const totalIplCredit = formatFreq(freqi * poi * time * occ * siblingProduct);
      const totalRecCredit = formatFreq(freqi * poi * time * occ * siblingProduct * siblingRecProduct);
      const rrf1 = calculateRRF(freqi * poi * time * occ * siblingProduct, sc.lopaData?.tolerance);
      const rrf2 = calculateRRF(freqi * poi * time * occ * siblingProduct * siblingRecProduct, sc.lopaData?.tolerance);

      const ipls = getScenarioIpls(sc);
      const iplNoText = ipls.map((ip, idx) => ip.no || globalIplNumbersMap.get(`${sc._id}:${idx}`) || sc.badgeSafe).join(' | ');
      const iplDescText = ipls.map(ip => ip.description || '').join(' | ');
      const iplCredText = ipls.map(ip => ip.credit ?? 1).join(' | ');

      const recs = sc.lopaData?.recommendations || [];
      const recText = recs.map((r, rIdx) => {
        const desc = r.description || r.text || '';
        const recNo = lopaRecNumberMap.get(`${sc._id}:${rIdx}`);
        return recNo && desc ? `${recNo}: ${desc}` : desc;
      }).join(' | ');
      const recCreditText = recs.map(r => r.credit || '').join(' | ');

      csv += [
        escape(sc.badgeCons),
        escape(nodeName),
        escape(getBothConsequencesText(sc)),
        escape(getInitiatingEventText(sc, lopaMapping)),
        escape(sc.lopaData?.freqOfInitiatingEvent),
        escape(getSeverityValue(sc, lopaMapping)),
        escape(sc.lopaData?.cmPfd),
        escape(sc.lopaData?.cmTimeAtRisk),
        escape(sc.lopaData?.cmOccupancy),
        escape(iplNoText),
        escape(iplDescText),
        escape(iplCredText),
        escape(totalIplCredit),
        escape(sc.lopaData?.tolerance),
        escape(rrf1),
        escape(sc.lopaData?.requiredSil || (isAdvanced ? getSuggestedSIL(rrf1) : '')),
        escape(recText),
        escape(recCreditText),
        escape(totalRecCredit),
        escape(sc.lopaData?.tolerance),
        escape(rrf2),
        escape(sc.lopaData?.recommendationRequiredSil),
        escape(sc.lopaData?.remarks || '')
      ].join(',') + '\n';
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'LOPA_Worksheet.csv';
    link.click();
  };

  const exportToPDF = () => {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert('PDF library is still loading. Please try again in a few seconds.');
      return;
    }

    const generatePDF = (logoImg) => {
      const doc = new window.jspdf.jsPDF('landscape', 'pt', 'a4');
      const pageWidth = doc.internal.pageSize.width;

      if (logoImg) {
        doc.addImage(logoImg, 'PNG', pageWidth / 2 - 40, 10, 80, 25);
      }

      doc.setFontSize(16);
      doc.text(`LOPA Worksheet: ${study?.studyName || 'Unknown Study'}`, 40, 40);

      const head = [
        [
          { content: isAdvanced ? 'LOPA ID' : 'SN', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Node', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: isAdvanced ? 'Consequence Description' : (lopaMapping.scenarioLabel || 'Scenario'), rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: isAdvanced ? 'Initiating Event (IE)' : (lopaMapping.initiatingEventLabel || 'Initiating Event'), rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: isAdvanced ? 'IEF' : 'Freq', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: isAdvanced ? 'Sev (S)' : 'Sev', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: isAdvanced ? 'Cond. Modifiers (CM)' : 'Cond. Modifiers', colSpan: 3, styles: { halign: 'center' } },
          { content: isAdvanced ? 'IPLs (Existing Safeguards)' : (lopaMapping.iplLabel || 'Independent Protection Layers (IPL)'), colSpan: 3, styles: { halign: 'center' } },
          { content: isAdvanced ? 'MEF, RTF & SIL' : 'RRF & SIL', colSpan: 4, styles: { halign: 'center' } },
          { content: isAdvanced ? 'Proposed SIF & Residual Risk' : 'Recommendations & Mitigated Risk', colSpan: 6, styles: { halign: 'center' } },
          { content: 'Remarks', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } }
        ],
        [
          'POI', isAdvanced ? 'Time (Pt)' : 'Time', isAdvanced ? 'Occ (Po)' : 'Occ',
          isAdvanced ? 'IPL Tag' : 'IPL No', 'IPL', isAdvanced ? 'PFD' : 'Credit',
          isAdvanced ? 'MEF' : 'Total', isAdvanced ? 'RTF' : 'Tol', 'RRF', isAdvanced ? 'Target SIL' : 'SIL',
          isAdvanced ? 'SIF / Rec' : 'Rec', isAdvanced ? 'PFD' : 'Credit', isAdvanced ? 'FMF' : 'Total', isAdvanced ? 'RTF' : 'Tol', isAdvanced ? 'Res. RRF' : 'RRF', isAdvanced ? 'Res. SIL' : 'SIL'
        ]
      ];

      const body = formattedScenarios.map((sc) => {
        const freqi = parseFloat(sc.lopaData?.freqOfInitiatingEvent) || 0;
        const poi = parseFloat(sc.lopaData?.cmPfd) || 1;
        const time = parseFloat(sc.lopaData?.cmTimeAtRisk) || 1;
        const occ = parseFloat(sc.lopaData?.cmOccupancy) || 1;

        let siblingProduct = 1;
        let siblingRecProduct = 1;
        for (const s of formattedScenarios) {
          if (s.badgeCons === sc.badgeCons) {
            siblingProduct *= computeIplsCreditProduct(getScenarioIpls(s));
            const srecs = s.lopaData?.recommendations || [];
            for (const r of srecs) {
              siblingRecProduct *= (parseFloat(r.credit) || 1);
            }
          }
        }
        const totalIplVal = freqi * poi * time * occ * siblingProduct;
        const totalRecVal = totalIplVal * siblingRecProduct;
        const totalIplCredit = formatFreq(totalIplVal);
        const totalRecCredit = formatFreq(totalRecVal);
        const rrf1 = calculateRRF(totalIplVal, sc.lopaData?.tolerance);
        const rrf2 = calculateRRF(totalRecVal, sc.lopaData?.tolerance);

        const ipls = getScenarioIpls(sc);
        const iplNoText = ipls.map((ip, idx) => ip.no || globalIplNumbersMap.get(`${sc._id}:${idx}`) || sc.badgeSafe).join('\n');
        const iplDescText = ipls.map(ip => ip.description || '').join('\n');
        const iplCredText = ipls.map(ip => ip.credit ?? 1).join('\n');

        const recs = sc.lopaData?.recommendations || [];
        const recText = recs.map((r, rIdx) => {
          const desc = r.description || r.text || '';
          const recNo = lopaRecNumberMap.get(`${sc._id}:${rIdx}`);
          return recNo && desc ? `${recNo}: ${desc}` : desc;
        }).join('\n');
        const recCreditText = recs.map(r => r.credit || '').join('\n');

        const nodeName = sc.nodeId?.description ? `${nodeMap.get(sc.nodeId?._id) || 1}. ${sc.nodeId.description}` : `Node ${nodeMap.get(sc.nodeId?._id) || 1}`;
        return [
          sc.badgeCons || '', nodeName, getBothConsequencesText(sc), getInitiatingEventText(sc, lopaMapping),
          sc.lopaData?.freqOfInitiatingEvent || '', getSeverityValue(sc, lopaMapping),
          sc.lopaData?.cmPfd || '', sc.lopaData?.cmTimeAtRisk || '', sc.lopaData?.cmOccupancy || '',
          iplNoText, iplDescText, iplCredText, totalIplCredit,
          sc.lopaData?.tolerance || '', rrf1, sc.lopaData?.requiredSil || '',
          recText, recCreditText, totalRecCredit, sc.lopaData?.tolerance || '', rrf2, sc.lopaData?.recommendationRequiredSil || '',
          sc.lopaData?.remarks || ''
        ];
      });

      doc.autoTable({
        startY: 60,
        head,
        body,
        theme: 'grid',
        styles: { fontSize: 4.5, cellPadding: 3, overflow: 'linebreak', textColor: [30, 30, 30], lineColor: [210, 214, 220], lineWidth: 0.5 },
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 5, fontStyle: 'bold', halign: 'center', valign: 'middle' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 10, right: 10 }
      });

      const safeStudyName = (study?.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
      doc.save(`LOPA_Worksheet_${safeStudyName}.pdf`);
    };

    const img = new Image();
    img.src = '/logo.png';
    img.onload = () => generatePDF(img);
    img.onerror = () => generatePDF(null);
  };

  const customCols = useMemo(() => columns.filter(c => !c.isSystem), [columns]);
  const totalColCount = 23 + customCols.length;

  return (
    <StudyLayout activeTab="lopa" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="dynamic-container" style={{ padding: '0px' }}>
        <div className="dynamic-header" style={{ padding: '16px 24px' }}>
          <div>
            <h2>LOPA WORKSHEET</h2>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Layer of Protection Analysis — Semi-Quantitative Risk Verification, POI Modifiers &amp; IPL Credit Management
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setIsHelpModalOpen(true)}
              style={{
                background: '#f0f9ff',
                color: '#0369a1',
                border: '1px solid #7dd3fc',
                padding: '6px 14px',
                borderRadius: '8px',
                fontWeight: '700',
                fontSize: '12.5px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title="Open LOPA Methodology, Formulas (POI, MEF, RRF, SIL) & IPL Reference Guide"
            >
              📘 LOPA Guide &amp; Help
            </button>
            <span className="editable-indicator-badge">✏️ Highlighted fields are editable</span>
          </div>
        </div>

        <div className="dynamic-toolbar" style={{ padding: '10px 24px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="registry-search-input"
            placeholder="🔍 Search scenario, IE, IPL, rec, remarks..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ minWidth: '220px' }}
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
          <button
            type="button"
            className="toolbar-btn"
            onClick={handleRefreshLopa}
            disabled={isRefreshing}
            title="Refresh LOPA worksheet data from server"
          >
            {isRefreshing ? '⏳ Refreshing...' : '🔄 Refresh'}
          </button>
          {canEdit && (
            <button className="btn-manage-columns" style={{ marginLeft: 0 }} onClick={() => setIsManageColumnsOpen(true)}>
              <span className="icon">◫</span> MANAGE COLUMNS
            </button>
          )}
          <button
            type="button"
            className="btn-manage-columns"
            style={{ marginLeft: 0 }}
            onClick={handleResetAllColWidths}
            title="Reset all column widths back to default"
          >
            ↺ RESET WIDTHS
          </button>
          <button className="btn-manage-columns" onClick={exportToCSV} style={{ marginLeft: 0, backgroundColor: '#3b82f6', color: 'white', border: 'none' }}>
            <span className="icon">📥</span> EXPORT CSV
          </button>
          <button className="btn-manage-columns" onClick={exportToPDF} style={{ marginLeft: 0, backgroundColor: '#ef4444', color: 'white', border: 'none' }}>
            <span className="icon">📥</span> EXPORT PDF
          </button>
          <button
            className="btn-manage-columns"
            onClick={() => onNavigate && onNavigate('settings')}
            style={{ marginLeft: 0, backgroundColor: '#475569', color: 'white', border: 'none' }}
            title="Configure PHA → LOPA Field Mapping"
          >
            <span className="icon">⚙️</span> MAPPING
          </button>
          <button
            className="btn-manage-columns"
            onClick={() => setIsTolerabilityModalOpen(true)}
            style={{ marginLeft: 0, backgroundColor: '#0891b2', color: 'white', border: 'none' }}
            title="View & Configure Risk Tolerability Criteria (Severity vs RTF Matrix)"
          >
            <span className="icon">🎯</span> MATRIX
          </button>

          {/* Format Selector: Standard (PSM) vs CCPS / IEC Format */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--bg-secondary, #f1f5f9)', padding: '3px 6px', borderRadius: '8px', border: '1px solid var(--border-color, #cbd5e1)' }}>
            <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary, #64748b)', padding: '0 4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Format:
            </span>
            <button
              type="button"
              onClick={() => handlePresetChange('standard')}
              style={{
                border: 'none',
                padding: '4px 10px',
                borderRadius: '5px',
                fontSize: '12px',
                fontWeight: columnPreset === 'standard' ? '600' : '500',
                backgroundColor: columnPreset === 'standard' ? '#0284c7' : 'transparent',
                color: columnPreset === 'standard' ? '#ffffff' : 'var(--text-primary, #334155)',
                cursor: 'pointer'
              }}
            >
              Standard (PSM)
            </button>
            <button
              type="button"
              onClick={() => handlePresetChange('advanced')}
              title="CCPS / IEC 61511 Industrial Standard Format (MEF, RTF, FMF, Target SIL)"
              style={{
                border: 'none',
                padding: '4px 10px',
                borderRadius: '5px',
                fontSize: '12px',
                fontWeight: isAdvanced ? '600' : '500',
                backgroundColor: isAdvanced ? '#7c3aed' : 'transparent',
                color: isAdvanced ? '#ffffff' : 'var(--text-primary, #334155)',
                cursor: 'pointer'
              }}
            >
              ⚡ CCPS / IEC
            </button>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'var(--bg-default, #f1f5f9)', padding: '3px 6px', borderRadius: '6px', border: '1px solid var(--divider, #cbd5e1)' }}>
            <button
              type="button"
              onClick={() => handleFontSizeChange(-0.5)}
              title="Zoom Out (Smaller Text)"
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 800, fontSize: '12px', padding: '2px 6px', color: 'inherit' }}
            >
              A-
            </button>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)' }}>{Math.round((fontSize / 12.5) * 100)}%</span>
            <button
              type="button"
              onClick={() => handleFontSizeChange(0.5)}
              title="Zoom In (Larger Text)"
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 800, fontSize: '12px', padding: '2px 6px', color: 'inherit' }}
            >
              A+
            </button>
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)' }}>NODE:</span>
            <select
              value={selectedNodeFilter}
              onChange={(e) => setSelectedNodeFilter(e.target.value)}
              style={{
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '12.5px',
                backgroundColor: 'var(--bg-paper, #ffffff)',
                color: 'inherit',
                cursor: 'pointer'
              }}
            >
              <option value="ALL">All Nodes ({scenarios.length} LOPA rows)</option>
              {nodes.map((n, i) => (
                <option key={n._id} value={n._id}>
                  {i + 1}. {n.description || `Node ${i + 1}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="lopa-kpi-strip">
          <div className="lopa-kpi-pill">
            <span>📊 LOPA Consequences:</span>
            <strong style={{ color: '#0369a1' }}>{lopaMetrics.totalCons}</strong>
          </div>
          <div className="lopa-kpi-pill">
            <span>🛡️ Total IPLs:</span>
            <strong style={{ color: '#1d4ed8' }}>{lopaMetrics.totalIpls}</strong>
          </div>
          <div className="lopa-kpi-pill">
            <span>⚠️ Risk Gap (RRF &gt; 1):</span>
            <strong style={{ color: lopaMetrics.actionRequired > 0 ? '#dc2626' : '#16a34a' }}>{lopaMetrics.actionRequired}</strong>
          </div>
          <div className="lopa-kpi-pill">
            <span>✅ Tolerable (RRF &le; 1):</span>
            <strong style={{ color: '#16a34a' }}>{lopaMetrics.tolerableCount}</strong>
          </div>
          <div style={{ marginLeft: 'auto', fontSize: '11.5px', color: 'var(--text-secondary)' }}>
            💡 Tip: Drag any column header edge to adjust column width
          </div>
        </div>

        <div className="lopa-table-wrapper">
          <table ref={tableRef} className="dynamic-table lopa-table" style={tableColStyles}>
            <thead>
              <tr>
                <th rowSpan="2" className="lopa-w-sn" title={isAdvanced ? 'LOPA Scenario Identifier' : 'Scenario Number'}>
                  {isAdvanced ? 'LOPA ID' : 'SN'}
                  {renderColResizer('sn')}
                </th>
                <th rowSpan="2" className="lopa-w-node">
                  Node
                  {renderColResizer('node')}
                </th>
                <th rowSpan="2" className="lopa-w-scenario">
                  {isAdvanced ? 'Consequence Description' : (lopaMapping.scenarioLabel || 'Scenario')}
                  <br /><span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>
                    {['consequencesImmediate', 'bothConsequences', 'consequencesUltimate'].includes(lopaMapping.scenarioSource)
                      ? '(Immediate & Ultimate Consequences)'
                      : `(${findFieldLabel(lopaMapping.scenarioSource)})`}
                  </span>
                  {renderColResizer('scenario')}
                </th>
                <th rowSpan="2" className="lopa-w-ie">
                  {isAdvanced ? 'Initiating Event (IE)' : (lopaMapping.initiatingEventLabel || 'Initiating Event')}
                  <br /><span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>({findFieldLabel(lopaMapping.initiatingEventSource)})</span>
                  {renderColResizer('ie')}
                </th>
                <th rowSpan="2" className="lopa-w-ief">
                  {isAdvanced ? (
                    <>
                      IEF (per yr)<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Initiating Event Freq)</span>
                    </>
                  ) : 'Freq of Initiating Event'}
                  {renderColResizer('ief')}
                </th>
                <th rowSpan="2" className="lopa-w-sev">
                  {isAdvanced ? 'Severity (S)' : 'Severity'}
                  <br /><span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>({lopaMapping.severitySource === 'manual' ? 'Manual' : lopaMapping.severitySource.replace('RiskS', ' (S)')})</span>
                  {renderColResizer('sev')}
                </th>
                <th colSpan="3" className="lopa-th-cm" style={{ textAlign: 'center' }}>
                  {isAdvanced ? 'Conditional Modifiers (CM)' : 'Condition Modifiers'}
                </th>
                <th rowSpan="2" className="lopa-w-iplno lopa-th-ipl">
                  {isAdvanced ? 'IPL Tag / No' : 'IPL No'}
                  {renderColResizer('iplno')}
                </th>
                <th rowSpan="2" className="lopa-w-ipl lopa-th-ipl">
                  {isAdvanced ? 'IPL Description (Editable / Fetch)' : (lopaMapping.iplLabel || 'Independent Protection Layer (IPL)')}
                  <br /><span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>({findFieldLabel(lopaMapping.iplSource)})</span>
                  {renderColResizer('ipl')}
                </th>
                <th rowSpan="2" className="lopa-w-iplcredit lopa-th-ipl">
                  {isAdvanced ? (
                    <>
                      IPL PFD<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Risk Reduction)</span>
                    </>
                  ) : 'IPL Credits'}
                  {renderColResizer('iplcredit')}
                </th>
                <th rowSpan="2" className="lopa-w-mef lopa-th-risk">
                  {isAdvanced ? (
                    <>
                      MEF<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Mitigated Event Freq)</span>
                    </>
                  ) : 'Total IPL Credit'}
                  {renderColResizer('mef')}
                </th>
                <th rowSpan="2" className="lopa-w-rtf lopa-th-risk">
                  {isAdvanced ? (
                    <>
                      RTF<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Risk Tolerance Freq)</span>
                    </>
                  ) : 'Tolerance'}
                  {renderColResizer('rtf')}
                </th>
                <th rowSpan="2" className="lopa-w-rrf lopa-th-risk">
                  RRF<br />
                  <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(MEF / RTF)</span>
                  {renderColResizer('rrf')}
                </th>
                <th rowSpan="2" className="lopa-w-sil lopa-th-risk">
                  {isAdvanced ? (
                    <>
                      Target SIL<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Required SIF)</span>
                    </>
                  ) : 'Required SIL'}
                  {renderColResizer('sil')}
                </th>
                <th rowSpan="2" className="lopa-w-rec lopa-th-rec">
                  {isAdvanced ? 'Proposed SIF / Recommendation' : 'Recommendation'}
                  {renderColResizer('rec')}
                </th>
                <th rowSpan="2" className="lopa-w-reccredit lopa-th-rec">
                  {isAdvanced ? (
                    <>
                      Rec PFD<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Credit)</span>
                    </>
                  ) : 'Rec Credit'}
                  {renderColResizer('reccredit')}
                </th>
                <th rowSpan="2" className="lopa-w-fmf lopa-th-rec">
                  {isAdvanced ? (
                    <>
                      FMF<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Final Mitigated Freq)</span>
                    </>
                  ) : 'Total Credit'}
                  {renderColResizer('fmf')}
                </th>
                <th rowSpan="2" className="lopa-w-rectol lopa-th-rec">
                  {isAdvanced ? (
                    <>
                      RTF<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Post-Mitigation)</span>
                    </>
                  ) : 'Tolerance'}
                  {renderColResizer('rectol')}
                </th>
                <th rowSpan="2" className="lopa-w-recrrf lopa-th-rec">
                  {isAdvanced ? (
                    <>
                      Residual RRF<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Residual Gap)</span>
                    </>
                  ) : 'RRF'}
                  {renderColResizer('recrrf')}
                </th>
                <th rowSpan="2" className="lopa-w-recsil lopa-th-rec">
                  {isAdvanced ? (
                    <>
                      Residual SIL<br />
                      <span style={{ fontSize: '8.5px', fontWeight: 'normal', opacity: 0.85 }}>(Target SIL)</span>
                    </>
                  ) : 'Required SIL'}
                  {renderColResizer('recsil')}
                </th>
                <th rowSpan="2" className="lopa-w-remarks lopa-th-remarks">
                  Remarks
                  {renderColResizer('remarks')}
                </th>
                {customCols.map(col => (
                  <th key={col.id} rowSpan="2" className="col-custom">{col.label}</th>
                ))}
              </tr>
              <tr>
                <th className="lopa-w-poi lopa-th-cm-sub" style={{ fontSize: '11px' }} title="Probability of Ignition">
                  {isAdvanced ? 'POI (Pe)' : 'POI'}
                  {renderColResizer('poi')}
                </th>
                <th className="lopa-w-time lopa-th-cm-sub" style={{ fontSize: '11px' }}>
                  {isAdvanced ? 'Time (Pt)' : 'Time at Risk'}
                  {renderColResizer('time')}
                </th>
                <th className="lopa-w-occ lopa-th-cm-sub" style={{ fontSize: '11px' }}>
                  {isAdvanced ? 'Occ (Po)' : 'Occupancy'}
                  {renderColResizer('occ')}
                </th>
              </tr>
            </thead>
            <tbody>
              {!loading && formattedScenarios.length === 0 && (
                <tr>
                  <td colSpan={totalColCount} style={{ textAlign: 'center', padding: '60px 20px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                      <div style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: 'rgba(2, 132, 199, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px' }}>
                        🛡️
                      </div>
                      <h3 style={{ margin: 0, color: 'var(--text-primary)', fontSize: '16px' }}>
                        {scenarios.length === 0 ? 'No Scenarios Marked for LOPA' : 'No Matching LOPA Scenarios'}
                      </h3>
                      <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: '520px', fontSize: '13px', lineHeight: 1.5 }}>
                        {scenarios.length === 0
                          ? <>To perform Layer of Protection Analysis (LOPA), open the <strong>PHA Worksheet</strong> and check the <strong>LOPA</strong> box on any consequence row.</>
                          : 'Try clearing your search or node filter to see all LOPA scenarios.'}
                      </p>
                      {scenarios.length === 0 && (
                        <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                          <button
                            type="button"
                            onClick={() => onNavigate('pha-worksheets')}
                            style={{
                              backgroundColor: '#0284c7',
                              color: 'white',
                              border: 'none',
                              padding: '8px 18px',
                              borderRadius: '6px',
                              fontWeight: '600',
                              cursor: 'pointer'
                            }}
                          >
                            📋 Go to PHA Worksheet
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsHelpModalOpen(true)}
                            style={{
                              backgroundColor: '#f0f9ff',
                              color: '#0369a1',
                              border: '1px solid #7dd3fc',
                              padding: '8px 16px',
                              borderRadius: '6px',
                              fontWeight: '600',
                              cursor: 'pointer'
                            }}
                          >
                            📘 View LOPA Guide
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              )}

              {!loading && formattedScenarios.map((sc) => {
                const ipls = getScenarioIpls(sc);
                const recs = sc.lopaData?.recommendations || [];
                const effectiveRecLen = Math.max(1, recs.length);
                const rowCount = Math.max(1, ipls.length, recs.length);

                let totalIplVal = 0;
                let totalRecVal = 0;

                if (sc.isNewCons) {
                  const freq = parseFloat(sc.lopaData?.freqOfInitiatingEvent) || 0;
                  const poi = parseFloat(sc.lopaData?.cmPfd) || 1;
                  const time = parseFloat(sc.lopaData?.cmTimeAtRisk) || 1;
                  const occ = parseFloat(sc.lopaData?.cmOccupancy) || 1;

                  let siblingProduct = 1;
                  let siblingRecProduct = 1;

                  for (const s of formattedScenarios) {
                    if (s.badgeCons === sc.badgeCons) {
                      siblingProduct *= computeIplsCreditProduct(getScenarioIpls(s));
                      const srecs = s.lopaData?.recommendations || [];
                      for (const r of srecs) {
                        siblingRecProduct *= (parseFloat(r.credit) || 1);
                      }
                    }
                  }

                  totalIplVal = freq * poi * time * occ * siblingProduct;
                  totalRecVal = totalIplVal * siblingRecProduct;
                }

                const totalIplCredit = formatFreq(totalIplVal);
                const totalRecCredit = formatFreq(totalRecVal);
                const rrf1 = calculateRRF(totalIplVal, sc.lopaData?.tolerance);
                const rrf2 = calculateRRF(totalRecVal, sc.lopaData?.tolerance);

                const rows = [];
                for (let i = 0; i < rowCount; i++) {
                  const isFirstRow = i === 0;
                  const rec = recs[i] || {};
                  const ipl = ipls[i];
                  const autoIplNo = globalIplNumbersMap.get(`${sc._id}:${i}`) || `IPL-${i + 1}`;

                  rows.push(
                    <tr
                      key={`${sc._id}-${i}`}
                      className={`${sc.consGroupIdx % 2 === 1 ? 'lopa-group-odd' : 'lopa-group-even'} ${sc.isNewCons && isFirstRow ? 'lopa-group-start' : ''}`}
                    >
                      {sc.isNewCons && isFirstRow && (
                        <>
                          <td rowSpan={sc.consSpanCount} style={{ textAlign: 'center', fontWeight: 'bold', color: '#1e3a8a' }}>
                            {sc.badgeCons}
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <span style={{ fontWeight: '600', color: '#0369a1' }}>
                              {sc.nodeId?.description ? `${nodeMap.get(sc.nodeId?._id) || 1}. ${sc.nodeId.description}` : `Node ${nodeMap.get(sc.nodeId?._id) || 1}`}
                            </span>
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            {['consequencesImmediate', 'consequencesUltimate', 'bothConsequences'].includes(lopaMapping.scenarioSource) ? (
                              <div className="lopa-cons-stack">
                                <div className="lopa-cons-card immediate">
                                  <div className="lopa-cons-card-head">
                                    <span className="lopa-cons-tag">⚡ Immediate Consequence</span>
                                    <span className="lopa-cons-id-pill">{sc.badgeCons}</span>
                                  </div>
                                  <div className="lopa-cons-text">{sc.consequencesImmediate || '—'}</div>
                                </div>
                                {sc.consequencesUltimate && sc.consequencesUltimate.trim() !== '' && (
                                  <>
                                    <div className="lopa-cons-connector">↳ Escalates to</div>
                                    <div className="lopa-cons-card ultimate">
                                      <div className="lopa-cons-card-head">
                                        <span className="lopa-cons-tag">🔥 Ultimate Consequence</span>
                                      </div>
                                      <div className="lopa-cons-text">{sc.consequencesUltimate}</div>
                                    </div>
                                  </>
                                )}
                              </div>
                            ) : (
                              <div className="lopa-cons-stack">
                                <div className="lopa-cons-card immediate">
                                  <div className="lopa-cons-card-head">
                                    <span className="lopa-cons-tag">⚡ {findFieldLabel(lopaMapping.scenarioSource)}</span>
                                    <span className="lopa-cons-id-pill">{sc.badgeCons}</span>
                                  </div>
                                  <div className="lopa-cons-text">{getScenarioText(sc, lopaMapping) || '—'}</div>
                                </div>
                                {sc.consequencesUltimate && sc.consequencesUltimate.trim() !== '' && !getScenarioText(sc, lopaMapping).includes(sc.consequencesUltimate.trim()) && (
                                  <>
                                    <div className="lopa-cons-connector">↳ Escalates to</div>
                                    <div className="lopa-cons-card ultimate">
                                      <div className="lopa-cons-card-head">
                                        <span className="lopa-cons-tag">🔥 Ultimate Consequence</span>
                                      </div>
                                      <div className="lopa-cons-text">{sc.consequencesUltimate}</div>
                                    </div>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <div className="lopa-cons-card ie">
                              <div className="lopa-cons-card-head">
                                <span className="lopa-cons-tag">⚙️ Initiating Cause</span>
                                <span className="lopa-cons-id-pill">{sc.badgeCause}</span>
                              </div>
                              <div className="lopa-cons-text">{getInitiatingEventText(sc, lopaMapping) || '—'}</div>
                            </div>
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <input
                              disabled={!canEdit}
                              data-gramm="false"
                              spellCheck="false"
                              type="number"
                              step="any"
                              placeholder="e.g. 0.1"
                              value={sc.lopaData?.freqOfInitiatingEvent ?? ''}
                              onChange={(e) => handleLopaChange(sc._id, 'freqOfInitiatingEvent', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                            />
                            {canEdit && (
                              <select
                                className="lopa-preset-select"
                                value=""
                                title="Quick-fill CCPS Initiating Event Frequency"
                                onChange={(e) => {
                                  if (e.target.value) handleLopaChange(sc._id, 'freqOfInitiatingEvent', e.target.value, true);
                                }}
                              >
                                <option value="">Preset IEF...</option>
                                <option value="1">1.0 / yr (Frequent)</option>
                                <option value="0.1">0.1 / yr (1 in 10 yr)</option>
                                <option value="0.01">0.01 / yr (1 in 100 yr)</option>
                                <option value="0.001">0.001 / yr (1e-3)</option>
                                <option value="0.0001">0.0001 / yr (1e-4)</option>
                              </select>
                            )}
                          </td>
                          <td rowSpan={sc.consSpanCount} style={{ textAlign: 'center', fontWeight: 'bold' }}>
                            {lopaMapping.severitySource === 'manual' ? (
                              <input
                                disabled={!canEdit}
                                data-gramm="false"
                                spellCheck="false"
                                type="number"
                                value={sc.lopaData?.severity ?? ''}
                                onChange={(e) => handleLopaChange(sc._id, 'severity', e.target.value)}
                                onBlur={() => handleBlur(sc._id)}
                              />
                            ) : (
                              getSeverityValue(sc, lopaMapping)
                            )}
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <input
                              disabled={!canEdit}
                              data-gramm="false"
                              spellCheck="false"
                              type="number"
                              step="any"
                              title="POI (Probability of Ignition)"
                              value={sc.lopaData?.cmPfd ?? ''}
                              onChange={(e) => handleLopaChange(sc._id, 'cmPfd', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                            />
                            {canEdit && (
                              <select
                                className="lopa-preset-select"
                                value=""
                                title="Quick-fill POI (Probability of Ignition)"
                                onChange={(e) => {
                                  if (e.target.value) handleLopaChange(sc._id, 'cmPfd', e.target.value, true);
                                }}
                              >
                                <option value="">POI...</option>
                                <option value="1">1.0 (Always / Toxic)</option>
                                <option value="0.3">0.3 (High Flam.)</option>
                                <option value="0.1">0.1 (Med Flam.)</option>
                                <option value="0.01">0.01 (Low Flam.)</option>
                              </select>
                            )}
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <input
                              disabled={!canEdit}
                              data-gramm="false"
                              spellCheck="false"
                              type="number"
                              step="any"
                              value={sc.lopaData?.cmTimeAtRisk ?? ''}
                              onChange={(e) => handleLopaChange(sc._id, 'cmTimeAtRisk', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                            />
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <input
                              disabled={!canEdit}
                              data-gramm="false"
                              spellCheck="false"
                              type="number"
                              step="any"
                              value={sc.lopaData?.cmOccupancy ?? ''}
                              onChange={(e) => handleLopaChange(sc._id, 'cmOccupancy', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                            />
                          </td>
                        </>
                      )}

                      {/* IPL Sub-row columns (Editable + Fetch + Addable with Unique Numbering) */}
                      {i < ipls.length ? (
                        <>
                          <td style={{ textAlign: 'center' }}>
                            <div className="lopa-unique-badge" title={`Unique IPL ID: ${ipl.no || autoIplNo}`}>
                              {ipl.no || autoIplNo}
                            </div>
                            <input
                              disabled={!canEdit}
                              data-gramm="false"
                              spellCheck="false"
                              type="text"
                              placeholder={autoIplNo}
                              title="Edit IPL Tag / Unique No (defaults to auto unique ID)"
                              style={{ textAlign: 'center', fontSize: '11px', padding: '3px 4px', marginTop: '2px' }}
                              value={ipl.no || ''}
                              onChange={(e) => handleArrayChange(sc._id, 'ipls', i, 'no', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                            />
                            <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                              {sc.badgeSafe}.{i + 1}
                            </div>
                          </td>
                          <td>
                            <AutoResizeTextarea
                              disabled={!canEdit}
                              dataGramm="false"
                              spellCheck={true}
                              value={ipl.description || ''}
                              onChange={(e) => handleArrayChange(sc._id, 'ipls', i, 'description', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                              placeholder="Enter IPL or fetch from Safeguards / BowTie..."
                              minHeight={36}
                            />
                            {canEdit && (
                              <div className="lopa-cell-actions">
                                <button
                                  type="button"
                                  className="lopa-mini-btn fetch"
                                  title="Fetch Safeguard or BowTie Barrier into this IPL"
                                  onClick={() => {
                                    setFetchSearch('');
                                    setFetchSourceTab('safeguards');
                                    setFetchPickerState({ scenarioId: sc._id, iplIndex: i, mode: 'replace' });
                                  }}
                                >
                                  📥 Fetch
                                </button>
                                {i === ipls.length - 1 && (
                                  <button
                                    type="button"
                                    className="lopa-mini-btn add"
                                    title="Add another IPL layer to this scenario"
                                    onClick={() => addArrayItem(sc._id, 'ipls', true)}
                                  >
                                    + Add IPL
                                  </button>
                                )}
                                {ipls.length > 1 && (
                                  <button
                                    type="button"
                                    className="lopa-mini-btn remove"
                                    title="Remove this IPL"
                                    onClick={() => removeArrayItem(sc._id, 'ipls', i)}
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            <input
                              disabled={!canEdit}
                              data-gramm="false"
                              spellCheck="false"
                              type="number"
                              step="any"
                              placeholder="1"
                              value={ipl.credit ?? ''}
                              onChange={(e) => handleArrayChange(sc._id, 'ipls', i, 'credit', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                            />
                            {canEdit && (
                              <select
                                className="lopa-preset-select"
                                value=""
                                title="Quick-fill CCPS IPL PFD"
                                onChange={(e) => {
                                  if (e.target.value) {
                                    handleArrayChange(sc._id, 'ipls', i, 'credit', e.target.value);
                                    setTimeout(() => handleBlur(sc._id), 0);
                                  }
                                }}
                              >
                                <option value="">PFD...</option>
                                <option value="1">1 (No credit)</option>
                                <option value="0.1">0.1 (BPCS/Alarm/SIL1)</option>
                                <option value="0.01">0.01 (PSV/SIL2)</option>
                                <option value="0.001">0.001 (SIL3)</option>
                              </select>
                            )}
                          </td>
                        </>
                      ) : i === ipls.length ? (
                        <>
                          <td rowSpan={rowCount - ipls.length} style={{ background: 'rgba(148, 163, 184, 0.05)' }} />
                          <td rowSpan={rowCount - ipls.length} style={{ background: 'rgba(148, 163, 184, 0.05)' }} />
                          <td rowSpan={rowCount - ipls.length} style={{ background: 'rgba(148, 163, 184, 0.05)' }} />
                        </>
                      ) : null}

                      {/* Calculated columns (Consequence Level) */}
                      {sc.isNewCons && isFirstRow && (
                        <>
                          <td
                            rowSpan={sc.consSpanCount}
                            style={{
                              background: 'rgba(34, 197, 94, 0.1)',
                              fontWeight: 'bold',
                              textAlign: 'center',
                              verticalAlign: 'middle'
                            }}
                          >
                            {totalIplCredit}
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                              <input
                                disabled={!canEdit}
                                data-gramm="false"
                                spellCheck="false"
                                type="text"
                                style={{ textAlign: 'center' }}
                                placeholder={getRtfForSeverity(getSeverityValue(sc, lopaMapping)) || (isAdvanced ? 'RTF' : 'Tolerance')}
                                title={getRtfForSeverity(getSeverityValue(sc, lopaMapping)) ? `Tolerability Matrix RTF for Severity ${getSeverityValue(sc, lopaMapping)}: ${getRtfForSeverity(getSeverityValue(sc, lopaMapping))} (Click 🎯 to apply)` : 'Target Risk Tolerance Frequency'}
                                value={sc.lopaData?.tolerance || ''}
                                onChange={(e) => handleLopaChange(sc._id, 'tolerance', e.target.value)}
                                onBlur={() => handleBlur(sc._id)}
                              />
                              {!sc.lopaData?.tolerance && getRtfForSeverity(getSeverityValue(sc, lopaMapping)) && canEdit && (
                                <button
                                  type="button"
                                  title={`Auto-apply Tolerability Matrix RTF (${getRtfForSeverity(getSeverityValue(sc, lopaMapping))})`}
                                  onClick={() => handleLopaChange(sc._id, 'tolerance', getRtfForSeverity(getSeverityValue(sc, lopaMapping)), true)}
                                  style={{
                                    position: 'absolute',
                                    right: '2px',
                                    fontSize: '9px',
                                    padding: '1px 4px',
                                    background: '#0284c7',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '3px',
                                    cursor: 'pointer'
                                  }}
                                >
                                  🎯
                                </button>
                              )}
                            </div>
                          </td>
                          <td
                            rowSpan={sc.consSpanCount}
                            style={{
                              background: rrf1 && parseFloat(rrf1) > 1 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(34, 197, 94, 0.12)',
                              color: rrf1 && parseFloat(rrf1) > 1 ? '#b91c1c' : '#15803d',
                              fontWeight: 'bold',
                              textAlign: 'center',
                              verticalAlign: 'middle'
                            }}
                          >
                            <div>{rrf1}</div>
                            {rrf1 && (
                              <span className={`lopa-status-pill ${parseFloat(rrf1) > 1 ? 'gap' : 'safe'}`}>
                                {parseFloat(rrf1) > 1 ? `⚠️ SIL ${getSuggestedSIL(rrf1)}` : '✅ Tolerable'}
                              </span>
                            )}
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                              <input
                                disabled={!canEdit}
                                data-gramm="false"
                                spellCheck="false"
                                type="text"
                                style={{ textAlign: 'center' }}
                                placeholder={getSuggestedSIL(rrf1) ? `SIL ${getSuggestedSIL(rrf1)}` : 'SIL'}
                                title={getSuggestedSIL(rrf1) ? `IEC 61511 / CCPS Suggested Target: SIL ${getSuggestedSIL(rrf1)} (Click ⚡ to apply)` : 'Required SIL'}
                                value={sc.lopaData?.requiredSil || ''}
                                onChange={(e) => handleLopaChange(sc._id, 'requiredSil', e.target.value)}
                                onBlur={() => handleBlur(sc._id)}
                              />
                              {!sc.lopaData?.requiredSil && getSuggestedSIL(rrf1) && canEdit && (
                                <button
                                  type="button"
                                  title={`Auto-apply CCPS calculated SIL ${getSuggestedSIL(rrf1)}`}
                                  onClick={() => handleLopaChange(sc._id, 'requiredSil', getSuggestedSIL(rrf1), true)}
                                  style={{
                                    position: 'absolute',
                                    right: '2px',
                                    fontSize: '9px',
                                    padding: '1px 4px',
                                    background: '#7c3aed',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '3px',
                                    cursor: 'pointer'
                                  }}
                                >
                                  ⚡
                                </button>
                              )}
                            </div>
                          </td>
                        </>
                      )}

                      {/* Recommendations (Multiple per Scenario) */}
                      {i < effectiveRecLen ? (
                        <>
                          <td>
                            {(() => {
                              const recNo = lopaRecNumberMap.get(`${sc._id}:${i}`);
                              return recNo ? (
                                <div style={{ marginBottom: '4px' }}>
                                  <span
                                    className="lopa-unique-badge"
                                    style={{ background: '#eef2ff', color: '#4338ca', borderColor: '#c7d2fe', marginBottom: 0 }}
                                    title={`Unique LOPA Recommendation ID: ${recNo}`}
                                  >
                                    {recNo}
                                  </span>
                                </div>
                              ) : null;
                            })()}
                            <AutoResizeTextarea
                              disabled={!canEdit}
                              dataGramm="false"
                              spellCheck={true}
                              value={rec.description || ''}
                              onChange={(e) => handleArrayChange(sc._id, 'recommendations', i, 'description', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                              placeholder="Enter recommendation..."
                              minHeight={36}
                            />
                            {canEdit && (
                              <div className="lopa-cell-actions">
                                {(i === recs.length - 1 || recs.length === 0) && (
                                  <button
                                    type="button"
                                    className="lopa-mini-btn add"
                                    title="Add Recommendation"
                                    onClick={() => addArrayItem(sc._id, 'recommendations')}
                                  >
                                    + Add Rec
                                  </button>
                                )}
                                {i < recs.length && (
                                  <button
                                    type="button"
                                    className="lopa-mini-btn remove"
                                    title="Remove Recommendation"
                                    onClick={() => removeArrayItem(sc._id, 'recommendations', i)}
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            {i < recs.length && (
                              <>
                                <input
                                  disabled={!canEdit}
                                  data-gramm="false"
                                  spellCheck="false"
                                  type="number"
                                  step="any"
                                  value={rec.credit ?? ''}
                                  onChange={(e) => handleArrayChange(sc._id, 'recommendations', i, 'credit', e.target.value)}
                                  onBlur={() => handleBlur(sc._id)}
                                />
                                {canEdit && (
                                  <select
                                    className="lopa-preset-select"
                                    value=""
                                    title="Quick-fill Recommendation / SIF PFD"
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        handleArrayChange(sc._id, 'recommendations', i, 'credit', e.target.value);
                                        setTimeout(() => handleBlur(sc._id), 0);
                                      }
                                    }}
                                  >
                                    <option value="">PFD...</option>
                                    <option value="0.1">0.1 (SIL1/Alarm)</option>
                                    <option value="0.01">0.01 (SIL2/PSV)</option>
                                    <option value="0.001">0.001 (SIL3)</option>
                                    <option value="1">1 (Admin/None)</option>
                                  </select>
                                )}
                              </>
                            )}
                          </td>
                        </>
                      ) : i === effectiveRecLen ? (
                        <>
                          <td rowSpan={rowCount - effectiveRecLen} style={{ background: 'rgba(148, 163, 184, 0.05)' }} />
                          <td rowSpan={rowCount - effectiveRecLen} style={{ background: 'rgba(148, 163, 184, 0.05)' }} />
                        </>
                      ) : null}

                      {/* Rec Calculated + Remarks + Custom Columns (Consequence Level) */}
                      {sc.isNewCons && isFirstRow && (
                        <>
                          <td
                            rowSpan={sc.consSpanCount}
                            style={{
                              background: 'rgba(34, 197, 94, 0.1)',
                              fontWeight: 'bold',
                              textAlign: 'center',
                              verticalAlign: 'middle'
                            }}
                          >
                            {totalRecCredit}
                          </td>
                          <td rowSpan={sc.consSpanCount} style={{ textAlign: 'center', fontWeight: '600', verticalAlign: 'middle' }}>
                            {sc.lopaData?.tolerance || getRtfForSeverity(getSeverityValue(sc, lopaMapping)) || ''}
                          </td>
                          <td
                            rowSpan={sc.consSpanCount}
                            style={{
                              background: rrf2 && parseFloat(rrf2) > 1 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(34, 197, 94, 0.12)',
                              color: rrf2 && parseFloat(rrf2) > 1 ? '#b91c1c' : '#15803d',
                              fontWeight: 'bold',
                              textAlign: 'center',
                              verticalAlign: 'middle'
                            }}
                          >
                            <div>{rrf2}</div>
                            {rrf2 && (
                              <span className={`lopa-status-pill ${parseFloat(rrf2) > 1 ? 'gap' : 'safe'}`}>
                                {parseFloat(rrf2) > 1 ? '⚠️ Gap Open' : '✅ Closed'}
                              </span>
                            )}
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                              <input
                                disabled={!canEdit}
                                data-gramm="false"
                                spellCheck="false"
                                type="text"
                                style={{ textAlign: 'center' }}
                                placeholder={rrf2 && parseFloat(rrf2) <= 1 ? 'Satisfied' : (getSuggestedSIL(rrf2) ? `SIL ${getSuggestedSIL(rrf2)}` : 'SIL')}
                                title={rrf2 && parseFloat(rrf2) <= 1 ? 'Residual Risk Tolerable (No further SIL required)' : `Residual Target: SIL ${getSuggestedSIL(rrf2)}`}
                                value={sc.lopaData?.recommendationRequiredSil || ''}
                                onChange={(e) => handleLopaChange(sc._id, 'recommendationRequiredSil', e.target.value)}
                                onBlur={() => handleBlur(sc._id)}
                              />
                              {!sc.lopaData?.recommendationRequiredSil && (rrf2 && parseFloat(rrf2) <= 1 ? '0' : getSuggestedSIL(rrf2)) && canEdit && (
                                <button
                                  type="button"
                                  title="Auto-apply CCPS calculated residual SIL"
                                  onClick={() => handleLopaChange(sc._id, 'recommendationRequiredSil', rrf2 && parseFloat(rrf2) <= 1 ? '0' : getSuggestedSIL(rrf2), true)}
                                  style={{
                                    position: 'absolute',
                                    right: '2px',
                                    fontSize: '9px',
                                    padding: '1px 4px',
                                    background: '#7c3aed',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '3px',
                                    cursor: 'pointer'
                                  }}
                                >
                                  ⚡
                                </button>
                              )}
                            </div>
                          </td>
                          <td rowSpan={sc.consSpanCount}>
                            <AutoResizeTextarea
                              disabled={!canEdit}
                              dataGramm="false"
                              spellCheck={true}
                              placeholder="Add remarks / notes..."
                              value={sc.lopaData?.remarks || ''}
                              onChange={(e) => handleLopaChange(sc._id, 'remarks', e.target.value)}
                              onBlur={() => handleBlur(sc._id)}
                              minHeight={36}
                            />
                          </td>
                          {customCols.map(col => (
                            <td key={col.id} rowSpan={sc.consSpanCount}>
                              <AutoResizeTextarea
                                disabled={!canEdit}
                                dataGramm="false"
                                spellCheck={true}
                                value={(sc.lopaData || {})[col.id] || ''}
                                onChange={(e) => handleLopaChange(sc._id, col.id, e.target.value)}
                                onBlur={() => handleBlur(sc._id)}
                                minHeight={36}
                              />
                            </td>
                          ))}
                        </>
                      )}
                    </tr>
                  );
                }
                return rows;
              })}
            </tbody>
          </table>
        </div>

        {/* Fetch IPL Modal */}
        {fetchPickerState && (
          <div className="lopa-fetch-overlay" onClick={() => setFetchPickerState(null)}>
            <div className="lopa-fetch-modal" onClick={(e) => e.stopPropagation()}>
              <div className="lopa-fetch-modal-header">
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                    📥 Fetch IPL from Safeguards or BowTie Barriers
                  </h3>
                  <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                    Click any item to populate this IPL row (or add as a new IPL)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFetchPickerState(null)}
                  style={{
                    background: 'rgba(255,255,255,0.12)',
                    border: 'none',
                    color: '#fff',
                    width: '30px',
                    height: '30px',
                    borderRadius: '6px',
                    fontSize: '18px',
                    cursor: 'pointer'
                  }}
                >
                  ×
                </button>
              </div>
              <div className="lopa-fetch-modal-body">
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setFetchSourceTab('safeguards')}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontWeight: 700,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                      background: fetchSourceTab === 'safeguards' ? '#1d4ed8' : '#f8fafc',
                      color: fetchSourceTab === 'safeguards' ? '#ffffff' : '#334155'
                    }}
                  >
                    🛡️ Study Safeguards ({fetchableSafeguards.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFetchSourceTab('bowtie')}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontWeight: 700,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                      background: fetchSourceTab === 'bowtie' ? '#7c3aed' : '#f8fafc',
                      color: fetchSourceTab === 'bowtie' ? '#ffffff' : '#334155'
                    }}
                  >
                    🎀 BowTie Barriers ({fetchableBowtieBarriers.length})
                  </button>
                  <input
                    type="text"
                    placeholder="🔍 Filter safeguards or barriers..."
                    value={fetchSearch}
                    onChange={(e) => setFetchSearch(e.target.value)}
                    style={{
                      flex: 1,
                      minWidth: '180px',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12.5px'
                    }}
                  />
                </div>

                {fetchSourceTab === 'safeguards' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {fetchableSafeguards
                      .filter(sg => {
                        if (!fetchSearch.trim()) return true;
                        const q = fetchSearch.toLowerCase();
                        return sg.uniqueNo.toLowerCase().includes(q) || sg.description.toLowerCase().includes(q) || sg.nodeName.toLowerCase().includes(q);
                      })
                      .map(sg => (
                        <div key={sg.id} className="lopa-fetch-item">
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                              <span className="lopa-unique-badge">{sg.uniqueNo}</span>
                              {sg.type && (
                                <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '1px 6px', borderRadius: '4px', background: sg.type === 'P' ? '#dbeafe' : '#ede9fe', color: sg.type === 'P' ? '#1d4ed8' : '#6d28d9' }}>
                                  {sg.type === 'P' ? 'Preventive' : 'Mitigative'}
                                </span>
                              )}
                              <span style={{ fontSize: '11px', color: '#64748b' }}>{sg.nodeName}</span>
                            </div>
                            <div style={{ fontSize: '13px', fontWeight: 500 }}>{sg.description}</div>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                            <button
                              type="button"
                              className="lopa-mini-btn fetch"
                              onClick={() => applyFetchedIpl(fetchPickerState.scenarioId, fetchPickerState.iplIndex, 'replace', sg.description, sg.uniqueNo)}
                            >
                              Replace Current
                            </button>
                            <button
                              type="button"
                              className="lopa-mini-btn add"
                              onClick={() => applyFetchedIpl(fetchPickerState.scenarioId, fetchPickerState.iplIndex, 'add', sg.description, sg.uniqueNo)}
                            >
                              + Add as New IPL
                            </button>
                          </div>
                        </div>
                      ))}
                    {fetchableSafeguards.length === 0 && (
                      <div style={{ textAlign: 'center', padding: '24px', color: '#64748b', fontSize: '13px' }}>
                        No safeguards found in PHA Worksheet yet.
                      </div>
                    )}
                  </div>
                )}

                {fetchSourceTab === 'bowtie' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {fetchableBowtieBarriers
                      .filter(b => {
                        if (!fetchSearch.trim()) return true;
                        const q = fetchSearch.toLowerCase();
                        return b.uniqueNo.toLowerCase().includes(q) || b.description.toLowerCase().includes(q) || b.eventName.toLowerCase().includes(q);
                      })
                      .map(b => (
                        <div key={b.id} className="lopa-fetch-item">
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                              <span className="lopa-unique-badge" style={{ background: '#f5f3ff', color: '#6d28d9', borderColor: '#ddd6fe' }}>{b.uniqueNo}</span>
                              <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>{b.barrierType}</span>
                              <span style={{ fontSize: '11px', color: '#64748b' }}>Top Event: {b.eventName}</span>
                            </div>
                            <div style={{ fontSize: '13px', fontWeight: 500 }}>{b.description}</div>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                            <button
                              type="button"
                              className="lopa-mini-btn fetch"
                              onClick={() => applyFetchedIpl(fetchPickerState.scenarioId, fetchPickerState.iplIndex, 'replace', b.description, b.uniqueNo)}
                            >
                              Replace Current
                            </button>
                            <button
                              type="button"
                              className="lopa-mini-btn add"
                              onClick={() => applyFetchedIpl(fetchPickerState.scenarioId, fetchPickerState.iplIndex, 'add', b.description, b.uniqueNo)}
                            >
                              + Add as New IPL
                            </button>
                          </div>
                        </div>
                      ))}
                    {fetchableBowtieBarriers.length === 0 && (
                      <div style={{ textAlign: 'center', padding: '24px', color: '#64748b', fontSize: '13px' }}>
                        No BowTie barriers found in this study yet.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {isManageColumnsOpen && (
          <ManageColumnsModal
            studyId={study._id}
            registryType="lopa"
            onClose={() => setIsManageColumnsOpen(false)}
            onSave={(newCols) => {
              setColumns(newCols);
              setIsManageColumnsOpen(false);
            }}
          />
        )}

        {isTolerabilityModalOpen && (
          <TolerabilityMatrixModal
            studyId={study._id}
            studyCriteria={studyCriteria}
            onClose={() => setIsTolerabilityModalOpen(false)}
            onSaveMatrix={(newMatrix) => setTolerabilityMatrix(newMatrix)}
            onBatchApplyRtf={handleBatchApplyRtf}
            scenariosCount={scenarios.length}
          />
        )}

        <LopaHelpModal
          isOpen={isHelpModalOpen}
          onClose={() => setIsHelpModalOpen(false)}
        />
      </div>
    </StudyLayout>
  );
};

export default LOPAWorksheet;
