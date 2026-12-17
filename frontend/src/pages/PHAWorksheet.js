import React, { useState, useEffect, useMemo, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import AddScenarioModal from '../components/AddScenarioModal';
import AutocompleteTextarea from '../components/AutocompleteTextarea';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import ReportSettingsModal from '../components/ReportSettingsModal';
import AddRecommendationModal from '../components/AddRecommendationModal';
import { sortNodes, sortStudyScenarios, buildStudyRecommendationRegistry, buildStudySafeguardRegistry, normalizeRecText } from '../utils/recommendationUtils';
import { exportRecommendationsOnlyPDF } from '../utils/recommendationReportUtils';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import { getApiUrl } from '../utils/apiConfig';
import { parsePhaImportFile } from '../utils/phaExcelImport';

import './PHAWorksheet.css';

const API_BASE = getApiUrl();

export const DEFAULT_PHA_DEVIATIONS = [
  { num: 1, text: 'No/Less Flow' },
  { num: 2, text: 'More Flow' },
  { num: 3, text: 'Reverse Flow' },
  { num: 4, text: 'Mis-Directed Flow' },
  { num: 5, text: 'High Temperature' },
  { num: 6, text: 'Low Temperature' },
  { num: 7, text: 'High Level' },
  { num: 8, text: 'Low Level' },
  { num: 9, text: 'High Pressure' },
  { num: 10, text: 'Low Pressure' },
  { isHeader: true, text: 'Below to be used for once in a plant, not necessary in each node' },
  { num: 11, text: 'Maintenance' },
  { num: 12, text: 'Start-up / Shutdown' },
  { num: 13, text: 'Power Failure / Utility Failure' },
  { num: 14, text: 'DCS Failure' },
  { num: 15, text: 'Corrosion' },
  { num: 16, text: 'Leak' },
  { num: 17, text: 'Safety' },
  { num: 18, text: 'Other' }
];

export const isCorruptedDeviation = (str) => {
  if (!str) return false;
  const s = String(str).replace(/\s+/g, ' ').trim().toLowerCase();
  return s === 'of from to' || s === 'of from' || s === 'of to';
};

export const getCleanDeviationDisplay = (val) => {
  if (!val) return '';
  if (isCorruptedDeviation(val)) return '';
  return val;
};

export const parseExcelTSV = (text) => {
  if (!text || typeof text !== 'string') return [];
  const rawLines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (rawLines.length === 0) return [];

  // Parse lines into 2D grid
  const grid = rawLines.map(line => {
    if (line.includes('\t')) {
      return line.split('\t').map(c => c.trim().replace(/^"|"$/g, ''));
    }
    return line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
  });

  if (grid.length === 0) return [];

  const headerCandidates = grid[0].map(c => c.toLowerCase());
  const hasHeaders = headerCandidates.some(h => 
    h.includes('deviation') || h.includes('cause') || h.includes('consequence') || 
    h.includes('safeguard') || h.includes('recommendation') || h.includes('risk')
  );

  let dataRows = hasHeaders ? grid.slice(1) : grid;
  let colMap = {};

  if (hasHeaders) {
    headerCandidates.forEach((h, idx) => {
      if (h.includes('deviation') && colMap.deviation === undefined) colMap.deviation = idx;
      else if (h.includes('cause') && colMap.cause === undefined) colMap.cause = idx;
      else if (h.includes('immediate') && colMap.consImm === undefined) colMap.consImm = idx;
      else if (h.includes('ultimate') && colMap.consUlt === undefined) colMap.consUlt = idx;
      else if (h.includes('consequence') && colMap.consImm === undefined) colMap.consImm = idx;
      else if ((h === 'cat' || h.includes('category')) && colMap.category === undefined) colMap.category = idx;
      else if (h.includes('inherent') && h.includes('s') && colMap.inhS === undefined) colMap.inhS = idx;
      else if (h.includes('inherent') && h.includes('l') && colMap.inhL === undefined) colMap.inhL = idx;
      else if ((h.includes('safeguard') || h.includes('protection')) && !h.includes('additional') && colMap.safeguards === undefined) colMap.safeguards = idx;
      else if (h.includes('mitigated') && h.includes('s') && colMap.mitS === undefined) colMap.mitS = idx;
      else if (h.includes('mitigated') && h.includes('l') && colMap.mitL === undefined) colMap.mitL = idx;
      else if ((h.includes('recommendation') || h.includes('additional')) && colMap.recommendations === undefined) colMap.recommendations = idx;
      else if (h.includes('residual') && h.includes('s') && colMap.resS === undefined) colMap.resS = idx;
      else if (h.includes('residual') && h.includes('l') && colMap.resL === undefined) colMap.resL = idx;
      else if (h.includes('remark') && colMap.remarks === undefined) colMap.remarks = idx;
      else if (h.includes('status') && colMap.status === undefined) colMap.status = idx;
    });
  }

  return dataRows.map(row => {
    if (hasHeaders && Object.keys(colMap).length >= 2) {
      return {
        deviationText: colMap.deviation !== undefined ? row[colMap.deviation] || '' : '',
        causeDescription: colMap.cause !== undefined ? row[colMap.cause] || '' : '',
        consequencesImmediate: colMap.consImm !== undefined ? row[colMap.consImm] || '' : '',
        consequencesUltimate: colMap.consUlt !== undefined ? row[colMap.consUlt] || '' : '',
        category: colMap.category !== undefined ? row[colMap.category] || '' : '',
        severityInherent: colMap.inhS !== undefined ? row[colMap.inhS] : '',
        likelihoodInherent: colMap.inhL !== undefined ? row[colMap.inhL] : '',
        safeguards: colMap.safeguards !== undefined ? row[colMap.safeguards] || '' : '',
        severityMitigated: colMap.mitS !== undefined ? row[colMap.mitS] : '',
        likelihoodMitigated: colMap.mitL !== undefined ? row[colMap.mitL] : '',
        additionalProtection: colMap.recommendations !== undefined ? row[colMap.recommendations] || '' : '',
        severityResidual: colMap.resS !== undefined ? row[colMap.resS] : '',
        likelihoodResidual: colMap.resL !== undefined ? row[colMap.resL] : '',
        remarks: colMap.remarks !== undefined ? row[colMap.remarks] || '' : '',
        status: colMap.status !== undefined ? row[colMap.status] || 'Open' : 'Open'
      };
    }

    const firstColIsNumber = /^\d+(\.\d+)*$/.test(row[0]);
    const offset = firstColIsNumber ? 1 : 0;

    return {
      deviationText: row[offset] || '',
      causeDescription: row[offset + 1] || '',
      consequencesImmediate: row[offset + 2] || '',
      consequencesUltimate: row[offset + 3] || '',
      category: row[offset + 4] || '',
      severityInherent: row[offset + 5] || '',
      likelihoodInherent: row[offset + 6] || '',
      riskInherent: row[offset + 7] || '',
      safeguards: row[offset + 8] || '',
      severityMitigated: row[offset + 9] || '',
      likelihoodMitigated: row[offset + 10] || '',
      riskMitigated: row[offset + 11] || '',
      additionalProtection: row[offset + 12] || '',
      severityResidual: row[offset + 13] || '',
      likelihoodResidual: row[offset + 14] || '',
      riskResidual: row[offset + 15] || '',
      remarks: row[offset + 16] || '',
      status: row[offset + 17] || 'Open'
    };
  }).filter(r => r.deviationText || r.causeDescription || r.consequencesImmediate || r.safeguards);
};

export const scenariosToTSV = (scList) => {
  const headers = [
    'SR.',
    'DEVIATION',
    'CAUSE',
    'CONSEQUENCE (IMMEDIATE)',
    'CONSEQUENCE (ULTIMATE)',
    'CAT',
    'INHERENT S',
    'INHERENT L',
    'INHERENT RR',
    'EXISTING PROTECTION (SAFEGUARDS / IPLS / BARRIERS)',
    'MITIGATED S',
    'MITIGATED L',
    'MITIGATED RR',
    'RECOMMENDATIONS (ADDITIONAL PROTECTION)',
    'RESIDUAL S',
    'RESIDUAL L',
    'RESIDUAL RR',
    'REMARKS',
    'STATUS'
  ];

  const escapeCell = (c) => {
    const s = String(c === null || c === undefined ? '' : c).replace(/\r?\n/g, ' ');
    if (s.includes('\t') || s.includes('"')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = scList.map((sc, i) => {
    return [
      escapeCell(sc.badgeDev || (i + 1)),
      escapeCell(sc.deviationId?.deviationAuto || ''),
      escapeCell(sc.causeId?.description || ''),
      escapeCell(sc.consequencesImmediate || ''),
      escapeCell(sc.consequencesUltimate || ''),
      escapeCell(sc.category || ''),
      escapeCell(sc.severityInherent || ''),
      escapeCell(sc.likelihoodInherent || ''),
      escapeCell(sc.riskInherent || ''),
      escapeCell(sc.safeguards || ''),
      escapeCell(sc.severityMitigated || ''),
      escapeCell(sc.likelihoodMitigated || ''),
      escapeCell(sc.riskMitigated || ''),
      escapeCell(sc.additionalProtection || ''),
      escapeCell(sc.severityResidual || ''),
      escapeCell(sc.likelihoodResidual || ''),
      escapeCell(sc.riskResidual || ''),
      escapeCell(sc.remarks || ''),
      escapeCell(sc.status || 'Open')
    ].join('\t');
  });

  return [headers.join('\t'), ...rows].join('\r\n');
};




// A custom Select component that allows adding new options
const EditableSelect = ({ options, value, onChange, onBlur, className, style, placeholder , disabled}) => {
  const isPromptingRef = useRef(false);
  return (
    <select disabled={disabled}  
      className={className} 
      style={{
        fontSize: 'var(--pha-table-font-size, 13.5px)',
        fontFamily: 'inherit',
        cursor: 'pointer',
        appearance: 'auto',
        ...style
      }} 
      value={value || ''} 
      onChange={(e) => {
        if (e.target.value === '__ADD_NEW__') {
          isPromptingRef.current = true;
          const newVal = window.prompt(`Enter new ${placeholder || 'value'}:`);
          isPromptingRef.current = false;
          const trimmed = newVal ? newVal.trim() : '';
          if (trimmed) {
            onChange({ target: { value: trimmed } });
            if (onBlur) onBlur({ target: { value: trimmed } });
          }
        } else {
          onChange(e);
          if (onBlur) onBlur(e);
        }
      }}
      onBlur={(e) => {
        if (isPromptingRef.current || e.target.value === '__ADD_NEW__') return;
        if (onBlur) onBlur(e);
      }}
    >
      <option value="">{placeholder || ''}</option>
      {value && !options.includes(value) && <option value={value}>{value}</option>}
      {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
      <option value="__ADD_NEW__" style={{fontStyle: 'italic', color: '#2563eb'}}>+ Add New...</option>
    </select>
  );
};

const DEFAULT_COL_WIDTHS = {
  sr: 60,
  guideword: 180,
  parameter: 180,
  material: 200,
  from: 180,
  to: 180,
  deviation: 450,
  cause: 450,
  consImm: 400,
  consUlt: 400,
  cat: 120,
  riskS: 68,
  riskL: 68,
  riskRR: 90,
  protection: 450,
  safeType: 78,
  additional: 450,
  remarks: 300,
  status: 150,
  lopa: 75,
  bowtie: 82,
};

const MIN_COL_WIDTHS = {
  sr: 40,
  guideword: 90,
  parameter: 90,
  material: 90,
  from: 90,
  to: 90,
  deviation: 120,
  cause: 120,
  consImm: 100,
  consUlt: 100,
  cat: 60,
  riskS: 45,
  riskL: 45,
  riskRR: 60,
  protection: 120,
  safeType: 50,
  additional: 120,
  remarks: 90,
  status: 80,
  lopa: 50,
  bowtie: 50,
};

const COL_VAR_MAP = {
  sr: '--col-w-sr',
  guideword: '--col-w-guideword',
  parameter: '--col-w-parameter',
  material: '--col-w-material',
  from: '--col-w-from',
  to: '--col-w-to',
  deviation: '--col-w-deviation',
  cause: '--col-w-cause',
  consImm: '--col-w-cons-imm',
  consUlt: '--col-w-cons-ult',
  cat: '--col-w-cat',
  riskS: '--col-w-risk-s',
  riskL: '--col-w-risk-l',
  riskRR: '--col-w-risk-rr',
  protection: '--col-w-protection',
  safeType: '--col-w-safe-type',
  additional: '--col-w-additional',
  remarks: '--col-w-remarks',
  status: '--col-w-status',
  lopa: '--col-w-lopa',
  bowtie: '--col-w-bowtie',
};

const PHAWorksheet = ({ study, onBack, onNavigate, theme, toggleTheme , canEdit}) => {
  const [nodes, setNodes] = useState([]);
  const [riskCriteria, setRiskCriteria] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [suggestionSyncTick, setSuggestionSyncTick] = useState(0);
  const pendingSavesRef = useRef(new Set());
  const tableRef = useRef(null);
  const scenariosRef = useRef([]);
  const nodesRef = useRef([]);

  const {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    clearDirty,
    trackAutoSave,
    handleManualSave
  } = useManualSave({ enabled: !!canEdit });

  const [columnWidths, setColumnWidths] = useState(() => {
    try {
      const saved = localStorage.getItem('pha_worksheet_col_widths');
      if (saved) {
        return { ...DEFAULT_COL_WIDTHS, ...JSON.parse(saved) };
      }
    } catch (err) {
      console.error('Failed to load saved column widths', err);
    }
    return DEFAULT_COL_WIDTHS;
  });

  const columnWidthsRef = useRef(columnWidths);
  useEffect(() => {
    columnWidthsRef.current = columnWidths;
  }, [columnWidths]);

  const handleResizeStart = (e, colKey) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = columnWidthsRef.current[colKey] || DEFAULT_COL_WIDTHS[colKey] || 200;
    const minWidth = MIN_COL_WIDTHS[colKey] || 60;
    const cssVarName = COL_VAR_MAP[colKey];
    let latestWidth = startWidth;

    document.body.classList.add('resizing-columns');

    const onMouseMove = (moveEvent) => {
      const delta = moveEvent.clientX - startX;
      const newWidth = Math.max(minWidth, Math.min(1800, Math.round(startWidth + delta)));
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
          localStorage.setItem('pha_worksheet_col_widths', JSON.stringify(next));
        } catch (err) {
          console.error('Failed to save col widths', err);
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
    const startWidth = columnWidthsRef.current[colKey] || DEFAULT_COL_WIDTHS[colKey] || 200;
    const minWidth = MIN_COL_WIDTHS[colKey] || 60;
    const cssVarName = COL_VAR_MAP[colKey];
    let latestWidth = startWidth;

    document.body.classList.add('resizing-columns');

    const onTouchMove = (moveEvent) => {
      if (!moveEvent.touches || moveEvent.touches.length === 0) return;
      const delta = moveEvent.touches[0].clientX - startX;
      const newWidth = Math.max(minWidth, Math.min(1800, Math.round(startWidth + delta)));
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
          localStorage.setItem('pha_worksheet_col_widths', JSON.stringify(next));
        } catch (err) {
          console.error('Failed to save col widths', err);
        }
        return next;
      });
    };

    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
  };

  const handleResetColWidth = (colKey) => {
    const defaultW = DEFAULT_COL_WIDTHS[colKey];
    if (!defaultW) return;
    const cssVarName = COL_VAR_MAP[colKey];
    if (tableRef.current && cssVarName) {
      tableRef.current.style.setProperty(cssVarName, `${defaultW}px`);
    }
    setColumnWidths(prev => {
      const next = { ...prev, [colKey]: defaultW };
      try {
        localStorage.setItem('pha_worksheet_col_widths', JSON.stringify(next));
      } catch (err) {
        console.error(err);
      }
      return next;
    });
  };

  const handleResetAllColWidths = () => {
    Object.entries(DEFAULT_COL_WIDTHS).forEach(([colKey, defaultW]) => {
      const cssVarName = COL_VAR_MAP[colKey];
      if (tableRef.current && cssVarName) {
        tableRef.current.style.setProperty(cssVarName, `${defaultW}px`);
      }
    });
    setColumnWidths(DEFAULT_COL_WIDTHS);
    try {
      localStorage.removeItem('pha_worksheet_col_widths');
    } catch (err) {
      console.error(err);
    }
  };

  const tableColStyles = useMemo(() => {
    const styles = {};
    Object.entries(columnWidths).forEach(([key, val]) => {
      const varName = COL_VAR_MAP[key];
      if (varName && typeof val === 'number') {
        styles[varName] = `${val}px`;
      }
    });
    return styles;
  }, [columnWidths]);

  const renderColResizer = (colKey) => (
    <div
      className="col-resizer"
      onMouseDown={(e) => handleResizeStart(e, colKey)}
      onTouchStart={(e) => handleResizeTouchStart(e, colKey)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        handleResetColWidth(colKey);
      }}
      title={`Width: ${columnWidths[colKey] || DEFAULT_COL_WIDTHS[colKey]}px (Drag to resize, double-click to reset)`}
    />
  );

  const trackSave = (promise) => {
    if (!promise || typeof promise.then !== 'function') return promise;
    pendingSavesRef.current.add(promise);
    const cleanup = () => pendingSavesRef.current.delete(promise);
    promise.then(cleanup, cleanup);
    return promise;
  };

  const navigateAfterFlushing = async (tab) => {
    const saveResult = await handleManualSave();
    if (saveResult && saveResult.ok === false) {
      const msg = saveResult.error ? `\n\nReason: ${saveResult.error}` : '';
      const proceed = window.confirm(
        `⚠️ Some worksheet changes could not be saved to the server.${msg}\n\nClick "OK" to leave anyway (unsaved edits may be lost), or "Cancel" to stay and retry saving.`
      );
      if (!proceed) return;
    }
    if (study?._id && selectedNodeId) {
      try { localStorage.setItem(`pha_last_node_${study._id}`, selectedNodeId); } catch (e) {}
    }
    if (pendingSavesRef.current.size > 0) {
      await Promise.allSettled(Array.from(pendingSavesRef.current));
    }
    onNavigate(tab);
  };

  useEffect(() => {
    if (study?._id && selectedNodeId) {
      try {
        localStorage.setItem(`pha_last_node_${study._id}`, selectedNodeId);
      } catch (e) {}
    }
  }, [study?._id, selectedNodeId]);
  const [scenarios, setScenarios] = useState([]);
  useEffect(() => {
    scenariosRef.current = scenarios;
    const timer = setTimeout(() => {
      setSuggestionSyncTick(t => t + 1);
    }, 1500);
    return () => clearTimeout(timer);
  }, [scenarios]);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalInitialData] = useState({ deviationId: '', causeId: '' });
  const [selectedRowIds, setSelectedRowIds] = useState([]);
  const [allDeviations, setAllDeviations] = useState([]);
  const [allCauses, setAllCauses] = useState([]);
  const [showReportSettings, setShowReportSettings] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importMode, setImportMode] = useState('append');
  const [newNodeName, setNewNodeName] = useState('');
  const [isFocusMode, setIsFocusMode] = useState(() => {
    const saved = localStorage.getItem('pha_focus_mode');
    return saved !== null ? saved === 'true' : false;
  });
  const [hideDecomposition, setHideDecomposition] = useState(() => {
    const saved = localStorage.getItem('pha_hide_decomposition');
    return saved !== null ? saved === 'true' : true;
  });
  const isDecompositionHidden = isFocusMode || hideDecomposition;
  const [recModalConfig, setRecModalConfig] = useState({ isOpen: false, targetScenario: null });
  const [allStudyRecommendations, setAllStudyRecommendations] = useState([]);
  const [allStudyScenarios, setAllStudyScenarios] = useState([]);
  const [clipboardScenarios, setClipboardScenarios] = useState(() => {
    try {
      const stored = localStorage.getItem('psm_pha_clipboard_scenarios');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed.scenarios)) return parsed.scenarios;
      }
      return [];
    } catch (e) {
      return [];
    }
  });
  const [undoStack, setUndoStack] = useState([]);
  const [undoToast, setUndoToast] = useState(null);
  const [recentlyDeleted, setRecentlyDeleted] = useState(() => {
    try {
      const saved = localStorage.getItem(`pha_trash_${study?._id}`);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [showRecentlyDeletedModal, setShowRecentlyDeletedModal] = useState(false);
  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0, scenario: null });

  // Text size control for worksheet table
  const DEFAULT_FONT_SIZE = 13.5;
  const [fontSize, setFontSize] = useState(() => {
    try {
      const saved = localStorage.getItem('pha_font_size');
      return saved ? parseFloat(saved) : DEFAULT_FONT_SIZE;
    } catch (e) {
      return DEFAULT_FONT_SIZE;
    }
  });

  const handleIncreaseFontSize = () => {
    setFontSize(prev => {
      const next = Math.min(22, Math.round((prev + 1) * 10) / 10);
      try { localStorage.setItem('pha_font_size', next); } catch (e) {}
      return next;
    });
  };

  const handleDecreaseFontSize = () => {
    setFontSize(prev => {
      const next = Math.max(10, Math.round((prev - 1) * 10) / 10);
      try { localStorage.setItem('pha_font_size', next); } catch (e) {}
      return next;
    });
  };

  const handleResetFontSize = () => {
    setFontSize(DEFAULT_FONT_SIZE);
    try { localStorage.setItem('pha_font_size', DEFAULT_FONT_SIZE); } catch (e) {}
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      // Alt + '=' or Alt + '+'
      if (e.altKey && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        handleIncreaseFontSize();
      }
      // Alt + '-' or Alt + '_'
      if (e.altKey && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        handleDecreaseFontSize();
      }
      // Alt + '0'
      if (e.altKey && e.key === '0') {
        e.preventDefault();
        handleResetFontSize();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (study?._id) {
      try {
        localStorage.setItem(`pha_trash_${study._id}`, JSON.stringify(recentlyDeleted.slice(0, 50)));
      } catch (e) {
        console.warn('Failed to save recently deleted to localStorage', e);
      }
    }
  }, [recentlyDeleted, study?._id]);

  // Extract unique text from all scenarios for autocomplete (debounced via suggestionSyncTick so typing stays instant)
  const uniqueSuggestions = useMemo(() => {
    const dev = new Set();
    const causes = new Set();
    const consImm = new Set();
    const consUlt = new Set();
    const prots = new Set();
    const recs = new Set();

    const processText = (text, set) => {
      if (!text) return;
      const t = text.trim();
      set.add(t); // Add the full phrase
      // Add individual words (length > 2)
      const words = t.split(/[\s,.;:()]+/);
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w.length > 2 && isNaN(w)) set.add(w);
      }
    };

    const currentScenarios = scenariosRef.current || scenarios;
    currentScenarios.forEach(sc => {
      processText(sc.deviationId?.deviationAuto, dev);
      processText(sc.causeId?.description, causes);
      processText(sc.consequencesImmediate, consImm);
      processText(sc.consequencesUltimate, consUlt);
      processText(sc.presentProtection, prots);
      processText(sc.additionalProtection, recs);
    });

    return {
      deviations: Array.from(dev),
      causes: Array.from(causes),
      consImm: Array.from(consImm),
      consUlt: Array.from(consUlt),
      prots: Array.from(prots),
      recs: Array.from(recs)
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestionSyncTick, scenarios.length]);

  // Combined 18 default deviations + any custom study deviations
  const deviationSuggestions = useMemo(() => {
    const list = [...DEFAULT_PHA_DEVIATIONS];
    const custom = uniqueSuggestions.deviations.filter(d => 
      !DEFAULT_PHA_DEVIATIONS.some(def => def.text && def.text.toLowerCase() === d.toLowerCase())
    );
    if (custom.length > 0) {
      list.push({ isHeader: true, text: 'Additional Study Deviations' });
      custom.forEach((cText, idx) => {
        list.push({ num: 18 + idx + 1, text: cText });
      });
    }
    return list;
  }, [uniqueSuggestions.deviations]);

  const hasRecommendationForConsGroup = (scList, consGroupId, targetScId) => {
    if (!scList || scList.length === 0) return false;
    if (consGroupId) {
      return scList.some(s => s.consequenceGroupId === consGroupId && s.additionalProtection && s.additionalProtection.trim() !== '');
    }
    const target = scList.find(s => s._id === targetScId);
    return !!(target?.additionalProtection && target.additionalProtection.trim() !== '');
  };

  // Only re-sort/re-index study recommendations & safeguards when order/grouping/protection text actually changes
  const protectionSignature = useMemo(
    () => scenarios.map(s => `${s._id}|${s.order ?? ''}|${s.recommendationGroupId || ''}|${s.safeguardGroupId || ''}|${s.additionalProtection || ''}|${s.presentProtection || ''}`).join('\n'),
    [scenarios]
  );

  const { studyRecNumberMap, nextRecNo, studySafeNumberMap } = useMemo(() => {
    const activeScenarios = scenariosRef.current || scenarios;
    const currentScMap = new Map(activeScenarios.map(s => [s._id, s]));
    const baseList = (allStudyScenarios && allStudyScenarios.length > 0) ? allStudyScenarios : activeScenarios;
    let combined = baseList.map(s => currentScMap.get(s._id) || s);

    const combinedIds = new Set(combined.map(s => s._id));
    activeScenarios.forEach(s => {
      if (!combinedIds.has(s._id)) {
        combined.push(s);
      }
    });

    const sortedStudy = sortStudyScenarios(combined, nodes);
    const registry = buildStudyRecommendationRegistry(sortedStudy);
    const safeRegistry = buildStudySafeguardRegistry(sortedStudy);
    return {
      studyRecNumberMap: registry.studyRecMap,
      nextRecNo: registry.nextRecNo,
      studySafeNumberMap: safeRegistry.studySafeMap
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allStudyScenarios, nodes, protectionSignature]);

  // Group scenarios visually by Deviation and Cause in a single O(N) pass
  const processedScenarios = useMemo(() => {
    if (!scenarios || scenarios.length === 0) return [];
    
    const getConsKey = (s) => s.consequenceGroupId || s._id;
    const getSafeKey = (s) => s.safeguardGroupId || s._id;

    // Track the first appearance index of each deviation, cause, and consequence group.
    // Scenarios from backend are already sorted by order: 1.
    // This maintains visual continuity without disrupting insertion sequence or sorting by random ObjectIds.
    const devFirstIndex = new Map();
    const causeFirstIndex = new Map();
    const consFirstIndex = new Map();

    scenarios.forEach((s, idx) => {
      const dId = s.deviationId?._id || (typeof s.deviationId === 'string' ? s.deviationId : '') || '';
      const cId = s.causeId?._id || (typeof s.causeId === 'string' ? s.causeId : '') || '';
      const ck = `${dId}_${cId}`;
      const consK = `${ck}_${getConsKey(s)}`;
      if (!devFirstIndex.has(dId)) devFirstIndex.set(dId, idx);
      if (!causeFirstIndex.has(ck)) causeFirstIndex.set(ck, idx);
      if (!consFirstIndex.has(consK)) consFirstIndex.set(consK, idx);
    });

    // Sort scenarios by deviation sequence then cause sequence so they ALWAYS group correctly,
    // Respect order within the group and add stable tie-breaker (_id) to prevent rows from swapping order during typing
    const sortedScenarios = [...scenarios].sort((a, b) => {
      const devA = a.deviationId?._id || (typeof a.deviationId === 'string' ? a.deviationId : '') || '';
      const devB = b.deviationId?._id || (typeof b.deviationId === 'string' ? b.deviationId : '') || '';
      const devDiff = (devFirstIndex.get(devA) ?? 0) - (devFirstIndex.get(devB) ?? 0);
      if (devDiff !== 0) return devDiff;

      const causeA = a.causeId?._id || (typeof a.causeId === 'string' ? a.causeId : '') || '';
      const causeB = b.causeId?._id || (typeof b.causeId === 'string' ? b.causeId : '') || '';
      const causeKeyA = `${devA}_${causeA}`;
      const causeKeyB = `${devB}_${causeB}`;
      const causeDiff = (causeFirstIndex.get(causeKeyA) ?? 0) - (causeFirstIndex.get(causeKeyB) ?? 0);
      if (causeDiff !== 0) return causeDiff;

      const consKeyA = `${causeKeyA}_${getConsKey(a)}`;
      const consKeyB = `${causeKeyB}_${getConsKey(b)}`;
      const consDiff = (consFirstIndex.get(consKeyA) ?? 0) - (consFirstIndex.get(consKeyB) ?? 0);
      if (consDiff !== 0) return consDiff;

      const orderA = typeof a.order === 'number' ? a.order : 0;
      const orderB = typeof b.order === 'number' ? b.order : 0;
      if (orderA !== orderB) return orderA - orderB;

      const idA = a._id || '';
      const idB = b._id || '';
      return idA.localeCompare(idB);
    });

    const result = new Array(sortedScenarios.length);
    let devNum = 0;
    let causeNum = 0;
    let consNum = 0;
    let safeNum = 0;
    let currentDevStart = 0;
    let currentCauseStart = 0;
    let currentConsStart = 0;
    let currentSafeStart = 0;
    let currentRecStart = 0;

    for (let i = 0; i < sortedScenarios.length; i++) {
      const sc = sortedScenarios[i];
      const prevSc = i > 0 ? sortedScenarios[i - 1] : null;

      const isNewDev = !prevSc || sc.deviationId?._id !== prevSc.deviationId?._id;
      const isNewCause = isNewDev || sc.causeId?._id !== prevSc.causeId?._id;
      const isNewCons = isNewCause || getConsKey(sc) !== getConsKey(prevSc);
      const isNewSafe = isNewCons || getSafeKey(sc) !== getSafeKey(prevSc);

      let isNewRec = isNewCons;
      if (!isNewRec && prevSc) {
        if (sc.recommendationGroupId) {
          isNewRec = sc.recommendationGroupId !== prevSc.recommendationGroupId;
        } else if (sc.additionalProtection && sc.additionalProtection.trim() !== '') {
          if (!prevSc.additionalProtection || prevSc.additionalProtection.trim() === '') {
            isNewRec = true;
          } else if (sc.additionalProtection.trim() !== prevSc.additionalProtection.trim()) {
            isNewRec = true;
          }
        }
      }

      if (isNewDev) {
        currentDevStart = i;
        devNum++;
        causeNum = 0;
      }
      if (isNewCause) {
        currentCauseStart = i;
        causeNum++;
        consNum = 0;
      }
      if (isNewCons) {
        currentConsStart = i;
        consNum++;
        safeNum = 0;
      }
      if (isNewSafe) {
        currentSafeStart = i;
        safeNum++;
      }
      if (isNewRec) {
        currentRecStart = i;
      }

      const recText = (sc.additionalProtection || '').trim();
      const displayRecNo = recText !== ''
        ? (studyRecNumberMap.get(normalizeRecText(recText)) || nextRecNo)
        : '';

      const safeText = (sc.presentProtection || '').trim();
      const displaySafeNo = safeText !== ''
        ? (studySafeNumberMap.get(normalizeRecText(safeText)) || '')
        : '';

      result[i] = {
        ...sc,
        isNewDev,
        devSpanCount: 0,
        isNewCause,
        causeSpanCount: 0,
        isNewCons,
        consSpanCount: 0,
        isNewSafe,
        safeSpanCount: 0,
        isNewRec,
        recSpanCount: 0,
        badgeDev: `${devNum}`,
        badgeCause: `${devNum}.${causeNum}`,
        badgeCons: `${devNum}.${causeNum}.${consNum}`,
        badgeSafe: `${devNum}.${causeNum}.${consNum}.${safeNum}`,
        displayRecNo,
        displaySafeNo
      };

      result[currentDevStart].devSpanCount++;
      result[currentCauseStart].causeSpanCount++;
      result[currentConsStart].consSpanCount++;
      result[currentSafeStart].safeSpanCount++;
      result[currentRecStart].recSpanCount++;
    }

    return result;
  }, [scenarios, studyRecNumberMap, studySafeNumberMap, nextRecNo]);

  const hasAnyBowtie = useMemo(
    () => scenarios.some(s => !!s.isBowtie || (s.safeguardType && s.safeguardType !== '') || (s.additionalProtectionType && s.additionalProtectionType !== '')),
    [scenarios]
  );

  const uniqueDropdownOptions = useMemo(() => {
    const guidewords = new Set();
    const parameters = new Set();
    const materials = new Set();
    const equipments = new Set();
    const instruments = new Set();

    const currentScenarios = scenariosRef.current || scenarios;
    currentScenarios.forEach(sc => {
      if (sc.deviationId) {
        if (sc.deviationId.guidewords) guidewords.add(sc.deviationId.guidewords);
        if (sc.deviationId.parameter) parameters.add(sc.deviationId.parameter);
        if (sc.deviationId.processFlowMaterial) materials.add(sc.deviationId.processFlowMaterial);
        if (sc.deviationId.locationFrom) equipments.add(sc.deviationId.locationFrom);
        if (sc.deviationId.locationTo) instruments.add(sc.deviationId.locationTo);
      }
      if (sc.causeId) {
        if (sc.causeId.equipment) equipments.add(sc.causeId.equipment);
        if (sc.causeId.instrument) instruments.add(sc.causeId.instrument);
      }
    });

    allDeviations.forEach(dev => {
      if (dev.guidewords) guidewords.add(dev.guidewords);
      if (dev.parameter) parameters.add(dev.parameter);
      if (dev.processFlowMaterial) materials.add(dev.processFlowMaterial);
      if (dev.locationFrom) equipments.add(dev.locationFrom);
      if (dev.locationTo) instruments.add(dev.locationTo);
    });

    allCauses.forEach(cause => {
      if (cause.equipment) equipments.add(cause.equipment);
      if (cause.instrument) instruments.add(cause.instrument);
    });

    nodes.forEach(node => {
      if (node.equipments) {
        node.equipments.forEach(eq => {
          if (eq.tagNo) equipments.add(eq.tagNo);
        });
      }
    });

    return {
      guidewords: Array.from(guidewords).sort(),
      parameters: Array.from(parameters).sort(),
      materials: Array.from(materials).sort(),
      equipments: Array.from(equipments).sort(),
      instruments: Array.from(instruments).sort()
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDeviations, allCauses, nodes, suggestionSyncTick, scenarios.length]);

  useEffect(() => {
    fetchNodes();
    fetchRiskCriteria();
    fetchAllDeviations();
    fetchAllCauses();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study._id]);

  // Toggle crazy-focus-mode on body
  useEffect(() => {
    if (isFocusMode) {
      document.body.classList.add('crazy-focus-mode');
    } else {
      document.body.classList.remove('crazy-focus-mode');
    }
    return () => {
      document.body.classList.remove('crazy-focus-mode');
    };
  }, [isFocusMode]);

  useEffect(() => {
    const styleId = 'crazy-focus-style';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.innerHTML = `
        /* Crazy Focus Mode Animations */
        .study-radial-sidebar, .pha-metadata-flush, .pha-toolbar-flush {
          transition: all 0.8s cubic-bezier(0.68, -0.6, 0.32, 1.6) !important;
          transform-origin: top left;
        }

        body.crazy-focus-mode .study-radial-sidebar {
          transform: translateX(-200%) rotate(-45deg) scale(0.2) !important;
          opacity: 0 !important;
          pointer-events: none !important;
          position: absolute !important;
        }

        body.crazy-focus-mode .pha-metadata-flush {
          transform: translateY(-200%) scale(0.5) rotate(10deg) !important;
          opacity: 0 !important;
          pointer-events: none !important;
          position: absolute !important;
        }

        .pha-container-flush {
          transition: all 0.8s cubic-bezier(0.25, 1, 0.5, 1) !important;
        }

        body.crazy-focus-mode .study-main-layout {
          padding: 0 !important;
          margin: 0 !important;
        }

        body.crazy-focus-mode .study-layout-container {
          padding: 0 !important;
          margin: 0 !important;
        }

        body.crazy-focus-mode .pha-container-flush {
          padding: 0 !important;
          margin: 0 !important;
          width: 100vw !important;
          height: 100vh !important;
          max-width: 100vw !important;
        }

        body.crazy-focus-mode .pha-worksheet-scroll-container {
          height: calc(100vh - 50px) !important;
          max-height: calc(100vh - 50px) !important;
          border-radius: 0 !important;
          border: none !important;
        }

        body.crazy-focus-mode .w-guideword,
        body.crazy-focus-mode .w-parameter,
        body.crazy-focus-mode .w-material,
        body.crazy-focus-mode .w-from,
        body.crazy-focus-mode .w-to {
          display: none !important;
        }
      `;
      document.head.appendChild(style);
    }
  }, []);

  const fetchRiskCriteria = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/risk-criteria/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setRiskCriteria(await res.json());
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAllDeviations = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/deviations/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setAllDeviations(await res.json());
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAllCauses = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/causes/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setAllCauses(await res.json());
    } catch (e) {
      console.error(e);
    }
  };

  const fetchStudyRecommendations = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/scenarios/${study._id}?summary=true`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const scs = await res.json();
        setAllStudyScenarios(scs);

        const sortedScs = sortStudyScenarios(scs, nodes);
        const { uniqueRecommendations } = buildStudyRecommendationRegistry(sortedScs);

        const recList = uniqueRecommendations.map(u => ({
          text: u.additionalProtection,
          recommendationNo: u.displayRecNo,
          nodeName: u.nodeNames?.join(', ') || u.nodeId?.description || ''
        }));
        setAllStudyRecommendations(recList);
      }
    } catch (err) {
      console.error('Failed to fetch all study recommendations:', err);
    }
  };

  useEffect(() => {
    fetchStudyRecommendations();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study._id, nodes.length]);

  useEffect(() => {
    if (selectedNodeId) {
      fetchScenarios(selectedNodeId);
    } else {
      setScenarios([]);
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId]);

  const fetchNodes = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE}/api/nodes/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setNodes(data);
        if (data.length > 0) {
          const targetNodeId = localStorage.getItem('targetNodeId');
          const lastNodeId = study?._id ? localStorage.getItem(`pha_last_node_${study._id}`) : null;
          if (targetNodeId && data.some(n => n._id === targetNodeId)) {
            setSelectedNodeId(targetNodeId);
            if (!localStorage.getItem('targetScenarioId')) {
              localStorage.removeItem('targetNodeId');
            }
          } else if (lastNodeId && data.some(n => n._id === lastNodeId)) {
            setSelectedNodeId(lastNodeId);
          } else {
            setSelectedNodeId(data[0]._id);
          }
        } else {
          setLoading(false);
        }
      }
    } catch (error) {
      console.error('Failed to fetch nodes:', error);
      setLoading(false);
    }
  };

  const fetchScenarios = async (nodeId, showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE}/api/scenarios/${study._id}?nodeId=${nodeId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        let data = await response.json();
        
        // Auto-heal any corrupted "of from to" deviations in data
        const selectableDevs = DEFAULT_PHA_DEVIATIONS.filter(d => !d.isHeader);
        let uniqueDevIdx = 0;
        const seenDevMap = new Map();
        
        data = data.map(sc => {
          if (!sc.deviationId) return sc;
          const devId = sc.deviationId._id || sc.deviationId;
          const devText = sc.deviationId.deviationAuto || '';
          const isCorrupted = isCorruptedDeviation(devText);
          
          if (!seenDevMap.has(devId)) {
            let assignedText = devText;
            if (isCorrupted) {
              if (uniqueDevIdx < selectableDevs.length) {
                assignedText = selectableDevs[uniqueDevIdx].text;
                // Sync to DB in background
                const apiUrl = API_BASE;
                fetch(`${apiUrl}/api/deviations/${devId}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                  body: JSON.stringify({ deviationAuto: assignedText, parameter: assignedText })
                }).catch(() => {});
              } else {
                assignedText = '';
              }
            }
            seenDevMap.set(devId, assignedText);
            uniqueDevIdx++;
          }
          
          return {
            ...sc,
            deviationId: {
              ...sc.deviationId,
              deviationAuto: seenDevMap.get(devId)
            }
          };
        });

        scenariosRef.current = data;
        setScenarios(data);
        setSuggestionSyncTick(t => t + 1);

        const targetScenarioId = localStorage.getItem('targetScenarioId');
        if (targetScenarioId) {
          setSelectedRowIds([targetScenarioId]);
          setTimeout(() => {
            const row = document.getElementById(`scenario-row-${targetScenarioId}`);
            if (row) {
               row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            localStorage.removeItem('targetNodeId');
            localStorage.removeItem('targetScenarioId');
          }, 300);
        }
      }
    } catch (error) {
      console.error('Failed to fetch scenarios:', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  // Insert a newly saved scenario into local state directly without re-fetching all rows
  const insertScenarioLocally = (newScenario, insertAfterId = null, insertBeforeId = null) => {
    if (!newScenario) return;
    const applyInsert = (prev) => {
      if (prev.some(s => s._id === newScenario._id)) {
        return prev.map(s => s._id === newScenario._id ? newScenario : s);
      }
      let nextList = [...prev];
      if (insertAfterId) {
        const idx = nextList.findIndex(s => s._id === insertAfterId);
        if (idx !== -1) {
          const targetOrder = nextList[idx].order || 0;
          nextList = nextList.map(s => {
            if (s._id !== newScenario._id && typeof s.order === 'number' && s.order > targetOrder) {
              return { ...s, order: s.order + 1 };
            }
            return s;
          });
          nextList.splice(idx + 1, 0, newScenario);
          return nextList;
        }
      } else if (insertBeforeId) {
        const idx = nextList.findIndex(s => s._id === insertBeforeId);
        if (idx !== -1) {
          const targetOrder = nextList[idx].order || 1;
          nextList = nextList.map(s => {
            if (s._id !== newScenario._id && typeof s.order === 'number' && s.order >= targetOrder) {
              return { ...s, order: s.order + 1 };
            }
            return s;
          });
          nextList.splice(idx, 0, newScenario);
          return nextList;
        }
      }
      return [...nextList, newScenario];
    };
    scenariosRef.current = applyInsert(scenariosRef.current || []);
    setScenarios(applyInsert);
  };

  const getRiskColor = (sVal, lVal) => {
    const s = parseInt(sVal);
    const l = parseInt(lVal);
    if (!s || !l || !riskCriteria) return 'transparent';
    const cell = riskCriteria.matrixCells.find(c => c.severityLevel === s && c.likelihoodLevel === l);
    if (!cell) return 'transparent';
    const cat = riskCriteria.riskCategories.find(c => c.name === cell.category);
    return cat ? cat.color : 'transparent';
  };

  const calculateRiskScore = (sVal, lVal) => {
    const s = parseInt(sVal);
    const l = parseInt(lVal);
    if (isNaN(s) || isNaN(l) || !s || !l) return '';
    if (riskCriteria?.matrixCells) {
      const cell = riskCriteria.matrixCells.find(
        c => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l)
      );
      if (cell && cell.score) return String(cell.score);
    }
    return String(s * l);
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

  const sanitizeBowtieType = (val) => (val === 'P' || val === 'M' ? val : '');

  const sanitizeRiskData = (rd) => {
    if (!rd || typeof rd !== 'object') return {};
    const out = {};
    Object.entries(rd).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        out[k] = typeof v === 'string' ? v : String(v);
      }
    });
    return out;
  };

  const buildScenarioSavePayload = (sc) => ({
    consequenceCategory: sc.consequenceCategory || '',
    consequencesImmediate: sc.consequencesImmediate || '',
    consequencesUltimate: sc.consequencesUltimate || '',
    inherentRiskS: sc.inherentRiskS || '',
    inherentRiskL: sc.inherentRiskL || '',
    inherentRiskRR: sc.inherentRiskRR || '',
    presentProtection: sc.presentProtection || '',
    safeguardType: sanitizeBowtieType(sc.safeguardType),
    mitigatedRiskS: sc.mitigatedRiskS || '',
    mitigatedRiskL: sc.mitigatedRiskL || '',
    mitigatedRiskRR: sc.mitigatedRiskRR || '',
    residualRiskS: sc.residualRiskS || '',
    residualRiskL: sc.residualRiskL || '',
    residualRiskRR: sc.residualRiskRR || '',
    additionalProtection: sc.additionalProtection || '',
    additionalProtectionType: sanitizeBowtieType(sc.additionalProtectionType),
    recommendationNo: sc.recommendationNo || '',
    remarks: sc.remarks || '',
    remarksColor: sc.remarksColor || '',
    status: sc.status || '',
    riskData: sanitizeRiskData(sc.riskData)
  });

  const saveScenarioById = (scenarioId, fallbackScenario = null) => {
    const latest = scenariosRef.current.find(s => s._id === scenarioId) || fallbackScenario;
    if (!latest) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/scenarios/${scenarioId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(buildScenarioSavePayload(latest))
    });
  };

  const handleCellChange = (id, field, value) => {
    const currentList = scenariosRef.current || [];
    const targetSc = currentList.find(s => s._id === id);
    const isConsGroupField = ['consequenceCategory', 'consequencesImmediate', 'consequencesUltimate', 'inherentRiskS', 'inherentRiskL', 'mitigatedRiskS', 'mitigatedRiskL', 'residualRiskS', 'residualRiskL'].includes(field);
    const isSafeGroupField = ['presentProtection', 'safeguardType'].includes(field);
    const isRecGroupField = ['additionalProtection', 'additionalProtectionType'].includes(field);
    const targetConsGroupId = (isConsGroupField && targetSc?.consequenceGroupId) ? targetSc.consequenceGroupId : null;
    const targetSafeGroupId = (isSafeGroupField && targetSc?.safeguardGroupId) ? targetSc.safeguardGroupId : null;
    const targetRecGroupId = (isRecGroupField && targetSc?.recommendationGroupId) ? targetSc.recommendationGroupId : null;

    const applyFieldUpdate = (prev) => {
      const hasRecInGroup = hasRecommendationForConsGroup(prev, targetConsGroupId, id);
      return prev.map(sc => {
        if (sc._id === id || (targetConsGroupId && sc.consequenceGroupId === targetConsGroupId) || (targetSafeGroupId && sc.safeguardGroupId === targetSafeGroupId) || (targetRecGroupId && sc.recommendationGroupId === targetRecGroupId)) {
          const updatedSc = { ...sc, [field]: value };
          if (field === 'remarksColor') {
            updatedSc.riskData = { ...(sc.riskData || {}), remarksColor: value };
          }
          
          if (field === 'inherentRiskS' || field === 'inherentRiskL') {
            if (field === 'inherentRiskS') {
              if (!updatedSc.mitigatedRiskS || updatedSc.mitigatedRiskS === sc.inherentRiskS) {
                updatedSc.mitigatedRiskS = value;
              }
              if (hasRecInGroup) {
                if (!updatedSc.residualRiskS || updatedSc.residualRiskS === sc.inherentRiskS || updatedSc.residualRiskS === sc.mitigatedRiskS) {
                  updatedSc.residualRiskS = updatedSc.mitigatedRiskS || value;
                }
              } else {
                if (!updatedSc.residualRiskS) {
                  updatedSc.residualRiskS = '';
                }
              }
            }
            if (field === 'inherentRiskL') {
              if (!updatedSc.mitigatedRiskL) updatedSc.mitigatedRiskL = value;
              if (hasRecInGroup && !updatedSc.residualRiskL) updatedSc.residualRiskL = updatedSc.mitigatedRiskL || value;
            }
            updatedSc.inherentRiskRR = calculateRiskScore(updatedSc.inherentRiskS, updatedSc.inherentRiskL);
            updatedSc.mitigatedRiskRR = calculateRiskScore(updatedSc.mitigatedRiskS, updatedSc.mitigatedRiskL);
            updatedSc.residualRiskRR = (hasRecInGroup && updatedSc.residualRiskS && updatedSc.residualRiskL)
              ? calculateRiskScore(updatedSc.residualRiskS, updatedSc.residualRiskL)
              : '';
          }
          if (field === 'mitigatedRiskS' || field === 'mitigatedRiskL') {
            if (field === 'mitigatedRiskS') {
              updatedSc.mitigatedRiskS = value;
              if (hasRecInGroup && (!updatedSc.residualRiskS || updatedSc.residualRiskS === sc.mitigatedRiskS)) {
                updatedSc.residualRiskS = value;
              }
            }
            if (field === 'mitigatedRiskL') {
              updatedSc.mitigatedRiskL = value;
            }
            updatedSc.mitigatedRiskRR = calculateRiskScore(updatedSc.mitigatedRiskS, updatedSc.mitigatedRiskL);
            updatedSc.residualRiskRR = (hasRecInGroup && updatedSc.residualRiskS && updatedSc.residualRiskL)
              ? calculateRiskScore(updatedSc.residualRiskS, updatedSc.residualRiskL)
              : '';
          }
          if (field === 'residualRiskS' || field === 'residualRiskL') {
            if (field === 'residualRiskS') {
              updatedSc.residualRiskS = value;
            }
            if (field === 'residualRiskL') {
              updatedSc.residualRiskL = value;
            }
            updatedSc.residualRiskRR = (updatedSc.residualRiskS && updatedSc.residualRiskL)
              ? calculateRiskScore(updatedSc.residualRiskS, updatedSc.residualRiskL)
              : '';
          }
          if (field === 'additionalProtection') {
            const wasEmpty = !(sc.additionalProtection || '').trim();
            const isNowEmpty = !(value || '').trim();
            if (wasEmpty && !isNowEmpty) {
              if (!updatedSc.residualRiskS) {
                updatedSc.residualRiskS = updatedSc.mitigatedRiskS || updatedSc.inherentRiskS || '';
              }
              if (!updatedSc.residualRiskL) {
                updatedSc.residualRiskL = updatedSc.mitigatedRiskL || updatedSc.inherentRiskL || '';
              }
              updatedSc.residualRiskRR = (updatedSc.residualRiskS && updatedSc.residualRiskL)
                ? calculateRiskScore(updatedSc.residualRiskS, updatedSc.residualRiskL)
                : '';
            } else if (!wasEmpty && isNowEmpty) {
              const otherRecs = prev.some(s => s._id !== id && (targetConsGroupId ? s.consequenceGroupId === targetConsGroupId : false) && (s.additionalProtection || '').trim() !== '');
              if (!otherRecs) {
                updatedSc.residualRiskS = '';
                updatedSc.residualRiskL = '';
                updatedSc.residualRiskRR = '';
              }
            }
          }
          
          return updatedSc;
        }
        return sc;
      });
    };

    const nextSnapshots = applyFieldUpdate(currentList);
    scenariosRef.current = nextSnapshots;
    setScenarios(applyFieldUpdate);

    const affected = nextSnapshots.filter(sc =>
      sc._id === id ||
      (targetConsGroupId && sc.consequenceGroupId === targetConsGroupId) ||
      (targetSafeGroupId && sc.safeguardGroupId === targetSafeGroupId) ||
      (targetRecGroupId && sc.recommendationGroupId === targetRecGroupId)
    );
    const itemsToMark = affected.length > 0 ? affected : (targetSc ? [{ ...targetSc, [field]: value }] : [{ _id: id, [field]: value }]);
    itemsToMark.forEach((scSnap) => {
      markDirty(`scenario:${scSnap._id}`, () => saveScenarioById(scSnap._id, scSnap));
    });
  };

  const handleBlur = async (id, field, value) => {
    try {
      let currentScenarios = scenariosRef.current || scenarios;
      let targetSc = currentScenarios.find(s => s._id === id);
      if (!targetSc) return;

      // Ensure latest field value is reflected in scenariosRef before building full payload
      // (covers controls that invoke handleBlur directly or immediately after handleCellChange).
      if (field && targetSc[field] !== value) {
        handleCellChange(id, field, value);
        currentScenarios = scenariosRef.current || currentScenarios;
        targetSc = currentScenarios.find(s => s._id === id) || targetSc;
      }

      const isConsGroupField = ['consequenceCategory', 'consequencesImmediate', 'consequencesUltimate', 'inherentRiskS', 'inherentRiskL', 'mitigatedRiskS', 'mitigatedRiskL', 'residualRiskS', 'residualRiskL'].includes(field);
      const isSafeGroupField = ['presentProtection', 'safeguardType'].includes(field);
      const isRecGroupField = ['additionalProtection', 'additionalProtectionType'].includes(field);
      const targetConsGroupId = (isConsGroupField && targetSc?.consequenceGroupId) ? targetSc.consequenceGroupId : null;
      const targetSafeGroupId = (isSafeGroupField && targetSc?.safeguardGroupId) ? targetSc.safeguardGroupId : null;
      const targetRecGroupId = (isRecGroupField && targetSc?.recommendationGroupId) ? targetSc.recommendationGroupId : null;

      let scenariosToUpdate = [targetSc];
      if (targetConsGroupId) scenariosToUpdate = currentScenarios.filter(s => s.consequenceGroupId === targetConsGroupId);
      else if (targetSafeGroupId) scenariosToUpdate = currentScenarios.filter(s => s.safeguardGroupId === targetSafeGroupId);
      else if (targetRecGroupId) scenariosToUpdate = currentScenarios.filter(s => s.recommendationGroupId === targetRecGroupId);

      // Persist full scenario snapshots (includes derived RR/mitigated/residual fields and any prior unsaved fields on the row)
      await trackSave(Promise.all(scenariosToUpdate.map(sc =>
        trackAutoSave(`scenario:${sc._id}`, () => saveScenarioById(sc._id, sc))
      )));

      if (field === 'additionalProtection') {
        fetchStudyRecommendations();
      }
    } catch (error) {
      console.error('Failed to save scenario:', error);
    }
  };

  const handleSelectChangeAndSave = (id, field, value) => {
    handleCellChange(id, field, value);
    handleBlur(id, field, value);
  };

  const handleUndo = async () => {
    if (undoStack.length === 0) return;
    const lastAction = undoStack[undoStack.length - 1];
    setUndoStack(prev => prev.slice(0, prev.length - 1));
    setUndoToast(null);

    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;

      if (lastAction.type === 'DELETE_ROW' || lastAction.type === 'DELETE_ROWS' || (lastAction.type === 'DELETE_RECOMMENDATION' && lastAction.mode === 'row')) {
        let restoredScenarios = [];
        try {
          const res = await fetch(`${apiUrl}/api/scenarios/${study._id}/restore`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ scenarios: lastAction.scenarios })
          });
          if (res.ok) {
            restoredScenarios = await res.json();
          } else {
            throw new Error('Restore endpoint error');
          }
        } catch (err) {
          for (const sc of lastAction.scenarios) {
            const { _id, createdAt, updatedAt, __v, ...rest } = sc;
            const bodyData = {
              ...rest,
              nodeId: sc.nodeId?._id || sc.nodeId,
              deviationId: sc.deviationId?._id || sc.deviationId,
              causeId: sc.causeId?._id || sc.causeId
            };
            const fallbackRes = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify(bodyData)
            });
            if (fallbackRes.ok) {
              const created = await fallbackRes.json();
              restoredScenarios.push(created);
            }
          }
        }

        if (restoredScenarios.length > 0) {
          setScenarios(prev => {
            const existingIds = new Set(prev.map(s => s._id));
            const toAdd = restoredScenarios.filter(s => !existingIds.has(s._id));
            return [...prev, ...toAdd];
          });
          fetchStudyRecommendations();
          setUndoToast({
            message: `↩️ Restored ${lastAction.description} successfully!`,
            isSuccess: true
          });
        }
      } else if (lastAction.type === 'DELETE_RECOMMENDATION' && lastAction.mode === 'fields') {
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
          fetchStudyRecommendations();
          setUndoToast({
            message: `↩️ Restored ${lastAction.description} successfully!`,
            isSuccess: true
          });
        }
      }
    } catch (error) {
      console.error('Failed to undo deletion:', error);
      alert('Failed to undo deletion: ' + error.message);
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
      if (e.key === 'Escape') {
        if (isFocusMode) {
          setIsFocusMode(false);
        }
        setContextMenu(prev => prev.visible ? { visible: false, x: 0, y: 0, scenario: null } : prev);
      }
      if (e.altKey && e.key.toLowerCase() === 'i' && !e.shiftKey) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (selectedRowIds.length === 1) {
          e.preventDefault();
          const targetSc = scenarios.find(s => s._id === selectedRowIds[0]);
          if (targetSc) handleInsertFullRow(targetSc, 'below');
        }
      }
      // Ctrl+C to copy selected rows when not selecting text inside an input
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !e.shiftKey) {
        const tag = document.activeElement?.tagName;
        const hasTextSelected = window.getSelection()?.toString()?.length > 0;
        if ((tag === 'INPUT' || tag === 'TEXTAREA') && hasTextSelected) {
          return;
        }
        if (selectedRowIds.length > 0) {
          e.preventDefault();
          handleCopyRows();
        }
      }
      // Ctrl+V to paste rows when not typing in an input
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !e.shiftKey) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') {
          return;
        }
        e.preventDefault();
        handlePasteRows();
      }
    };
    const handleWindowClick = () => {
      setContextMenu(prev => prev.visible ? { visible: false, x: 0, y: 0, scenario: null } : prev);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('click', handleWindowClick);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('click', handleWindowClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoStack, study, scenarios, selectedRowIds, isFocusMode]);

  useEffect(() => {
    if (!undoToast) return;
    const timer = setTimeout(() => {
      setUndoToast(null);
    }, 7000);
    return () => clearTimeout(timer);
  }, [undoToast]);

  const handleRestoreItem = async (item) => {
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;

      if (item.type === 'row' || item.type === 'rows' || (item.type === 'recommendation' && item.mode === 'row')) {
        let restoredScenarios = [];
        try {
          const res = await fetch(`${apiUrl}/api/scenarios/${study._id}/restore`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ scenarios: item.scenarios })
          });
          if (res.ok) {
            restoredScenarios = await res.json();
          } else {
            throw new Error('Restore endpoint error');
          }
        } catch (err) {
          for (const sc of item.scenarios) {
            const { _id, createdAt, updatedAt, __v, ...rest } = sc;
            const bodyData = {
              ...rest,
              nodeId: sc.nodeId?._id || sc.nodeId,
              deviationId: sc.deviationId?._id || sc.deviationId,
              causeId: sc.causeId?._id || sc.causeId
            };
            const fallbackRes = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify(bodyData)
            });
            if (fallbackRes.ok) {
              const created = await fallbackRes.json();
              restoredScenarios.push(created);
            }
          }
        }

        if (restoredScenarios.length > 0) {
          setScenarios(prev => {
            const existingIds = new Set(prev.map(s => s._id));
            const toAdd = restoredScenarios.filter(s => !existingIds.has(s._id));
            return [...prev, ...toAdd];
          });
          fetchStudyRecommendations();
        }
      } else if (item.type === 'recommendation' && item.mode === 'fields') {
        const res = await fetch(`${apiUrl}/api/scenarios/${item.scenarioId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            additionalProtection: item.fields.additionalProtection,
            recommendationNo: item.fields.recommendationNo
          })
        });
        if (res.ok) {
          const updated = await res.json();
          setScenarios(prev => prev.map(s => s._id === item.scenarioId ? updated : s));
          fetchStudyRecommendations();
        }
      }

      setRecentlyDeleted(prev => prev.filter(i => i.id !== item.id));
      setUndoToast({
        message: `↩️ Restored "${item.title}" successfully!`,
        isSuccess: true
      });
    } catch (error) {
      console.error('Error restoring item:', error);
      alert('Failed to restore item: ' + error.message);
    }
  };

  const handleRestoreAllRecentlyDeleted = async () => {
    for (const item of [...recentlyDeleted]) {
      await handleRestoreItem(item);
    }
    setShowRecentlyDeletedModal(false);
  };

  const handleClearRecentlyDeleted = () => {
    if (window.confirm('Are you sure you want to permanently clear the Recently Deleted history?')) {
      setRecentlyDeleted([]);
      try {
        localStorage.removeItem(`pha_trash_${study._id}`);
      } catch (e) {}
    }
  };

  const handleDelete = async (id, isPartOfBulk = false) => {
    try {
      const scToDelete = scenarios.find(sc => sc._id === id);
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;
      const response = await fetch(`${apiUrl}/api/scenarios/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        clearDirty(`scenario:${id}`);
        setScenarios(prev => prev.filter(sc => sc._id !== id));
        setSelectedRowIds(prev => prev.filter(rowId => rowId !== id));
        if (!isPartOfBulk && scToDelete) {
          setUndoStack(prev => [...prev, {
            type: 'DELETE_ROW',
            description: '1 scenario row',
            scenarios: [scToDelete]
          }]);
          setRecentlyDeleted(prev => [{
            id: 'del_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            type: 'row',
            title: `Row: ${scToDelete.deviationId?.deviationAuto || 'Scenario'}`,
            details: `Cause: ${scToDelete.causeId?.description || 'N/A'}${scToDelete.additionalProtection ? ` | Rec: ${scToDelete.additionalProtection}` : ''}`,
            nodeName: selectedNode?.description || scToDelete.nodeId?.description || 'Node',
            deletedAt: new Date().toISOString(),
            scenarios: [scToDelete]
          }, ...prev]);
          setUndoToast({
            message: 'Scenario row deleted.',
            type: 'row'
          });
        }
      }
    } catch (error) {
      console.error('Failed to delete scenario:', error);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedRowIds.length === 0) return;
    const toDelete = scenarios.filter(s => selectedRowIds.includes(s._id));
    const hasRecs = toDelete.filter(s => s.additionalProtection && s.additionalProtection.trim());
    let warningMsg = `Are you sure you want to delete ${selectedRowIds.length} selected row(s)?`;
    if (hasRecs.length > 0) {
      warningMsg += ` Note: ${hasRecs.length} recommendation(s) will also be deleted, and remaining recommendations will be re-numbered.`;
    }
    if (!window.confirm(warningMsg)) return;
    
    // Save snapshot of all rows to be deleted to undo stack & recently deleted
    setUndoStack(prev => [...prev, {
      type: 'DELETE_ROWS',
      description: `${toDelete.length} row(s)`,
      scenarios: toDelete
    }]);
    setRecentlyDeleted(prev => [{
      id: 'del_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      type: 'rows',
      title: `${toDelete.length} Scenario Rows`,
      details: toDelete.map(s => s.deviationId?.deviationAuto || 'Scenario').slice(0, 3).join(', ') + (toDelete.length > 3 ? '...' : ''),
      nodeName: selectedNode?.description || 'Node',
      deletedAt: new Date().toISOString(),
      scenarios: toDelete
    }, ...prev]);
    setUndoToast({
      message: `${toDelete.length} row(s) deleted.`,
      type: 'rows'
    });

    for (const id of selectedRowIds) {
      await handleDelete(id, true);
    }
    setSelectedRowIds([]);
    fetchStudyRecommendations();
  };

  // Duplicate selected row(s) or single row directly below (Issue 10)
  const handleDuplicateRows = async (rowIds = selectedRowIds, insertAfterId = null) => {
    if (!rowIds || rowIds.length === 0) {
      alert('Please select at least one row to duplicate.');
      return;
    }

    try {
      if (canEdit) {
        await handleManualSave();
      }
      const token = localStorage.getItem('token');
      const targetAfterId = insertAfterId || (rowIds.length === 1 ? rowIds[0] : (selectedRowIds.length > 0 ? selectedRowIds[selectedRowIds.length - 1] : null));
      const response = await fetch(`${API_BASE}/api/scenarios/${study._id}/bulk-duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          scenarioIds: rowIds,
          targetNodeId: selectedNodeId,
          insertAfterScenarioId: targetAfterId
        })
      });

      if (response.ok) {
        const cloned = await response.json();
        if (Array.isArray(cloned) && cloned.length > 0) {
          setScenarios(prev => {
            let nextList = [...prev];
            if (targetAfterId) {
              const idx = nextList.findIndex(s => s._id === targetAfterId);
              if (idx !== -1) {
                nextList.splice(idx + 1, 0, ...cloned);
                return nextList;
              }
            }
            return [...nextList, ...cloned];
          });
          setSelectedRowIds(cloned.map(s => s._id));
          const firstClonedId = cloned[0]._id;
          setTimeout(() => {
            const rowEl = document.getElementById(`scenario-row-${firstClonedId}`);
            if (rowEl) {
              rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              rowEl.classList.add('row-just-added');
              setTimeout(() => rowEl.classList.remove('row-just-added'), 3000);
            }
          }, 100);
        }
      } else {
        const err = await response.json();
        alert('Failed to duplicate rows: ' + (err.message || 'Unknown error'));
      }
    } catch (error) {
      console.error('Error duplicating rows:', error);
      alert('Failed to duplicate rows.');
    }
  };

  // Full-Row Insertion: insert a complete new row (new Deviation, new Cause, new Scenario) between existing rows
  const handleInsertFullRow = async (targetSc, position = 'below') => {
    if (!selectedNodeId || !targetSc) return;
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;

      // 1. Create a brand new blank deviation
      const devRes = await fetch(`${apiUrl}/api/deviations/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ deviationAuto: '', guidewords: '', parameter: '' })
      });
      if (!devRes.ok) {
        const err = await devRes.json();
        throw new Error(err.message || 'Failed to create new deviation for full row');
      }
      const newDev = await devRes.json();

      // 2. Create a brand new blank cause
      const causeRes = await fetch(`${apiUrl}/api/causes/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ description: '' })
      });
      if (!causeRes.ok) {
        const err = await causeRes.json();
        throw new Error(err.message || 'Failed to create new cause for full row');
      }
      const newCause = await causeRes.json();

      // 3. Determine positioning relative to existing scenarios
      const targetIndex = processedScenarios.findIndex(s => s._id === targetSc._id);
      const payload = {
        nodeId: selectedNodeId,
        deviationId: newDev._id,
        causeId: newCause._id,
        consequenceGroupId: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
      };

      if (position === 'above') {
        if (targetIndex > 0) {
          payload.insertAfterScenarioId = processedScenarios[targetIndex - 1]._id;
        } else {
          payload.insertBeforeScenarioId = targetSc._id;
        }
      } else {
        payload.insertAfterScenarioId = targetSc._id;
      }

      const response = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const newScenario = await response.json();
        if (newDev && newDev._id) {
          setAllDeviations(prev => [...prev, newDev]);
        }
        if (newCause && newCause._id) {
          setAllCauses(prev => [...prev, newCause]);
        }
        if (position === 'above') {
          insertScenarioLocally(newScenario, null, targetSc._id);
        } else {
          insertScenarioLocally(newScenario, targetSc._id, null);
        }
        setSelectedRowIds([newScenario._id]);
        setTimeout(() => {
          const rowEl = document.getElementById(`scenario-row-${newScenario._id}`);
          if (rowEl) {
            rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            rowEl.classList.add('row-just-added');
            setTimeout(() => rowEl.classList.remove('row-just-added'), 3000);
            const textarea = rowEl.querySelector('.w-deviation textarea');
            if (textarea) textarea.focus();
          }
        }, 100);
      } else {
        const err = await response.json();
        alert('Failed to insert full row: ' + (err.message || 'Unknown error'));
      }
    } catch (error) {
      console.error('Error inserting full row:', error);
      alert('Failed to insert full row: ' + (error.message || 'Network error'));
    }
  };

  // Insert a sub-row in between (immediately below or above the given scenario under same deviation & cause)
  const handleInsertRowBelow = async (sc, position = 'below') => {
    if (!selectedNodeId || !sc) return;
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;

      const targetIndex = processedScenarios.findIndex(s => s._id === sc._id);
      const payload = {
        nodeId: selectedNodeId,
        deviationId: sc.deviationId?._id || sc.deviationId,
        causeId: sc.causeId?._id || sc.causeId,
        consequenceGroupId: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
      };

      if (position === 'above') {
        if (targetIndex > 0) {
          payload.insertAfterScenarioId = processedScenarios[targetIndex - 1]._id;
        } else {
          payload.insertBeforeScenarioId = sc._id;
        }
      } else {
        payload.insertAfterScenarioId = sc._id;
      }

      const response = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const newScenario = await response.json();
        if (position === 'above') {
          insertScenarioLocally(newScenario, null, sc._id);
        } else {
          insertScenarioLocally(newScenario, sc._id, null);
        }
        setSelectedRowIds([newScenario._id]);
        setTimeout(() => {
          const rowEl = document.getElementById(`scenario-row-${newScenario._id}`);
          if (rowEl) {
            rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            rowEl.classList.add('row-just-added');
            setTimeout(() => rowEl.classList.remove('row-just-added'), 3000);
          }
        }, 100);
      } else {
        const err = await response.json();
        alert('Failed to insert row: ' + (err.message || 'Unknown error'));
      }
    } catch (error) {
      console.error('Error inserting row below:', error);
      alert('Failed to insert row.');
    }
  };

  // Handle row right-click context menu
  const handleRowContextMenu = (e, sc) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 230;
    const menuHeight = 240;
    const x = e.clientX + menuWidth > window.innerWidth ? window.innerWidth - menuWidth - 10 : e.clientX;
    const y = e.clientY + menuHeight > window.innerHeight ? window.innerHeight - menuHeight - 10 : e.clientY;
    setContextMenu({
      visible: true,
      x,
      y,
      scenario: sc
    });
  };

  // Copy rows to clipboard (Full Excel TSV + rich JSON)
  const handleCopyRows = async () => {
    if (selectedRowIds.length === 0) {
      alert('Please select at least one row to copy.');
      return;
    }

    const selectedScenarios = processedScenarios.filter(s => selectedRowIds.includes(s._id));
    if (selectedScenarios.length === 0) {
      alert('Selected rows could not be found.');
      return;
    }

    const payload = {
      type: 'PHA_SCENARIOS_CLIPBOARD_V1',
      timestamp: Date.now(),
      studyId: study._id,
      count: selectedScenarios.length,
      scenarios: selectedScenarios.map(sc => ({
        deviationText: sc.deviationId?.deviationAuto || '',
        guidewords: sc.deviationId?.guidewords || '',
        parameter: sc.deviationId?.parameter || '',
        processFlowMaterial: sc.deviationId?.processFlowMaterial || '',
        locationFrom: sc.deviationId?.locationFrom || '',
        locationTo: sc.deviationId?.locationTo || '',
        causeDescription: sc.causeId?.description || '',
        causeEquipment: sc.causeId?.equipment || '',
        causeInstrument: sc.causeId?.instrument || '',
        consequencesImmediate: sc.consequencesImmediate || '',
        consequencesUltimate: sc.consequencesUltimate || '',
        category: sc.category || '',
        severityInherent: sc.severityInherent,
        likelihoodInherent: sc.likelihoodInherent,
        riskInherent: sc.riskInherent || '',
        safeguards: sc.safeguards || '',
        presentProtection: sc.presentProtection || '',
        safeguardType: sc.safeguardType || '',
        severityMitigated: sc.severityMitigated,
        likelihoodMitigated: sc.likelihoodMitigated,
        riskMitigated: sc.riskMitigated || '',
        additionalProtection: sc.additionalProtection || '',
        additionalProtectionType: sc.additionalProtectionType || '',
        recommendationNo: sc.recommendationNo || '',
        severityResidual: sc.severityResidual,
        likelihoodResidual: sc.likelihoodResidual,
        riskResidual: sc.riskResidual || '',
        remarks: sc.remarks || '',
        status: sc.status || 'Open',
        lopaRequired: !!sc.lopaRequired,
        consequenceGroupId: sc.consequenceGroupId,
        safeguardGroupId: sc.safeguardGroupId
      }))
    };

    try {
      localStorage.setItem('psm_pha_clipboard_scenarios', JSON.stringify(payload));
    } catch (e) {
      console.warn('LocalStorage error:', e);
    }

    setClipboardScenarios(payload.scenarios);

    const tsvText = scenariosToTSV(selectedScenarios);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(tsvText);
      }
    } catch (e) {
      console.warn('Clipboard write error:', e);
    }

    setUndoToast({
      message: `📋 Copied ${selectedScenarios.length} row(s) to clipboard! You can paste into another node, worksheet, or Excel (Ctrl+V).`,
      isSuccess: true
    });
  };

  // Paste rows from clipboard (Supports both Excel TSV and PHA Worksheet copy)
  const handlePasteRows = async () => {
    if (!selectedNodeId) {
      alert('Please select a Node first to paste rows into.');
      return;
    }

    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;

      let rowsToPaste = null;

      let clipboardText = '';
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          clipboardText = await navigator.clipboard.readText();
        }
      } catch (err) {
        console.warn('Could not read system clipboard:', err);
      }

      if (clipboardText && clipboardText.includes('"PHA_SCENARIOS_CLIPBOARD_V1"')) {
        try {
          const parsed = JSON.parse(clipboardText);
          if (Array.isArray(parsed.scenarios) && parsed.scenarios.length > 0) {
            rowsToPaste = parsed.scenarios;
          }
        } catch (e) {}
      }

      if (!rowsToPaste && clipboardText && (clipboardText.includes('\t') || clipboardText.includes('\n'))) {
        const parsedRows = parseExcelTSV(clipboardText);
        if (parsedRows.length > 0) {
          rowsToPaste = parsedRows;
        }
      }

      if (!rowsToPaste) {
        try {
          const stored = localStorage.getItem('psm_pha_clipboard_scenarios');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed.scenarios) && parsed.scenarios.length > 0) {
              rowsToPaste = parsed.scenarios;
            }
          }
        } catch (e) {}
      }

      if (!rowsToPaste && clipboardScenarios && clipboardScenarios.length > 0) {
        rowsToPaste = clipboardScenarios;
      }

      if (!rowsToPaste || rowsToPaste.length === 0) {
        alert('Clipboard is empty! Select rows and click Copy, or copy tabular data from Excel first.');
        setLoading(false);
        return;
      }

      const targetAfterId = selectedRowIds.length > 0 ? selectedRowIds[selectedRowIds.length - 1] : null;

      let pastedScenarios = [];
      let usedFallback = false;

      try {
        const bulkRes = await fetch(`${apiUrl}/api/scenarios/${study._id}/bulk-paste`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            targetNodeId: selectedNodeId,
            insertAfterScenarioId: targetAfterId,
            rows: rowsToPaste
          })
        });

        if (bulkRes.ok) {
          pastedScenarios = await bulkRes.json();
        } else {
          usedFallback = true;
        }
      } catch (err) {
        usedFallback = true;
      }

      if (usedFallback) {
        const devCache = new Map();
        const causeCache = new Map();

        for (const row of rowsToPaste) {
          const devText = (row.deviationText || row.deviation || '').trim();
          const causeText = (row.causeDescription || row.cause || '').trim();

          let devId = null;
          if (devText && devCache.has(devText)) {
            devId = devCache.get(devText);
          } else {
            const devRes = await fetch(`${apiUrl}/api/deviations/${study._id}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ deviationAuto: devText, parameter: devText })
            });
            const newDev = await devRes.json();
            if (newDev?._id) {
              await fetch(`${apiUrl}/api/deviations/${newDev._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ deviationAuto: devText, parameter: devText })
              });
              devId = newDev._id;
              devCache.set(devText, devId);
            }
          }

          let causeId = null;
          const causeKey = `${devText}:::${causeText}`;
          if (causeText && causeCache.has(causeKey)) {
            causeId = causeCache.get(causeKey);
          } else {
            const causeRes = await fetch(`${apiUrl}/api/causes/${study._id}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ description: causeText })
            });
            const newCause = await causeRes.json();
            if (newCause?._id) {
              causeId = newCause._id;
              causeCache.set(causeKey, causeId);
            }
          }

          const scRes = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({
              nodeId: selectedNodeId,
              deviationId: devId,
              causeId: causeId,
              consequencesImmediate: row.consequencesImmediate || '',
              consequencesUltimate: row.consequencesUltimate || '',
              category: row.category || '',
              severityInherent: row.severityInherent || null,
              likelihoodInherent: row.likelihoodInherent || null,
              riskInherent: row.riskInherent || '',
              safeguards: row.safeguards || '',
              severityMitigated: row.severityMitigated || null,
              likelihoodMitigated: row.likelihoodMitigated || null,
              riskMitigated: row.riskMitigated || '',
              additionalProtection: row.additionalProtection || '',
              recommendationNo: row.recommendationNo || '',
              severityResidual: row.severityResidual || null,
              likelihoodResidual: row.likelihoodResidual || null,
              riskResidual: row.riskResidual || '',
              remarks: row.remarks || '',
              status: row.status || 'Open',
              consequenceGroupId: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
            })
          });
          if (scRes.ok) {
            const scData = await scRes.json();
            pastedScenarios.push(scData);
          }
        }
      }

      if (pastedScenarios.length > 0) {
        setScenarios(prev => {
          let nextList = [...prev];
          if (targetAfterId) {
            const idx = nextList.findIndex(s => s._id === targetAfterId);
            if (idx !== -1) {
              nextList.splice(idx + 1, 0, ...pastedScenarios);
              return nextList;
            }
          }
          return [...nextList, ...pastedScenarios];
        });
        setSelectedRowIds(pastedScenarios.map(s => s._id));
        const firstPastedId = pastedScenarios[0]._id;
        setTimeout(() => {
          const rowEl = document.getElementById(`scenario-row-${firstPastedId}`);
          if (rowEl) {
            rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            rowEl.classList.add('row-just-added');
            setTimeout(() => rowEl.classList.remove('row-just-added'), 3000);
          }
        }, 100);
      } else {
        await fetchScenarios(selectedNodeId, false);
      }

      setUndoToast({
        message: `📋 Successfully pasted ${rowsToPaste.length} row(s) into this worksheet!`,
        isSuccess: true
      });
    } catch (err) {
      console.error('Error pasting rows:', err);
      alert('Failed to paste rows. Please check connection and clipboard permissions.');
    } finally {
      setLoading(false);
    }
  };

  // Duplicate entire worksheet / node (Issue 3)
  const handleDuplicateWorksheet = async () => {
    if (!selectedNodeId) return;
    const currentNode = nodes.find(n => n._id === selectedNodeId);
    const nodeName = currentNode ? currentNode.description : 'current node';

    const newName = window.prompt(`Enter description for duplicated worksheet / node:`, `${nodeName} (Copy)`);
    if (!newName) return;

    try {
      if (canEdit) {
        await handleManualSave();
      }
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/nodes/${study._id}/${selectedNodeId}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ description: newName })
      });

      if (res.ok) {
        const newNode = await res.json();
        await fetchNodes();
        setSelectedNodeId(newNode._id);
        alert('Worksheet duplicated successfully! Switched to new worksheet.');
      } else {
        const err = await res.json();
        alert('Failed to duplicate worksheet: ' + (err.message || 'Unknown error'));
      }
    } catch (err) {
      console.error('Error duplicating worksheet:', err);
      alert('Failed to duplicate worksheet.');
    }
  };

  const handleSelectRow = (id, isSelected) => {
    setSelectedRowIds(prev => {
      if (isSelected) {
        return [...prev, id];
      } else {
        return prev.filter(rowId => rowId !== id);
      }
    });
  };

  const handleSelectAll = (isSelected) => {
    if (isSelected) {
      setSelectedRowIds(scenarios.map(sc => sc._id));
    } else {
      setSelectedRowIds([]);
    }
  };

  const handleAddScenarioSuccess = (newScenario) => {
    setScenarios(prev => [...prev, newScenario]);
    setIsModalOpen(false);
  };

  const handleQuickAddConsequence = async (deviationId, causeId, targetScenarioId = null) => {
    if (!deviationId || !causeId) return;
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;
      const payload = { 
        nodeId: selectedNodeId, 
        deviationId, 
        causeId,
        consequenceGroupId: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
      };
      if (targetScenarioId) {
        payload.insertAfterScenarioId = targetScenarioId;
      }
      const response = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      if (response.ok) {
        const newScenario = await response.json();
        insertScenarioLocally(newScenario, targetScenarioId);
        setSelectedRowIds([newScenario._id]);
        setTimeout(() => {
          const newRow = document.getElementById(`scenario-row-${newScenario._id}`);
          if (newRow) {
            newRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newRow.classList.add('row-just-added');
            setTimeout(() => newRow.classList.remove('row-just-added'), 2500);
            const textarea = newRow.querySelector('.w-cons-imm textarea');
            if (textarea) textarea.focus();
          }
        }, 100);
      }
    } catch (error) {
      console.error('Error adding quick consequence:', error);
      alert("Network error: Could not add consequence. Please check your connection.");
    }
  };

  const handleQuickAddCause = async (deviationId, targetScenarioId = null) => {
    if (!deviationId) return;
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;
      // 1. Create a blank cause
      const causeRes = await fetch(`${apiUrl}/api/causes/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ description: '' })
      });
      const newCause = await causeRes.json();
      
      const payload = { 
        nodeId: selectedNodeId, 
        deviationId, 
        causeId: newCause._id,
        consequenceGroupId: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
      };
      if (targetScenarioId) {
        payload.insertAfterScenarioId = targetScenarioId;
      }
      
      // 2. Create scenario with existing deviation and new cause
      const response = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      if (response.ok) {
        const newScenario = await response.json();
        if (newCause && newCause._id) {
          setAllCauses(prev => [...prev, newCause]);
        }
        insertScenarioLocally(newScenario, targetScenarioId);
        setSelectedRowIds([newScenario._id]);
        setTimeout(() => {
          const newRow = document.getElementById(`scenario-row-${newScenario._id}`);
          if (newRow) {
            newRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newRow.classList.add('row-just-added');
            setTimeout(() => newRow.classList.remove('row-just-added'), 2500);
            const textarea = newRow.querySelector('.w-cause textarea');
            if (textarea) textarea.focus();
          }
        }, 100);
      }
    } catch (error) {
      console.error('Error adding quick cause:', error);
      alert("Network error: Could not add cause. Please check your connection.");
    }
  };

  const handleQuickAddNode = async (insertAfterCurrent = false) => {
    const promptMsg = insertAfterCurrent && selectedNode
      ? `Enter description for new Node (inserting after Node ${selectedNode.nodeNumber || (nodes.findIndex(n => n._id === selectedNode._id) + 1)}):`
      : "Enter new Node description:";
    const desc = window.prompt(promptMsg);
    if (!desc || !desc.trim()) return;

    try {
      const token = localStorage.getItem('token');
      const payload = { 
        description: desc.trim(), 
        intention: '', 
        boundary: '', 
        eqCount: '' 
      };
      if (insertAfterCurrent && selectedNodeId) {
        payload.insertAfterNodeId = selectedNodeId;
      }

      const response = await fetch(`${API_BASE}/api/nodes/${study._id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      
      if (response.ok) {
        const newNode = await response.json();
        await fetchNodes();
        setSelectedNodeId(newNode._id);
      } else {
        alert("Failed to create node. Please try again.");
      }
    } catch (error) {
      console.error('Failed to create node:', error);
      alert("Failed to create node. Please try again.");
    }
  };

  const handleLoad18StandardDeviations = async () => {
    if (!selectedNodeId) {
      alert("Please select a Node first.");
      return;
    }

    const devList = [
      'No/Less Flow',
      'More Flow',
      'Reverse Flow',
      'Mis-Directed Flow',
      'High Temperature',
      'Low Temperature',
      'High Level',
      'Low Level',
      'High Pressure',
      'Low Pressure',
      'Maintenance',
      'Start-up / Shutdown',
      'Power Failure / Utility Failure',
      'DCS Failure',
      'Corrosion',
      'Leak',
      'Safety',
      'Other'
    ];

    const nodeScenarios = scenarios.filter(s => (s.nodeId?._id || s.nodeId) === selectedNodeId);
    const hasExisting = nodeScenarios.length > 0;

    const confirmMsg = hasExisting
      ? `This node currently has ${nodeScenarios.length} row(s).\n\nDo you want to update/assign all 18 standard deviations to this node?`
      : `Do you want to initialize all 18 standard deviations for the selected node?\n\n1. No/Less Flow\n2. More Flow\n3. Reverse Flow\n...\n18. Other`;

    if (!window.confirm(confirmMsg)) return;

    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;

      // 1. Collect unique deviation IDs already present in this node
      const seenDevIds = [];
      nodeScenarios.forEach(sc => {
        const dId = sc.deviationId?._id || sc.deviationId;
        if (dId && !seenDevIds.includes(dId)) {
          seenDevIds.push(dId);
        }
      });

      // 2. Update existing deviations to match devList
      for (let i = 0; i < seenDevIds.length && i < devList.length; i++) {
        const dId = seenDevIds[i];
        const devText = devList[i];
        await fetch(`${apiUrl}/api/deviations/${dId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ deviationAuto: devText, parameter: devText })
        });
      }

      // 3. If there are fewer deviations than 18, create remaining ones
      const startIndex = seenDevIds.length;
      for (let i = startIndex; i < devList.length; i++) {
        const devText = devList[i];
        const devRes = await fetch(`${apiUrl}/api/deviations/${study._id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ deviationAuto: devText, parameter: devText })
        });
        const newDev = await devRes.json();

        // Immediate PUT to ensure deviationAuto is saved even if server has old pre-save hook
        if (newDev && newDev._id) {
          await fetch(`${apiUrl}/api/deviations/${newDev._id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ deviationAuto: devText, parameter: devText })
          });
        }

        const causeRes = await fetch(`${apiUrl}/api/causes/${study._id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ description: '' })
        });
        const newCause = await causeRes.json();

        await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            nodeId: selectedNodeId,
            deviationId: newDev._id,
            causeId: newCause._id,
            consequenceGroupId: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
          })
        });
      }

      await fetchScenarios(selectedNodeId);
      alert('18 Standard Deviations successfully assigned to this node!');
    } catch (err) {
      console.error('Failed to load standard deviations:', err);
      alert('Failed to load standard deviations. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAddDeviation = async () => {
    if (!selectedNodeId) return;
    try {
      const token = localStorage.getItem('token');
      // 1. Create a blank deviation
      const devRes = await fetch(`${API_BASE}/api/deviations/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ deviationAuto: '', guidewords: '', parameter: '' })
      });
      const newDev = await devRes.json();
      
      // 2. Create a blank cause
      const causeRes = await fetch(`${API_BASE}/api/causes/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ description: '' })
      });
      const newCause = await causeRes.json();
      
      // 3. Create scenario
      const response = await fetch(`${API_BASE}/api/scenarios/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ 
          nodeId: selectedNodeId, 
          deviationId: newDev._id, 
          causeId: newCause._id,
          consequenceGroupId: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
        })
      });
      if (response.ok) {
        const newScenario = await response.json();
        if (newDev && newDev._id) {
          setAllDeviations(prev => [...prev, newDev]);
        }
        if (newCause && newCause._id) {
          setAllCauses(prev => [...prev, newCause]);
        }
        insertScenarioLocally(newScenario);
        setSelectedRowIds([newScenario._id]);
        setTimeout(() => {
          const newRow = document.getElementById(`scenario-row-${newScenario._id}`);
          if (newRow) {
            newRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newRow.classList.add('row-just-added');
            setTimeout(() => newRow.classList.remove('row-just-added'), 2500);
          }
        }, 100);
      }
    } catch (error) {
      console.error('Error adding quick deviation:', error);
      alert("Network error: Could not add deviation. Please check your connection.");
    }
  };

  const handleQuickAddSafeguard = async (sc) => {
    const latestSc = (scenariosRef.current || []).find(s => s._id === sc?._id) || sc;
    if (!latestSc?.deviationId || !latestSc?.causeId) return;
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;
      
      let groupId = latestSc.consequenceGroupId;
      
      // If the current scenario doesn't have a group ID (created before the feature), generate one and update it first
      if (!groupId) {
        groupId = 'grp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
        
        // Update the current scenario in the backend
        await fetch(`${apiUrl}/api/scenarios/${latestSc._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ consequenceGroupId: groupId })
        });
        const applyGroup = prev => prev.map(s => s._id === latestSc._id ? { ...s, consequenceGroupId: groupId } : s);
        scenariosRef.current = applyGroup(scenariosRef.current || []);
        setScenarios(applyGroup);
      }

      const response = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ 
          nodeId: selectedNodeId, 
          deviationId: latestSc.deviationId?._id || latestSc.deviationId, 
          causeId: latestSc.causeId?._id || latestSc.causeId,
          consequenceGroupId: groupId,
          consequencesImmediate: latestSc.consequencesImmediate,
          consequencesUltimate: latestSc.consequencesUltimate,
          consequenceCategory: latestSc.consequenceCategory,
          inherentRiskS: latestSc.inherentRiskS,
          inherentRiskL: latestSc.inherentRiskL,
          inherentRiskRR: latestSc.inherentRiskRR,
          isLopa: !!latestSc.isLopa,
          isBowtie: !!latestSc.isBowtie,
          mitigatedRiskS: latestSc.mitigatedRiskS,
          mitigatedRiskL: latestSc.mitigatedRiskL,
          mitigatedRiskRR: latestSc.mitigatedRiskRR,
          residualRiskS: latestSc.residualRiskS,
          residualRiskL: latestSc.residualRiskL,
          residualRiskRR: latestSc.residualRiskRR,
          insertAfterScenarioId: latestSc._id
        })
      });
      if (response.ok) {
        const newScenario = await response.json();
        insertScenarioLocally(newScenario, latestSc._id);
        setSelectedRowIds([newScenario._id]);
        setTimeout(() => {
          const newRow = document.getElementById(`scenario-row-${newScenario._id}`);
          if (newRow) {
            newRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newRow.classList.add('row-just-added');
            setTimeout(() => newRow.classList.remove('row-just-added'), 2500);
            const textarea = newRow.querySelector('.w-protection textarea');
            if (textarea) textarea.focus();
          }
        }, 100);
      }
    } catch (error) {
      console.error('Error adding quick safeguard:', error);
      alert("Network error: Could not add safeguard. Please check your connection.");
    }
  };

  const handleToggleLopa = async (sc, checked) => {
    if (!canEdit) return;
    const token = localStorage.getItem('token');
    const apiUrl = API_BASE;
    const currentScenarios = scenariosRef.current || scenarios;

    // Find all sibling scenarios in the same consequence group (or this single row)
    const siblingIds = currentScenarios
      .filter(s => (sc.consequenceGroupId ? s.consequenceGroupId === sc.consequenceGroupId : s._id === sc._id))
      .map(s => s._id);

    // 1. Optimistic UI update
    const applyLopa = prev => prev.map(s => (siblingIds.includes(s._id) ? { ...s, isLopa: checked } : s));
    scenariosRef.current = applyLopa(currentScenarios);
    setScenarios(applyLopa);

    const saveLopaToggle = async () => {
      const res = await fetch(`${apiUrl}/api/scenarios/${study._id}/toggle-lopa`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          scenarioIds: siblingIds,
          consequenceGroupId: sc.consequenceGroupId,
          isLopa: checked
        })
      });
      if (res.ok) return res;
      return Promise.all(siblingIds.map(id =>
        fetch(`${apiUrl}/api/scenarios/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ isLopa: checked })
        })
      ));
    };

    try {
      await trackSave(trackAutoSave(`lopa-toggle:${sc.consequenceGroupId || sc._id}`, saveLopaToggle));
    } catch (err) {
      console.error('Error toggling LOPA:', err);
    }
  };

  const handleToggleBowtie = async (sc, checked) => {
    if (!canEdit) return;
    const token = localStorage.getItem('token');
    const apiUrl = API_BASE;
    const currentScenarios = scenariosRef.current || scenarios;

    const siblingIds = currentScenarios
      .filter(s => (sc.consequenceGroupId ? s.consequenceGroupId === sc.consequenceGroupId : s._id === sc._id))
      .map(s => s._id);

    const applyBowtie = prev => prev.map(s => (siblingIds.includes(s._id) ? { ...s, isBowtie: checked } : s));
    scenariosRef.current = applyBowtie(currentScenarios);
    setScenarios(applyBowtie);

    if (checked) {
      const hasUnclassified = currentScenarios.some(s =>
        siblingIds.includes(s._id) && (
          ((s.presentProtection || '').trim() !== '' && !s.safeguardType) ||
          ((s.additionalProtection || '').trim() !== '' && !s.additionalProtectionType)
        )
      );
      setUndoToast({
        message: hasUnclassified
          ? '🎀 Added to BowTie! Mark each Safeguard and Additional Protection as P (Preventive) or M (Mitigative) in the TYPE (P/M) columns.'
          : '🎀 Added to BowTie Analysis! Click "BOWTIE ↗" to view the diagram.',
        isSuccess: true
      });
    }

    const saveBowtieToggle = async () => {
      const res = await fetch(`${apiUrl}/api/scenarios/${study._id}/toggle-bowtie`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          scenarioIds: siblingIds,
          consequenceGroupId: sc.consequenceGroupId,
          isBowtie: checked
        })
      });
      if (res.ok) return res;
      return Promise.all(siblingIds.map(id =>
        fetch(`${apiUrl}/api/scenarios/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ isBowtie: checked })
        })
      ));
    };

    try {
      await trackSave(trackAutoSave(`bowtie-toggle:${sc.consequenceGroupId || sc._id}`, saveBowtieToggle));
    } catch (err) {
      console.error('Error toggling BowTie:', err);
    }
  };

  const handleSafeguardTypeChange = async (sc, nextType) => {
    if (!canEdit) return;
    const value = sc.safeguardType === nextType ? '' : nextType;
    handleCellChange(sc._id, 'safeguardType', value);
    await handleBlur(sc._id, 'safeguardType', value);
  };

  const handleAdditionalProtectionTypeChange = async (sc, nextType) => {
    if (!canEdit) return;
    const value = sc.additionalProtectionType === nextType ? '' : nextType;
    handleCellChange(sc._id, 'additionalProtectionType', value);
    await handleBlur(sc._id, 'additionalProtectionType', value);
  };

  const handleQuickAddRecommendation = async (sc, recText = '', recNo = '') => {
    const latestSc = (scenariosRef.current || []).find(s => s._id === sc?._id) || sc;
    if (!latestSc?.deviationId || !latestSc?.causeId) return;
    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;
      let groupId = latestSc.safeguardGroupId;
      let currentRecGroupId = latestSc.recommendationGroupId;
      const currentUpdates = {};

      if (!groupId) {
        groupId = 'sgrp_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
        currentUpdates.safeguardGroupId = groupId;
      }
      if (!currentRecGroupId) {
        currentRecGroupId = 'rec_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
        currentUpdates.recommendationGroupId = currentRecGroupId;
      }

      if (Object.keys(currentUpdates).length > 0) {
        await fetch(`${apiUrl}/api/scenarios/${latestSc._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify(currentUpdates)
        });
        const applyGroupUpdates = prev => prev.map(s => s._id === latestSc._id ? { ...s, ...currentUpdates } : s);
        scenariosRef.current = applyGroupUpdates(scenariosRef.current || []);
        setScenarios(applyGroupUpdates);
      }

      const newRecGroupId = 'rec_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);

      const response = await fetch(`${apiUrl}/api/scenarios/${study._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ 
          nodeId: selectedNodeId, 
          deviationId: latestSc.deviationId?._id || latestSc.deviationId, 
          causeId: latestSc.causeId?._id || latestSc.causeId,
          consequenceGroupId: latestSc.consequenceGroupId,
          consequencesImmediate: latestSc.consequencesImmediate,
          consequencesUltimate: latestSc.consequencesUltimate,
          consequenceCategory: latestSc.consequenceCategory,
          inherentRiskS: latestSc.inherentRiskS,
          inherentRiskL: latestSc.inherentRiskL,
          inherentRiskRR: latestSc.inherentRiskRR,
          safeguardGroupId: groupId,
          presentProtection: latestSc.presentProtection,
          safeguardType: latestSc.safeguardType || '',
          isLopa: !!latestSc.isLopa,
          isBowtie: !!latestSc.isBowtie,
          mitigatedRiskS: latestSc.mitigatedRiskS,
          mitigatedRiskL: latestSc.mitigatedRiskL,
          mitigatedRiskRR: latestSc.mitigatedRiskRR,
          residualRiskS: latestSc.residualRiskS,
          residualRiskL: latestSc.residualRiskL,
          residualRiskRR: latestSc.residualRiskRR,
          additionalProtection: recText,
          additionalProtectionType: '',
          recommendationNo: recNo,
          recommendationGroupId: newRecGroupId,
          insertAfterScenarioId: latestSc._id
        })
      });
      if (response.ok) {
        const newScenario = await response.json();
        insertScenarioLocally(newScenario, latestSc._id);
        setSelectedRowIds([newScenario._id]);
        if (recText) {
          fetchStudyRecommendations();
        }
        setTimeout(() => {
          const newRow = document.getElementById(`scenario-row-${newScenario._id}`);
          if (newRow) {
            newRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newRow.classList.add('row-just-added');
            setTimeout(() => newRow.classList.remove('row-just-added'), 2500);
            const textarea = newRow.querySelector('.w-additional textarea');
            if (textarea) textarea.focus();
          }
        }, 100);
      }
    } catch (error) {
      console.error('Error adding quick recommendation:', error);
      alert("Network error: Could not add recommendation. Please check your connection.");
    }
  };

  const openAddRecModal = (sc) => {
    setRecModalConfig({
      isOpen: true,
      targetScenario: sc
    });
  };

  const handleConfirmAddRec = async ({ text, recommendationNo, isExactCopy }) => {
    const sc = recModalConfig.targetScenario;
    if (!sc) return;

    if (!sc.additionalProtection || !sc.additionalProtection.trim()) {
      handleCellChange(sc._id, 'additionalProtection', text);
      handleCellChange(sc._id, 'recommendationNo', recommendationNo);
      await handleBlur(sc._id, 'additionalProtection', text);
      await handleBlur(sc._id, 'recommendationNo', recommendationNo);
      fetchStudyRecommendations();
    } else {
      await handleQuickAddRecommendation(sc, text, recommendationNo);
    }
  };

  // Delete Recommendation with warning and auto-renumber (Issue 11)
  const handleDeleteRecommendation = async (sc) => {
    const recNo = sc.displayRecNo || sc.recommendationNo || 'this recommendation';
    if (!window.confirm(`Are you sure you want to delete recommendation ${recNo}? You can undo this action.`)) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const apiUrl = API_BASE;
      const siblingsInSafeguardGroup = scenarios.filter(s => s.safeguardGroupId && s.safeguardGroupId === sc.safeguardGroupId);
      
      const consGroupId = sc.consequenceGroupId;
      const siblingRecsExist = scenarios.some(s => s._id !== sc._id && (consGroupId ? s.consequenceGroupId === consGroupId : false) && (s.additionalProtection || '').trim() !== '');
      const clearResidual = !siblingRecsExist;

      if (siblingsInSafeguardGroup.length > 1) {
        setUndoStack(prev => [...prev, {
          type: 'DELETE_RECOMMENDATION',
          mode: 'row',
          description: `recommendation ${recNo}`,
          scenarios: [sc],
          scenarioId: sc._id
        }]);
        setRecentlyDeleted(prev => [{
          id: 'del_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'recommendation',
          mode: 'row',
          title: `Recommendation ${recNo}`,
          details: sc.additionalProtection,
          nodeName: selectedNode?.description || sc.nodeId?.description || 'Current Node',
          deletedAt: new Date().toISOString(),
          scenarioId: sc._id,
          scenarios: [sc]
        }, ...prev]);
        setUndoToast({
          message: `Recommendation ${recNo} deleted.`,
          type: 'recommendation'
        });

        await fetch(`${apiUrl}/api/scenarios/${sc._id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (clearResidual && consGroupId) {
          const remainingInCons = scenarios.filter(s => s._id !== sc._id && s.consequenceGroupId === consGroupId);
          await Promise.all(remainingInCons.map(s => 
            fetch(`${apiUrl}/api/scenarios/${s._id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ residualRiskS: '', residualRiskL: '', residualRiskRR: '' })
            })
          ));
          setScenarios(prev => prev.filter(s => s._id !== sc._id).map(s => s.consequenceGroupId === consGroupId ? {
            ...s,
            residualRiskS: '',
            residualRiskL: '',
            residualRiskRR: ''
          } : s));
        } else {
          setScenarios(prev => prev.filter(s => s._id !== sc._id));
        }
      } else {
        setUndoStack(prev => [...prev, {
          type: 'DELETE_RECOMMENDATION',
          mode: 'fields',
          description: `recommendation ${recNo}`,
          scenarioId: sc._id,
          fields: {
            additionalProtection: sc.additionalProtection,
            recommendationNo: sc.recommendationNo
          }
        }]);
        setRecentlyDeleted(prev => [{
          id: 'del_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'recommendation',
          mode: 'fields',
          title: `Recommendation ${recNo}`,
          details: sc.additionalProtection,
          nodeName: selectedNode?.description || sc.nodeId?.description || 'Current Node',
          deletedAt: new Date().toISOString(),
          scenarioId: sc._id,
          fields: {
            additionalProtection: sc.additionalProtection,
            recommendationNo: sc.recommendationNo
          }
        }, ...prev]);
        setUndoToast({
          message: `Recommendation ${recNo} deleted.`,
          type: 'recommendation'
        });

        const updatePayload = { 
          additionalProtection: '', 
          additionalProtectionType: '',
          recommendationNo: '',
          recommendationAgainst: '',
          recommendationGroupId: ''
        };
        if (clearResidual) {
          updatePayload.residualRiskS = '';
          updatePayload.residualRiskL = '';
          updatePayload.residualRiskRR = '';
        }

        await fetch(`${apiUrl}/api/scenarios/${sc._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify(updatePayload)
        });
        setScenarios(prev => prev.map(s => s._id === sc._id ? { 
          ...s, 
          ...updatePayload
        } : s));
      }
      fetchStudyRecommendations();
    } catch (err) {
      console.error('Error deleting recommendation:', err);
      alert('Failed to delete recommendation.');
    }
  };

  const saveDeviationById = (deviationId, fallbackDev = null) => {
    const match = scenariosRef.current.find(sc => String(sc.deviationId?._id || sc.deviationId) === String(deviationId));
    const dev = (match && typeof match.deviationId === 'object' ? match.deviationId : null) || fallbackDev;
    if (!dev) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/deviations/${deviationId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        guidewords: dev.guidewords || '',
        parameter: dev.parameter || '',
        processFlowMaterial: dev.processFlowMaterial || '',
        locationFrom: dev.locationFrom || '',
        locationTo: dev.locationTo || '',
        deviationAuto: dev.deviationAuto || ''
      })
    });
  };

  const handleDeviationFieldChange = (deviationId, field, value) => {
    if (!deviationId) return;
    const match = (scenariosRef.current || []).find(sc => String(sc.deviationId?._id || sc.deviationId) === String(deviationId));
    const devSnap = match?.deviationId && typeof match.deviationId === 'object'
      ? { ...match.deviationId, [field]: value }
      : { _id: deviationId, [field]: value };

    const applyDevUpdate = (prev) => prev.map(sc => {
      if (sc.deviationId?._id === deviationId) {
        return { ...sc, deviationId: { ...sc.deviationId, [field]: value } };
      }
      return sc;
    });
    scenariosRef.current = applyDevUpdate(scenariosRef.current || []);
    setScenarios(applyDevUpdate);
    markDirty(`deviation:${deviationId}`, () => saveDeviationById(deviationId, devSnap));
  };

  const handleDeviationFieldBlur = async (deviationId, field, value) => {
    if (!deviationId) return;
    try {
      const match = (scenariosRef.current || []).find(sc => String(sc.deviationId?._id || sc.deviationId) === String(deviationId));
      const existingDev = match && typeof match.deviationId === 'object' ? match.deviationId : null;
      if (!existingDev || existingDev[field] !== value) {
        handleDeviationFieldChange(deviationId, field, value);
      }
      const latestMatch = (scenariosRef.current || []).find(sc => String(sc.deviationId?._id || sc.deviationId) === String(deviationId));
      const devSnap = latestMatch && typeof latestMatch.deviationId === 'object'
        ? latestMatch.deviationId
        : { _id: deviationId, [field]: value };
      await trackSave(trackAutoSave(`deviation:${deviationId}`, () =>
        saveDeviationById(deviationId, devSnap)
      ));
    } catch (error) {
      console.error(`Failed to save deviation ${field}:`, error);
    }
  };

  const handleDeviationTextChange = (deviationId, value) => {
    handleDeviationFieldChange(deviationId, 'deviationAuto', value);
  };

  const handleDeviationTextBlur = async (deviationId, value) => {
    handleDeviationFieldBlur(deviationId, 'deviationAuto', value);
  };

  const saveCauseById = (causeId, fallbackCause = null) => {
    const match = scenariosRef.current.find(sc => String(sc.causeId?._id || sc.causeId) === String(causeId));
    const cause = (match && typeof match.causeId === 'object' ? match.causeId : null) || fallbackCause;
    if (!cause) return Promise.resolve();
    const token = localStorage.getItem('token');
    return fetch(`${API_BASE}/api/causes/${causeId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        description: cause.description || '',
        equipment: cause.equipment || '',
        instrument: cause.instrument || ''
      })
    });
  };

  const handleCauseFieldChange = (causeId, field, value) => {
    if (!causeId) return;
    const match = (scenariosRef.current || []).find(sc => String(sc.causeId?._id || sc.causeId) === String(causeId));
    const causeSnap = match?.causeId && typeof match.causeId === 'object'
      ? { ...match.causeId, [field]: value }
      : { _id: causeId, [field]: value };

    const applyCauseUpdate = (prev) => prev.map(sc => {
      if (sc.causeId?._id === causeId) {
        return { ...sc, causeId: { ...sc.causeId, [field]: value } };
      }
      return sc;
    });
    scenariosRef.current = applyCauseUpdate(scenariosRef.current || []);
    setScenarios(applyCauseUpdate);
    markDirty(`cause:${causeId}`, () => saveCauseById(causeId, causeSnap));
  };

  const handleCauseFieldBlur = async (causeId, field, value) => {
    if (!causeId) return;
    try {
      const match = (scenariosRef.current || []).find(sc => String(sc.causeId?._id || sc.causeId) === String(causeId));
      const existingCause = match && typeof match.causeId === 'object' ? match.causeId : null;
      if (!existingCause || existingCause[field] !== value) {
        handleCauseFieldChange(causeId, field, value);
      }
      const latestMatch = (scenariosRef.current || []).find(sc => String(sc.causeId?._id || sc.causeId) === String(causeId));
      const causeSnap = latestMatch && typeof latestMatch.causeId === 'object'
        ? latestMatch.causeId
        : { _id: causeId, [field]: value };
      await trackSave(trackAutoSave(`cause:${causeId}`, () =>
        saveCauseById(causeId, causeSnap)
      ));
    } catch (error) {
      console.error(`Failed to save cause ${field}:`, error);
    }
  };

  const handleCauseTextChange = (causeId, value) => {
    handleCauseFieldChange(causeId, 'description', value);
  };


  const handleCauseTextBlur = (causeId, value) => {
    handleCauseFieldBlur(causeId, 'description', value);
  };

  const selectedNode = nodes.find(n => n._id === selectedNodeId);
  const currentDate = new Date().toLocaleDateString('en-GB');

  if (!study) return null;

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!selectedNodeId && importMode !== 'new') {
      alert("Please select a Node first to import scenarios.");
      return;
    }

    setLoading(true);
    try {
      const data = await file.arrayBuffer();
      const parsed = parsePhaImportFile(data, file.name);
      const validNodeGroups = (parsed.nodeGroups || []).filter(g => Array.isArray(g.scenarios) && g.scenarios.length > 0);
      if (validNodeGroups.length === 0) {
        throw new Error('No valid HAZOP rows found in the uploaded file.');
      }

      const token = localStorage.getItem('token');

      const importRowsIntoNode = async (nodeId, rowsList, localDevs, localCauses) => {
        const devOriginMap = new Map();
        const causeOriginMap = new Map();

        const calcRisk = (sVal, lVal) => {
          const s = parseInt(sVal, 10) || 0;
          const l = parseInt(lVal, 10) || 0;
          if (!s || !l) return '';
          if (riskCriteria?.matrixCells) {
            const cell = riskCriteria.matrixCells.find(c => c.severityLevel === s && c.likelihoodLevel === l);
            return cell ? String(cell.score) : String(s * l);
          }
          return String(s * l);
        };

        for (const row of rowsList) {
          let devId = null;
          const devKey = row.deviationOriginKey ? `${row.deviationOriginKey}::${row.deviation}` : '';
          if (devKey && devOriginMap.has(devKey)) {
            devId = devOriginMap.get(devKey);
          } else {
            const existingDev = localDevs.find(d =>
              (d.deviationAuto && row.deviation && d.deviationAuto === row.deviation) ||
              (row.parameter && d.parameter === row.parameter && d.processFlowMaterial === row.processFlowMaterial && d.locationFrom === row.locationFrom && d.locationTo === row.locationTo)
            );
            if (existingDev) {
              devId = existingDev._id;
              if (devKey) devOriginMap.set(devKey, devId);
            } else if (row.deviation || row.parameter || row.processFlowMaterial || row.cause || row.consequencesImmediate) {
              const res = await fetch(`${API_BASE}/api/deviations/${study._id}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                  guidewords: row.guidewords || '',
                  parameter: row.parameter || '',
                  processFlowMaterial: row.processFlowMaterial || '',
                  locationFrom: row.locationFrom || '',
                  locationTo: row.locationTo || '',
                  deviationAuto: row.deviation || ''
                })
              });
              if (res.ok) {
                const newDev = await res.json();
                localDevs.push(newDev);
                devId = newDev._id;
                if (devKey) devOriginMap.set(devKey, devId);
              }
            }
          }

          let causeId = null;
          const causeKey = `${devId || 'nodev'}::${row.causeOriginKey || ''}::${row.cause}`;
          if (row.cause) {
            if (causeOriginMap.has(causeKey)) {
              causeId = causeOriginMap.get(causeKey);
            } else {
              const res = await fetch(`${API_BASE}/api/causes/${study._id}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ description: row.cause })
              });
              if (res.ok) {
                const newCause = await res.json();
                localCauses.push(newCause);
                causeId = newCause._id;
                causeOriginMap.set(causeKey, causeId);
              }
            }
          }

          const inRiskRR = row.inherentRiskRR || calcRisk(row.inherentRiskS, row.inherentRiskL);
          const mitRiskRR = row.mitigatedRiskRR || calcRisk(row.mitigatedRiskS, row.mitigatedRiskL);
          const resRiskRR = row.residualRiskRR || calcRisk(row.residualRiskS, row.residualRiskL);

          const scRes = await fetch(`${API_BASE}/api/scenarios/${study._id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({
              nodeId,
              ...(devId ? { deviationId: devId } : {}),
              ...(causeId ? { causeId: causeId } : {}),
              consequenceGroupId: row.consequenceGroupId || '',
              ...(row.safeguardGroupId ? { safeguardGroupId: row.safeguardGroupId } : {}),
              ...(row.recommendationGroupId ? { recommendationGroupId: row.recommendationGroupId } : {}),
              consequencesImmediate: row.consequencesImmediate || '',
              consequencesUltimate: row.consequencesUltimate || '',
              consequenceCategory: row.consequenceCategory || '',
              inherentRiskS: row.inherentRiskS || '',
              inherentRiskL: row.inherentRiskL || '',
              inherentRiskRR: inRiskRR,
              presentProtection: row.presentProtection || '',
              safeguardType: row.safeguardType || '',
              mitigatedRiskS: row.mitigatedRiskS || '',
              mitigatedRiskL: row.mitigatedRiskL || '',
              mitigatedRiskRR: mitRiskRR,
              additionalProtection: row.additionalProtection || '',
              recommendationNo: row.recommendationNo || '',
              additionalProtectionType: row.additionalProtectionType || '',
              residualRiskS: row.residualRiskS || '',
              residualRiskL: row.residualRiskL || '',
              residualRiskRR: resRiskRR,
              remarks: row.remarks || '',
              status: row.status || '',
              isLopa: Boolean(row.isLopa),
              isBowtie: Boolean(row.isBowtie)
            })
          });

          if (!scRes.ok) {
            const errText = await scRes.text();
            throw new Error(`Failed to save scenario: ${errText}`);
          }
        }
      };

      const localDeviations = [...allDeviations];
      const localCauses = [...allCauses];
      let targetNodeId = selectedNodeId;

      if (importMode === 'new') {
        const useManualName = Boolean(newNodeName.trim()) && validNodeGroups.length === 1;
        let firstCreatedNodeId = null;

        for (const group of validNodeGroups) {
          const nodeDesc = useManualName ? newNodeName.trim() : (group.nodeName || 'Imported Node');
          const res = await fetch(`${API_BASE}/api/nodes/${study._id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ description: nodeDesc })
          });
          if (!res.ok) throw new Error('Failed to create new node');
          const newNode = await res.json();
          if (!firstCreatedNodeId) firstCreatedNodeId = newNode._id;
          await importRowsIntoNode(newNode._id, group.scenarios, localDeviations, localCauses);
        }
        targetNodeId = firstCreatedNodeId;
      } else {
        if (importMode === 'overwrite' && targetNodeId) {
          const scenariosToDelete = scenarios.filter(s => (s.nodeId?._id === targetNodeId) || (s.nodeId === targetNodeId));
          for (const s of scenariosToDelete) {
            await fetch(`${API_BASE}/api/scenarios/${s._id}`, {
              method: 'DELETE',
              headers: { 'Authorization': `Bearer ${token}` }
            });
          }
        }
        const combinedRows = validNodeGroups.flatMap(g => g.scenarios);
        await importRowsIntoNode(targetNodeId, combinedRows, localDeviations, localCauses);
      }

      setAllDeviations(localDeviations);
      setAllCauses(localCauses);

      if (importMode === 'new') {
        await fetchNodes();
        setSelectedNodeId(targetNodeId);
      } else {
        fetchScenarios(targetNodeId);
      }
      setShowImportModal(false);
      alert('Import completed successfully.');
    } catch (error) {
      console.error('Import error:', error);
      alert(error?.message || 'Failed to import data. Please ensure it matches the template.');
      setLoading(false);
    }
    
    // Reset file input
    e.target.value = '';
  };

  const exportToCSV = async (exportAll = false) => {
    try {
      let rowsToExport = [];
      if (exportAll) {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_BASE}/api/studies/${study._id}/full-export-data`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Failed to fetch full study data');
        const fullData = await res.json();
        const sortedFullNodes = sortNodes(fullData.nodes || nodes || []);
        rowsToExport = sortStudyScenarios(fullData.scenarios || [], sortedFullNodes);
      } else {
        rowsToExport = processedScenarios;
      }

      const csvHasBowtie = rowsToExport.some(s => !!s.isBowtie || (s.safeguardType && s.safeguardType !== '') || (s.additionalProtectionType && s.additionalProtectionType !== ''));
      let csv = `${exportAll ? 'NODE,' : ''}SR.,DEVIATION (PARAM),DEVIATION (MATERIAL),DEVIATION (EQUIPMENT),DEVIATION (INSTRUMENT),DEVIATION,CAUSE,CONSEQUENCE (IMMEDIATE),CONSEQUENCE (ULTIMATE),CAT,INHERENT RISK S,INHERENT RISK L,INHERENT RISK RR,EXISTING PROTECTION,${csvHasBowtie ? 'SAFEGUARD TYPE (P/M),' : ''}MITIGATED RISK S,MITIGATED RISK L,MITIGATED RISK RR,RECOMMENDATIONS (ADDITIONAL PROTECTION),${csvHasBowtie ? 'REC TYPE (P/M),' : ''}RESIDUAL RISK S,RESIDUAL RISK L,RESIDUAL RISK RR,REMARKS,STATUS,LOPA,BOWTIE\n`;
      let devCounter = 0;
      let causeCounter = 0;
      let consCounter = 0;
      let safeCounter = 0;
      let lastNodeId = null;
      let lastDevId = null;
      let lastCauseId = null;
      let lastConsKey = null;

      const formatWithNumber = (num, text) => {
        if (!text || !String(text).trim()) return '';
        const trimmed = String(text).trim();
        const cleaned = trimmed.replace(/^\d+(\.\d+)*\s*[:.-]?\s*/, '');
        return num ? `${num} ${cleaned}` : cleaned;
      };

      rowsToExport.forEach((sc, idx) => {
        const curNodeId = sc.nodeId?._id ? String(sc.nodeId._id) : (sc.nodeId ? String(sc.nodeId) : null);
        if (exportAll && curNodeId !== lastNodeId) {
          lastNodeId = curNodeId;
          devCounter = 0;
          causeCounter = 0;
          consCounter = 0;
          safeCounter = 0;
          lastDevId = null;
          lastCauseId = null;
          lastConsKey = null;
        }
        const curDevId = sc.deviationId?._id ? String(sc.deviationId._id) : (sc.deviationId ? String(sc.deviationId) : null);
        const curCauseId = sc.causeId?._id ? String(sc.causeId._id) : (sc.causeId ? String(sc.causeId) : null);
        const consKey = sc.consequenceGroupId || String(sc._id);

        const isSameDev = Boolean(curDevId && lastDevId && curDevId === lastDevId);
        const isSameCause = Boolean(isSameDev && curCauseId && lastCauseId && curCauseId === lastCauseId);
        const isSameCons = Boolean(isSameCause && lastConsKey && consKey === lastConsKey);

        if (!isSameDev) {
          devCounter++;
          causeCounter = 0;
        }
        if (!isSameCause) {
          causeCounter++;
          consCounter = 0;
        }
        if (!isSameCons) {
          consCounter++;
          safeCounter = 0;
        }
        if (sc.presentProtection && sc.presentProtection.trim()) {
          safeCounter++;
        }

        lastDevId = curDevId;
        lastCauseId = curCauseId;
        lastConsKey = consKey;

        const causeNum = `${devCounter}.${causeCounter}`;
        const consNum = `${devCounter}.${causeCounter}.${consCounter}`;
        const safeNum = (sc.presentProtection && sc.presentProtection.trim()) ? `${devCounter}.${causeCounter}.${consCounter}.${safeCounter}` : '';

        const rowData = [
          escape(isSameDev ? '' : devCounter),
          escape(isSameDev ? '' : sc.deviationId?.parameter),
          escape(isSameDev ? '' : sc.deviationId?.processFlowMaterial),
          escape(isSameDev ? '' : sc.deviationId?.locationFrom),
          escape(isSameDev ? '' : sc.deviationId?.locationTo),
          escape(isSameDev ? '' : sc.deviationId?.deviationAuto),
          escape(isSameCause ? '' : formatWithNumber(causeNum, sc.causeId?.description)),
          escape(isSameCons ? '' : formatWithNumber(consNum, sc.consequencesImmediate)),
          escape(isSameCons ? '' : sc.consequencesUltimate),
          escape(isSameCons ? '' : sc.consequenceCategory),
          escape(isSameCons ? '' : sc.inherentRiskS),
          escape(isSameCons ? '' : sc.inherentRiskL),
          escape(isSameCons ? '' : sc.inherentRiskRR),
          escape(formatWithNumber(safeNum, sc.presentProtection)),
          ...(csvHasBowtie ? [escape(sc.safeguardType || '')] : []),
          escape(sc.mitigatedRiskS),
          escape(sc.mitigatedRiskL),
          escape(sc.mitigatedRiskRR),
          escape(sc.additionalProtection ? `${sc.recommendationNo || sc.displayRecNo ? (sc.recommendationNo || sc.displayRecNo) + ': ' : ''}${sc.additionalProtection}` : ''),
          ...(csvHasBowtie ? [escape(sc.additionalProtectionType || '')] : []),
          escape(sc.residualRiskS),
          escape(sc.residualRiskL),
          escape(sc.residualRiskRR),
          escape(sc.remarks),
          escape(sc.status),
          escape(sc.isLopa ? 'Yes' : 'No'),
          escape(sc.isBowtie ? 'Yes' : 'No')
        ];

        if (exportAll) {
          rowData.unshift(escape(sc.nodeId?.description || 'Node'));
        }

        csv += rowData.join(',') + '\n';
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `PHA_Worksheet_${exportAll ? 'All_Nodes' : (selectedNode?.description || 'Node').replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
      link.click();
    } catch (err) {
      console.error('Error exporting CSV:', err);
      let reason = err.message || 'Unknown error occurred.';
      if (reason.includes('Failed to fetch')) {
        reason = 'Network connection failed or server is unreachable. Please check your internet connection.';
      }
      alert(`⚠️ CSV Export Failed!\n\nReason: ${reason}\n\nTechnical details: ${err.message}`);
    }
  };

  // Export to Excel with Matrix Rating Colors and Merged Cells (Issues 1, 4, 8, 9)
  const exportToExcel = async (exportAll = false) => {
    try {
      const escapeHtml = (str) => {
        if (str === null || str === undefined) return '';
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#039;');
      };

      const apiUrl = API_BASE;
      let exportData = [];
      let studyNodes = nodes || [];
      let activeCriteria = riskCriteria;

      if (exportAll) {
        const token = localStorage.getItem('token');
        const res = await fetch(`${apiUrl}/api/studies/${study._id}/full-export-data`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || `Failed to fetch full study data (HTTP ${res.status})`);
        }
        const full = await res.json();
        exportData = full.scenarios || [];
        studyNodes = sortNodes(full.nodes || nodes || []);
        if (full.riskCriteria) activeCriteria = full.riskCriteria;
      } else {
        exportData = processedScenarios || [];
        studyNodes = selectedNode ? [selectedNode] : (nodes || []);
      }

      const getCellColor = (s, l) => {
        if (!s || !l || !activeCriteria) return 'transparent';
        const cell = activeCriteria.matrixCells?.find(c => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l));
        if (!cell) return 'transparent';
        const cat = activeCriteria.riskCategories?.find(c => c.name === cell.category);
        return cat ? cat.color : 'transparent';
      };

      // Unified recommendation map across the export dataset to ensure matching R numbers
      const sortedFullScenarios = sortStudyScenarios(exportData, studyNodes);
      const { studyRecMap } = buildStudyRecommendationRegistry(sortedFullScenarios);

      const rawSheetName = exportAll ? 'HAZOP All Nodes' : (selectedNode?.description || 'HAZOP Worksheet');
      const excelHasBowtie = exportData.some(s => !!s.isBowtie || (s.safeguardType && s.safeguardType !== '') || (s.additionalProtectionType && s.additionalProtectionType !== ''));
      const cleanSheetName = rawSheetName.replace(/[[\]*?:/\\]/g, '_').substring(0, 31);

      let tableHtml = `
        <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
          <!--[if gte mso 9]>
          <xml>
            <x:ExcelWorkbook>
              <x:ExcelWorksheets>
                <x:ExcelWorksheet>
                  <x:Name>${escapeHtml(cleanSheetName)}</x:Name>
                  <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
                </x:ExcelWorksheet>
              </x:ExcelWorksheets>
            </x:ExcelWorkbook>
          </xml>
          <![endif]-->
          <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
          <style>
            th { background-color: #0f172a; color: #ffffff; font-weight: bold; border: 1px solid #94a3b8; padding: 6px; font-size: 11px; text-align: center; }
            td { border: 1px solid #cbd5e1; padding: 5px; font-size: 11px; vertical-align: top; }
            .th-sub { background-color: #1e293b; color: #e2e8f0; font-size: 10px; }
            .node-banner { background-color: #0284c7; color: #ffffff; font-size: 13px; font-weight: bold; padding: 8px; }
          </style>
        </head>
        <body>
          <h2>HAZOP WORKSHEET - ${escapeHtml(study?.studyName || '')}</h2>
          <p>Project: ${escapeHtml(study?.projectName || '')} | Facility: ${escapeHtml(study?.facility || study?.facilityName || study?.siteLocation || '')}${study?.plantUnit ? ` | Plant/Unit: ${escapeHtml(study.plantUnit)}` : ''} | Date: ${new Date().toLocaleDateString()}</p>
          <table border="1">
            <thead>
              <tr>
                <th rowspan="2">SR.</th>
                <th rowspan="2">DEVIATION</th>
                <th rowspan="2">CAUSE</th>
                <th colspan="2">CONSEQUENCES</th>
                <th rowspan="2">CAT</th>
                <th colspan="3">INHERENT RISK</th>
                <th rowspan="2">EXISTING PROTECTION (SAFEGUARDS / IPLS / BARRIERS)</th>
                ${excelHasBowtie ? '<th rowspan="2">TYPE (P/M)</th>' : ''}
                <th colspan="3">MITIGATED RISK</th>
                <th rowspan="2">RECOMMENDATIONS (ADDITIONAL PROTECTION)</th>
                ${excelHasBowtie ? '<th rowspan="2">REC TYPE (P/M)</th>' : ''}
                <th colspan="3">RESIDUAL RISK</th>
                <th rowspan="2">REMARKS</th>
                <th rowspan="2">STATUS</th>
                <th rowspan="2">LOPA</th>
                <th rowspan="2">BOWTIE</th>
              </tr>
              <tr>
                <th class="th-sub">Immediate</th>
                <th class="th-sub">Ultimate</th>
                <th class="th-sub">S</th><th class="th-sub">L</th><th class="th-sub">RR</th>
                <th class="th-sub">S</th><th class="th-sub">L</th><th class="th-sub">RR</th>
                <th class="th-sub">S</th><th class="th-sub">L</th><th class="th-sub">RR</th>
              </tr>
            </thead>
            <tbody>
      `;

      // Helper to render rows with rowspan to PREVENT data repeating 2-3 times (Issue 8)
      const renderNodeRows = (nodeScenarios, nodeName) => {
        let rowsHtml = '';
        if (nodeName) {
          rowsHtml += `<tr><td colspan="${excelHasBowtie ? 22 : 20}" class="node-banner">📁 NODE: ${escapeHtml(nodeName)}</td></tr>`;
        }

        const sorted = sortStudyScenarios(nodeScenarios, studyNodes);

        const getConsKey = (s) => s.consequenceGroupId || s._id;
        const getSafeKey = (s) => s.safeguardGroupId || s._id;

        const getDevText = (s) => {
          if (s.deviationId?.deviationAuto) return s.deviationId.deviationAuto;
          if (s.deviationId?.deviation) return s.deviationId.deviation;
          const id = s.deviationId?._id || s.deviationId;
          const dObj = (allDeviations || []).find(d => String(d._id) === String(id));
          return dObj?.deviationAuto || dObj?.deviation || '';
        };

        const getCauseText = (s) => {
          if (s.causeId?.description) return s.causeId.description;
          const id = s.causeId?._id || s.causeId;
          const cObj = (allCauses || []).find(c => String(c._id) === String(id));
          return cObj?.description || '';
        };

        const getDevId = (s) => s.deviationId?._id ? String(s.deviationId._id) : (s.deviationId ? String(s.deviationId) : '');
        const getCauseId = (s) => s.causeId?._id ? String(s.causeId._id) : (s.causeId ? String(s.causeId) : '');

        let devCounter = 0;
        let causeCounter = 0;
        let consCounter = 0;
        let safeCounter = 0;

        const formatWithNumber = (num, text) => {
          if (!text || !String(text).trim()) return '';
          const trimmed = String(text).trim();
          const cleaned = trimmed.replace(/^\d+(\.\d+)*\s*[:.-]?\s*/, '');
          return num ? `${num} ${cleaned}` : cleaned;
        };

        const isNewRecList = [];
        for (let i = 0; i < sorted.length; i++) {
          const sc = sorted[i];
          const prevSc = i > 0 ? sorted[i - 1] : null;
          const isNewDev = !prevSc || getDevId(sc) !== getDevId(prevSc);
          const isNewCause = isNewDev || getCauseId(sc) !== getCauseId(prevSc);
          const isNewCons = isNewCause || getConsKey(sc) !== getConsKey(prevSc);
          let isNewRec = isNewCons;
          if (!isNewRec && prevSc) {
            if (sc.recommendationGroupId) {
              isNewRec = sc.recommendationGroupId !== prevSc.recommendationGroupId;
            } else if (sc.additionalProtection && sc.additionalProtection.trim() !== '') {
              if (!prevSc.additionalProtection || prevSc.additionalProtection.trim() === '') {
                isNewRec = true;
              } else if (sc.additionalProtection.trim() !== prevSc.additionalProtection.trim()) {
                isNewRec = true;
              }
            }
          }
          isNewRecList.push(isNewRec);
        }

        for (let i = 0; i < sorted.length; i++) {
          const sc = sorted[i];
          const prevSc = i > 0 ? sorted[i - 1] : null;

          const isNewDev = !prevSc || getDevId(sc) !== getDevId(prevSc);
          if (isNewDev) {
            devCounter++;
            causeCounter = 0;
          }
          const isNewCause = isNewDev || getCauseId(sc) !== getCauseId(prevSc);
          if (isNewCause) {
            causeCounter++;
            consCounter = 0;
          }
          const isNewCons = isNewCause || getConsKey(sc) !== getConsKey(prevSc);
          if (isNewCons) {
            consCounter++;
            safeCounter = 0;
          }
          const isNewSafe = isNewCons || getSafeKey(sc) !== getSafeKey(prevSc);
          if (isNewSafe) {
            if (sc.presentProtection && sc.presentProtection.trim()) {
              safeCounter++;
            }
          }
          const isNewRec = isNewRecList[i];

          let devSpan = 1;
          if (isNewDev) {
            for (let j = i + 1; j < sorted.length; j++) {
              if (getDevId(sorted[j]) === getDevId(sc)) devSpan++;
              else break;
            }
          }

          let causeSpan = 1;
          if (isNewCause) {
            for (let j = i + 1; j < sorted.length; j++) {
              if (getDevId(sorted[j]) === getDevId(sc) && getCauseId(sorted[j]) === getCauseId(sc)) causeSpan++;
              else break;
            }
          }

          let consSpan = 1;
          if (isNewCons) {
            for (let j = i + 1; j < sorted.length; j++) {
              if (getDevId(sorted[j]) === getDevId(sc) && getCauseId(sorted[j]) === getCauseId(sc) && getConsKey(sorted[j]) === getConsKey(sc)) consSpan++;
              else break;
            }
          }

          let safeSpan = 1;
          if (isNewSafe) {
            for (let j = i + 1; j < sorted.length; j++) {
              if (getDevId(sorted[j]) === getDevId(sc) && getCauseId(sorted[j]) === getCauseId(sc) && getConsKey(sorted[j]) === getConsKey(sc) && getSafeKey(sorted[j]) === getSafeKey(sc)) safeSpan++;
              else break;
            }
          }

          let recSpan = 1;
          if (isNewRec) {
            for (let j = i + 1; j < sorted.length; j++) {
              if (getDevId(sorted[j]) === getDevId(sc) && getCauseId(sorted[j]) === getCauseId(sc) && getConsKey(sorted[j]) === getConsKey(sc) && !isNewRecList[j]) recSpan++;
              else break;
            }
          }

          const irColor = getCellColor(sc.inherentRiskS, sc.inherentRiskL);
          const mrColor = getCellColor(sc.mitigatedRiskS, sc.mitigatedRiskL);
          const rrColor = getCellColor(sc.residualRiskS, sc.residualRiskL);

          let recLabel = '';
          if (sc.additionalProtection && sc.additionalProtection.trim()) {
            const key = normalizeRecText(sc.additionalProtection);
            const rNum = studyRecMap.get(key) || sc.recommendationNo || sc.displayRecNo || '';
            recLabel = rNum ? `[${rNum}] ` : '';
          }

          const devText = getDevText(sc);
          const causeText = getCauseText(sc);

          rowsHtml += `<tr>`;
          if (isNewDev) {
            rowsHtml += `<td align="center" rowspan="${devSpan}">${devCounter}</td>`;
            rowsHtml += `<td rowspan="${devSpan}"><b>${escapeHtml(devText)}</b></td>`;
          }

          const causeNum = `${devCounter}.${causeCounter}`;
          const consNum = `${devCounter}.${causeCounter}.${consCounter}`;
          const safeNum = (sc.presentProtection && sc.presentProtection.trim()) ? `${devCounter}.${causeCounter}.${consCounter}.${safeCounter}` : '';

          if (isNewCause) {
            rowsHtml += `<td rowspan="${causeSpan}">${escapeHtml(formatWithNumber(causeNum, causeText))}</td>`;
          }

          if (isNewCons) {
            rowsHtml += `<td rowspan="${consSpan}">${escapeHtml(formatWithNumber(consNum, sc.consequencesImmediate))}</td>`;
            rowsHtml += `<td rowspan="${consSpan}">${escapeHtml(sc.consequencesUltimate || '')}</td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center">${escapeHtml(sc.consequenceCategory || '')}</td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center"><b>${escapeHtml(sc.inherentRiskS || '')}</b></td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center"><b>${escapeHtml(sc.inherentRiskL || '')}</b></td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center" style="background-color: ${irColor}; font-weight: bold; color: ${irColor !== 'transparent' ? '#000' : 'inherit'}">${escapeHtml(sc.inherentRiskRR || '')}</td>`;
          }

          if (isNewSafe) {
            rowsHtml += `<td rowspan="${safeSpan}">${escapeHtml(formatWithNumber(safeNum, sc.presentProtection))}</td>`;
            if (excelHasBowtie) {
              rowsHtml += `<td rowspan="${safeSpan}" align="center"><b>${escapeHtml(sc.safeguardType || '')}</b></td>`;
            }
          }

          if (isNewCons) {
            rowsHtml += `<td rowspan="${consSpan}" align="center"><b>${escapeHtml(sc.mitigatedRiskS || '')}</b></td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center"><b>${escapeHtml(sc.mitigatedRiskL || '')}</b></td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center" style="background-color: ${mrColor}; font-weight: bold; color: ${mrColor !== 'transparent' ? '#000' : 'inherit'}">${escapeHtml(sc.mitigatedRiskRR || '')}</td>`;
          }

          if (isNewRec) {
            rowsHtml += `<td rowspan="${recSpan}">${escapeHtml(recLabel + (sc.additionalProtection || ''))}</td>`;
            if (excelHasBowtie) {
              rowsHtml += `<td rowspan="${recSpan}" align="center"><b>${escapeHtml(sc.additionalProtectionType || '')}</b></td>`;
            }
          }

          if (isNewCons) {
            rowsHtml += `<td rowspan="${consSpan}" align="center"><b>${escapeHtml(sc.residualRiskS || '')}</b></td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center"><b>${escapeHtml(sc.residualRiskL || '')}</b></td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center" style="background-color: ${rrColor}; font-weight: bold; color: ${rrColor !== 'transparent' ? '#000' : 'inherit'}">${escapeHtml(sc.residualRiskRR || '')}</td>`;
          }

          rowsHtml += `<td>${escapeHtml(sc.remarks || '')}</td>`;
          rowsHtml += `<td align="center">${escapeHtml(sc.status || '')}</td>`;
          if (isNewCons) {
            rowsHtml += `<td rowspan="${consSpan}" align="center">${sc.isLopa ? '✓ LOPA' : ''}</td>`;
            rowsHtml += `<td rowspan="${consSpan}" align="center">${sc.isBowtie ? '✓ BOWTIE' : ''}</td>`;
          }
          rowsHtml += `</tr>`;
        }
        return rowsHtml;
      };

      if (exportAll) {
        studyNodes.forEach((node, nodeIdx) => {
          const nodeScs = exportData.filter(s => {
            const sNId = s.nodeId?._id ? String(s.nodeId._id) : (s.nodeId ? String(s.nodeId) : '');
            return sNId === String(node._id);
          });
          if (nodeScs.length > 0) {
            const num = node.nodeNumber || (nodeIdx + 1);
            tableHtml += renderNodeRows(nodeScs, `Node ${num}: ${node.description || 'Node'}`);
          }
        });
      } else {
        const num = selectedNode?.nodeNumber || (nodes.findIndex(n => String(n._id) === String(selectedNode?._id)) + 1);
        tableHtml += renderNodeRows(exportData, selectedNode ? `Node ${num}: ${selectedNode.description}` : '');
      }

      tableHtml += `</tbody></table></body></html>`;

      const blob = new Blob([tableHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const safeDesc = (exportAll ? 'All_Nodes' : (selectedNode?.description || 'Node')).replace(/[/\\?%*:|"<>]/g, '_');
      link.download = `PHA_Worksheet_${safeDesc}.xls`;
      link.click();
    } catch (err) {
      console.error('Error exporting Excel:', err);
      let reason = err.message || 'Unknown error occurred.';
      if (reason.includes('Failed to fetch')) {
        reason = 'Network connection failed or server is unreachable. Please check your internet connection.';
      } else if (reason.includes('401')) {
        reason = 'Your login session has expired. Please refresh the page and log in again.';
      } else if (reason.includes('403')) {
        reason = 'Access denied. You do not have permission to export this study.';
      } else if (reason.includes('404')) {
        reason = 'Study or node data was not found on the server.';
      } else if (reason.includes('500') || reason.includes('502') || reason.includes('504')) {
        reason = 'Server timeout or database error while generating large export. Please try again or export node-by-node.';
      }
      alert(`⚠️ Excel Export Failed!\n\nReason: ${reason}\n\nTechnical details: ${err.message}`);
    }
  };

  // Fixed PDF Export with Recommendations & Proper Headers (Issues 2, 8)
  const exportToPDF = async (exportAll = true) => {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert("PDF library is still loading. Please check your internet connection or refresh the page.");
      return;
    }
    
    if (!study || !study._id) {
      alert("Study not found.");
      return;
    }

    try {
      const apiUrl = API_BASE;
      const token = localStorage.getItem('token');
      const fetchUrl = (exportAll || !selectedNodeId)
        ? `${apiUrl}/api/studies/${study._id}/full-export-data`
        : `${apiUrl}/api/studies/${study._id}/full-export-data?nodeId=${selectedNodeId}`;
      const response = await fetch(fetchUrl, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.message || `Failed to fetch study data (HTTP ${response.status})`);
      }
      const data = await response.json();
      if (!data || !data.study) {
        throw new Error('Study data is missing or incomplete on the server.');
      }
      
      const activeRiskCriteria = data.riskCriteria || riskCriteria;

      const hexToRgb = (hex) => {
        if (!hex || typeof hex !== 'string') return null;
        let c = hex.trim();
        if (c.startsWith('#')) c = c.slice(1);
        if (c.length === 3) {
          c = c.split('').map(char => char + char).join('');
        }
        if (c.length === 6) {
          const num = parseInt(c, 16);
          if (!isNaN(num)) {
            return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
          }
        }
        return null;
      };

      const getPdfRiskColor = (sVal, lVal, scoreVal) => {
        const s = parseInt(sVal);
        const l = parseInt(lVal);
        const val = parseInt(scoreVal);

        if (activeRiskCriteria) {
          // 1. Look up exact matrix cell by (s, l)
          if (!isNaN(s) && !isNaN(l) && s > 0 && l > 0) {
            const cell = activeRiskCriteria.matrixCells?.find(
              c => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l)
            );
            if (cell) {
              const cat = activeRiskCriteria.riskCategories?.find(c => c.name === cell.category);
              if (cat?.color) {
                const rgb = hexToRgb(cat.color);
                if (rgb) return rgb;
              }
            }
          }

          // 2. Look up by score in matrix cells if s or l is missing
          if (!isNaN(val) && val > 0) {
            const cell = activeRiskCriteria.matrixCells?.find(c => Number(c.score) === val);
            if (cell) {
              const cat = activeRiskCriteria.riskCategories?.find(c => c.name === cell.category);
              if (cat?.color) {
                const rgb = hexToRgb(cat.color);
                if (rgb) return rgb;
              }
            }
          }
        }

        // 3. Fallback based on standard risk matrix:
        // Score 1-5: Low (Green)
        // Score 6-11: Medium (Yellow)
        // Score 12-19: High (Orange)
        // Score 20+: Extreme (Red)
        if (!isNaN(val) && val > 0) {
          if (val >= 20) return [239, 68, 68];   // Red (#ef4444)
          if (val >= 12) return [249, 115, 22];  // Orange (#f97316)
          if (val >= 6) return [234, 179, 8];    // Yellow (#eab308)
          return [34, 197, 94];                  // Green (#22c55e)
        }

        return null;
      };

      const doc = new window.jspdf.jsPDF('landscape', 'pt', 'a4');
      const pageWidth = doc.internal.pageSize.width;
      
      const primaryDark = [15, 23, 42]; 
      const primaryTeal = [13, 148, 136]; 
      const headerText = 255;
      const rowLight = [248, 250, 252];
      
      // Page 1: General Info
      doc.setFillColor(primaryDark[0], primaryDark[1], primaryDark[2]);
      doc.rect(0, 0, pageWidth, 60, 'F');
      
      doc.setFontSize(22);
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.text("HAZOP Study Report", 40, 38);
      
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(10);
      
      doc.autoTable({
        startY: 80,
        theme: 'grid',
        head: [['Facility Information', 'Study Duration']],
        body: [
          [
            `Company: ${data.study.companyCode || ''}\nFacility: ${data.study.facilityName || data.study.facility || data.study.siteLocation || ''}\nPlant Unit: ${data.study.plantUnit || ''}`, 
            `Start Date: ${data.study.createdAt ? new Date(data.study.createdAt).toLocaleDateString() : ''}`
          ]
        ],
        headStyles: { fillColor: primaryDark, textColor: headerText, fontStyle: 'bold', fontSize: 11 },
        styles: { fontSize: 9.5, cellPadding: 8, lineColor: [200, 200, 200] }
      });

      doc.autoTable({
        startY: doc.lastAutoTable.finalY + 20,
        theme: 'grid',
        head: [['Scope and Objective']],
        body: [[`Scope: ${data.study.scope || ''}\nObjective: ${data.study.objective || ''}`]],
        headStyles: { fillColor: primaryTeal, textColor: headerText, fontStyle: 'bold', fontSize: 11 },
        styles: { fontSize: 9.5, cellPadding: 8, lineColor: [200, 200, 200] }
      });

      if (data.study.assumptions && data.study.assumptions.length > 0) {
        doc.autoTable({
          startY: doc.lastAutoTable.finalY + 20,
          theme: 'grid',
          head: [['Assumption', 'Valid?', 'Comments']],
          body: data.study.assumptions.map(a => [a.assumption || '', a.valid || '', a.comments || '']),
          headStyles: { fillColor: primaryDark, textColor: headerText, fontStyle: 'bold', fontSize: 11 },
          styles: { fontSize: 9.5, cellPadding: 8, lineColor: [200, 200, 200] },
          alternateRowStyles: { fillColor: rowLight }
        });
      }

      // Page 2: Team Members & Sessions (only add if data exists)
      const hasTeam = data.teamMembers && data.teamMembers.length > 0;
      const hasSessions = data.sessions && data.sessions.length > 0;
      if (hasTeam || hasSessions) {
        doc.addPage();
        doc.setFillColor(primaryTeal[0], primaryTeal[1], primaryTeal[2]);
        doc.rect(0, 0, pageWidth, 60, 'F');
        doc.setFontSize(22);
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.text("Team Members & Sessions", 40, 38);
        
        if (hasTeam) {
          doc.autoTable({
            startY: 80,
            theme: 'grid',
            head: [['#', 'Name', 'Role', 'Discipline / Expertise', 'Company / Affiliation', 'Sessions Attended']],
            body: data.teamMembers.map((t, idx) => {
              let attendedList = [];
              if (t.attendanceDates) {
                if (t.attendanceDates instanceof Map) {
                  attendedList = Array.from(t.attendanceDates.entries()).filter(([d, a]) => a).map(([d]) => d);
                } else if (typeof t.attendanceDates === 'object') {
                  attendedList = Object.entries(t.attendanceDates).filter(([d, a]) => a).map(([d]) => d);
                }
              }
              const attendanceStr = attendedList.length > 0 ? attendedList.join(', ') : 'All / General';
              return [
                String(idx + 1),
                t.fullName || t.name || '-',
                t.role || t.title || '-',
                t.discipline || t.expertise || t.department || '-',
                t.company || t.organization || '-',
                attendanceStr
              ];
            }),
            headStyles: { fillColor: primaryDark, textColor: headerText, fontStyle: 'bold', fontSize: 10 },
            styles: { fontSize: 8.5, cellPadding: 6, lineColor: [200, 200, 200] },
            alternateRowStyles: { fillColor: rowLight },
            columnStyles: {
              0: { cellWidth: 20, halign: 'center' },
              1: { cellWidth: 120 },
              2: { cellWidth: 100 },
              3: { cellWidth: 130 },
              4: { cellWidth: 140 },
              5: { cellWidth: 160 }
            }
          });
        }

        if (hasSessions) {
          doc.autoTable({
            startY: doc.lastAutoTable ? doc.lastAutoTable.finalY + 20 : 80,
            theme: 'grid',
            head: [['Date', 'Duration', 'Description', 'Places Used']],
            body: data.sessions.map(s => [s.date || '', s.duration || '', s.description || '', s.placesUsed || '']),
            headStyles: { fillColor: primaryDark, textColor: headerText, fontStyle: 'bold', fontSize: 10 },
            styles: { fontSize: 9, cellPadding: 6, lineColor: [200, 200, 200] },
            alternateRowStyles: { fillColor: rowLight }
          });
        }
      }

      if (data.documents && data.documents.length > 0) {
        doc.addPage();
        doc.setFillColor(primaryDark[0], primaryDark[1], primaryDark[2]);
        doc.rect(0, 0, pageWidth, 60, 'F');
        doc.setFontSize(22);
        doc.setTextColor(255, 255, 255);
        doc.text("Study Documents & Drawings", 40, 38);
        doc.autoTable({
          startY: 80,
          theme: 'grid',
          head: [['#', 'Drawing / Document ID', 'Rev', 'Document Type', 'Description', 'File / Link / Places Used']],
          body: data.documents.map((d, idx) => [
            String(idx + 1),
            d.drawingId || d.documentId || '-',
            (d.revision !== undefined && d.revision !== null && String(d.revision).trim() !== '') ? String(d.revision) : (d.revisionNumber || '0'),
            d.documentType || 'P&ID',
            d.description || d.title || '-',
            d.hyperlink || d.originalFileName || d.placesUsed || '-'
          ]),
          headStyles: { fillColor: primaryTeal, textColor: headerText, fontStyle: 'bold', fontSize: 10 },
          styles: { fontSize: 8.5, cellPadding: 6, lineColor: [200, 200, 200] },
          alternateRowStyles: { fillColor: rowLight },
          columnStyles: {
            0: { cellWidth: 22, halign: 'center' },
            1: { cellWidth: 105 },
            2: { cellWidth: 32, halign: 'center' },
            3: { cellWidth: 70, halign: 'center' },
            4: { cellWidth: 180 },
            5: { cellWidth: 140 }
          }
        });
      }

      if (data.revisions && data.revisions.length > 0) {
        doc.autoTable({
          startY: doc.lastAutoTable ? doc.lastAutoTable.finalY + 20 : 80,
          theme: 'grid',
          head: [['Rev', 'Start Date', 'End Date', 'Changes Made', 'Changed By', 'Reviewed By', 'Approved By']],
          body: data.revisions.map(r => [r.revision || '', r.startDate || '', r.endDate || '', r.changesMade || '', r.changedBy || '', r.reviewBy || '', r.approvedBy || '']),
          headStyles: { fillColor: primaryDark, textColor: headerText, fontStyle: 'bold', fontSize: 10 },
          styles: { fontSize: 9, cellPadding: 6, lineColor: [200, 200, 200] },
          alternateRowStyles: { fillColor: rowLight }
        });
      }



      const allStudyNodes = sortNodes(data.nodes || nodes || []);
      const nodesToExport = (exportAll || !selectedNodeId)
        ? allStudyNodes
        : allStudyNodes.filter(n => String(n._id) === String(selectedNodeId));
      const finalNodes = nodesToExport.length > 0 ? nodesToExport : (selectedNode ? [selectedNode] : allStudyNodes);

      if (finalNodes && finalNodes.length > 0) {
        doc.addPage();
        doc.setFillColor(primaryTeal[0], primaryTeal[1], primaryTeal[2]);
        doc.rect(0, 0, pageWidth, 60, 'F');
        doc.setFontSize(22);
        doc.setTextColor(255, 255, 255);
        doc.text("Study Nodes", 40, 38);
        doc.autoTable({
          startY: 80,
          theme: 'grid',
          head: [['Node #', 'Title', 'Description', 'Intention', 'Drawings / References']],
          body: finalNodes.map((n, i) => [
            n.nodeNumber || String(i + 1),
            n.nodeTitle || n.description || '',
            n.description || '',
            n.intention || '',
            n.drawings || n.boundary || ''
          ]),
          headStyles: { fillColor: primaryDark, textColor: headerText, fontStyle: 'bold', fontSize: 10 },
          styles: { fontSize: 9, cellPadding: 6, lineColor: [200, 200, 200] },
          alternateRowStyles: { fillColor: rowLight }
        });
      }

      // Pre-compute unified recommendation numbering across all nodes for report fidelity
      const sortedPdfScenarios = sortStudyScenarios(data.scenarios || [], allStudyNodes);
      const pdfRegistry = buildStudyRecommendationRegistry(sortedPdfScenarios);
      const studyRecMap = pdfRegistry.studyRecMap;

      // Page N: Worksheets per Node (including Remarks and Status)


      if (finalNodes && finalNodes.length > 0) {
        finalNodes.forEach((node, nodeIdx) => {
          doc.addPage();
          doc.setFillColor(primaryDark[0], primaryDark[1], primaryDark[2]);
          doc.rect(0, 0, pageWidth, 60, 'F');
          doc.setFontSize(18);
          doc.setTextColor(255, 255, 255);

          const nodeNum = node.nodeNumber || String(nodeIdx + 1);
          const nodeDesc = node.description || '';
          const nodeTitleText = nodeDesc.toLowerCase().startsWith('node')
            ? nodeDesc
            : `Node ${nodeNum}: ${nodeDesc}`;
          doc.text(`HAZOP Worksheet (${nodeTitleText})`, 40, 38);
          
          const head = [[
            { content: '#', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'DEVIATION', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'CAUSE', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'CONSEQUENCES', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'CAT', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'I-RISK', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
            { content: 'SAFEGUARDS', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'M-RISK', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
            { content: 'RECOMMENDATIONS', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'R-RISK', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
            { content: 'REMARKS', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'STATUS', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } }
          ], [
            { content: 'S', styles: { halign: 'center' } },
            { content: 'L', styles: { halign: 'center' } },
            { content: 'RR', styles: { halign: 'center' } },
            { content: 'S', styles: { halign: 'center' } },
            { content: 'L', styles: { halign: 'center' } },
            { content: 'RR', styles: { halign: 'center' } },
            { content: 'S', styles: { halign: 'center' } },
            { content: 'L', styles: { halign: 'center' } },
            { content: 'RR', styles: { halign: 'center' } }
          ]];

          const rawNodeScenarios = (data.scenarios || []).filter(s => {
            const sNodeId = s.nodeId?._id ? String(s.nodeId._id) : (s.nodeId ? String(s.nodeId) : '');
            return sNodeId === String(node._id);
          });
          const nodeScenarios = sortStudyScenarios(rawNodeScenarios, [node]);

          // Consolidate consequence group level risks so multi-safeguard rows cleanly inherit group values
          const consGroupMap = {};
          nodeScenarios.forEach(s => {
            const key = s.consequenceGroupId || String(s._id);
            if (!consGroupMap[key]) {
              consGroupMap[key] = {
                cons: [s.consequencesImmediate, s.consequencesUltimate].filter(Boolean).join('\n'),
                cat: s.consequenceCategory || '',
                iS: s.inherentRiskS || '',
                iL: s.inherentRiskL || '',
                mS: s.mitigatedRiskS || '',
                mL: s.mitigatedRiskL || '',
                rS: s.residualRiskS || '',
                rL: s.residualRiskL || ''
              };
            } else {
              const g = consGroupMap[key];
              if (!g.cons) g.cons = [s.consequencesImmediate, s.consequencesUltimate].filter(Boolean).join('\n');
              if (!g.cat && s.consequenceCategory) g.cat = s.consequenceCategory;
              if (!g.iS && s.inherentRiskS) g.iS = s.inherentRiskS;
              if (!g.iL && s.inherentRiskL) g.iL = s.inherentRiskL;
              if (!g.mS && s.mitigatedRiskS) g.mS = s.mitigatedRiskS;
              if (!g.mL && s.mitigatedRiskL) g.mL = s.mitigatedRiskL;
              if (!g.rS && s.residualRiskS) g.rS = s.residualRiskS;
              if (!g.rL && s.residualRiskL) g.rL = s.residualRiskL;
            }
          });

          const calcScore = (sVal, lVal) => {
            const s = parseInt(sVal);
            const l = parseInt(lVal);
            if (isNaN(s) || isNaN(l) || !s || !l) return '';
            if (activeRiskCriteria?.matrixCells) {
              const cell = activeRiskCriteria.matrixCells.find(c => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l));
              if (cell && cell.score) return String(cell.score);
            }
            return String(s * l);
          };

          let lastDevId = null;
          let lastCauseId = null;
          let lastConsKey = null;
          let devCounter = 0;
          let causeCounter = 0;
          let consCounter = 0;
          let safeCounter = 0;

          const formatWithNumber = (num, text) => {
            if (!text || !String(text).trim()) return '';
            const trimmed = String(text).trim();
            const cleaned = trimmed.replace(/^\d+(\.\d+)*\s*[:.-]?\s*/, '');
            return num ? `${num} ${cleaned}` : cleaned;
          };

          const body = nodeScenarios.map((s, idx) => {
            const consKey = s.consequenceGroupId || String(s._id);
            const g = consGroupMap[consKey] || {};

            const curDevId = s.deviationId?._id ? String(s.deviationId._id) : (s.deviationId ? String(s.deviationId) : null);
            const curCauseId = s.causeId?._id ? String(s.causeId._id) : (s.causeId ? String(s.causeId) : null);

            const isSameDev = curDevId && curDevId === lastDevId;
            const isSameCause = isSameDev && curCauseId && curCauseId === lastCauseId;
            const isSameCons = isSameCause && consKey === lastConsKey;

            if (!isSameDev) {
              devCounter++;
              causeCounter = 0;
            }
            if (!isSameCause) {
              causeCounter++;
              consCounter = 0;
            }
            if (!isSameCons) {
              consCounter++;
              safeCounter = 0;
            }
            if (s.presentProtection && s.presentProtection.trim()) {
              safeCounter++;
            }

            lastDevId = curDevId;
            lastCauseId = curCauseId;
            lastConsKey = consKey;

            const causeNum = `${devCounter}.${causeCounter}`;
            const consNum = `${devCounter}.${causeCounter}.${consCounter}`;
            const safeNum = (s.presentProtection && s.presentProtection.trim()) ? `${devCounter}.${causeCounter}.${consCounter}.${safeCounter}` : '';

            const causeText = isSameCause ? '' : formatWithNumber(causeNum, s.causeId?.description);
            let consText = '';
            if (!isSameCons) {
              const imm = formatWithNumber(consNum, s.consequencesImmediate);
              const ult = (s.consequencesUltimate || '').trim();
              consText = imm ? (ult ? `${imm}\n${ult}` : imm) : (ult ? `${consNum} ${ult}` : '');
            }
            const safe = formatWithNumber(safeNum, s.presentProtection);

            const trimmedRec = (s.additionalProtection || '').trim();
            const recKey = normalizeRecText(trimmedRec);
            const recNum = studyRecMap.get(recKey) || s.recommendationNo || '';
            const rec = trimmedRec ? (recNum ? `[${recNum}] ${trimmedRec}` : trimmedRec) : '';

            const iS = isSameCons ? '' : (g.iS || '');
            const iL = isSameCons ? '' : (g.iL || '');
            const iRR = (iS && iL) ? calcScore(iS, iL) : '';

            const mS = isSameCons ? '' : (g.mS || '');
            const mL = isSameCons ? '' : (g.mL || '');
            const mRR = (mS && mL) ? calcScore(mS, mL) : '';

            const rS = isSameCons ? '' : (g.rS || '');
            const rL = isSameCons ? '' : (g.rL || '');
            const rRR = (rS && rL) ? calcScore(rS, rL) : '';

            return [
              isSameDev ? '' : String(devCounter), 
              isSameDev ? '' : (s.deviationId?.deviationAuto || ''), 
              causeText,
              consText,
              isSameCons ? '' : (g.cat || ''),
              iS, iL, iRR,
              safe,
              mS, mL, mRR,
              rec,
              rS, rL, rRR,
              s.remarks || '',
              s.status || ''
            ];
          });

          if (body.length === 0) {
            body.push(['-', 'No scenarios defined for this node', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
          }

          doc.autoTable({
            startY: 80, 
            head: head, 
            body: body, 
            theme: 'grid',
            rowPageBreak: 'auto',
            styles: { fontSize: 7, cellPadding: 3.5, textColor: [30, 30, 30], lineColor: [220, 220, 220] },
            headStyles: { fillColor: primaryDark, textColor: 255, halign: 'center', valign: 'middle', fontStyle: 'bold' },
            alternateRowStyles: { fillColor: rowLight },
            columnStyles: {
              0: { cellWidth: 16, halign: 'center' },
              4: { cellWidth: 16, halign: 'center' },
              5: { cellWidth: 12, halign: 'center' },
              6: { cellWidth: 12, halign: 'center' },
              7: { cellWidth: 15, halign: 'center' },
              9: { cellWidth: 12, halign: 'center' },
              10: { cellWidth: 12, halign: 'center' },
              11: { cellWidth: 15, halign: 'center' },
              13: { cellWidth: 12, halign: 'center' },
              14: { cellWidth: 12, halign: 'center' },
              15: { cellWidth: 15, halign: 'center' },
              16: { cellWidth: 48 },
              17: { cellWidth: 24, halign: 'center' }
            },
            didParseCell: function(cellData) {
               // Color RR cells (indices 7, 11, 15)
               if (cellData.section === 'body' && (cellData.column.index === 7 || cellData.column.index === 11 || cellData.column.index === 15)) {
                  const val = parseInt(cellData.cell.raw);
                  if (!isNaN(val) && val > 0) {
                     let s = '', l = '';
                     if (cellData.column.index === 7) {
                        s = cellData.row.raw?.[5];
                        l = cellData.row.raw?.[6];
                     } else if (cellData.column.index === 11) {
                        s = cellData.row.raw?.[9];
                        l = cellData.row.raw?.[10];
                     } else if (cellData.column.index === 15) {
                        s = cellData.row.raw?.[13];
                        l = cellData.row.raw?.[14];
                     }

                     if (s && l) {
                       const color = getPdfRiskColor(s, l, val);
                       if (color) {
                          cellData.cell.styles.fillColor = color;
                          const isDark = (color[0] * 299 + color[1] * 587 + color[2] * 114) / 1000 < 140;
                          cellData.cell.styles.textColor = isDark ? 255 : 0;
                          cellData.cell.styles.fontStyle = 'bold';
                          cellData.cell.styles.halign = 'center';
                          cellData.cell.styles.valign = 'middle';
                       }
                     }
                  }
               }

               // Color highlighted remarks (index 16)
               if (cellData.section === 'body' && cellData.column.index === 16) {
                 const scItem = nodeScenarios[cellData.row.index];
                 const colorHex = scItem?.remarksColor || scItem?.riskData?.remarksColor;
                 if (colorHex) {
                   const rgb = hexToRgb(colorHex);
                   if (rgb) {
                     cellData.cell.styles.fillColor = rgb;
                     cellData.cell.styles.fontStyle = 'bold';
                   }
                 }
               }
            }
          });
        });
      }

      // Page N: Recommendation Register (with Inherent, Mitigated, and Residual Risk)
      doc.addPage();
      doc.setFillColor(primaryTeal[0], primaryTeal[1], primaryTeal[2]);
      doc.rect(0, 0, pageWidth, 60, 'F');
      doc.setFontSize(22);
      doc.setTextColor(255, 255, 255);
      doc.text("Recommendation Register", 40, 38);

      // Build unified deduplicated recommendation list across the entire study
      const sortedAllScenarios = sortStudyScenarios(data.scenarios || [], allStudyNodes);

      const calcPdfScore = (sVal, lVal) => {
        const s = parseInt(sVal);
        const l = parseInt(lVal);
        if (isNaN(s) || isNaN(l) || !s || !l) return '';
        if (activeRiskCriteria?.matrixCells) {
          const cell = activeRiskCriteria.matrixCells.find(c => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l));
          if (cell && cell.score) return String(cell.score);
        }
        return String(s * l);
      };

      const uniqueRecsMap = new Map();
      let pdfRecCounter = 1;

      sortedAllScenarios.forEach(s => {
        const txt = (s.additionalProtection || '').trim();
        if (txt) {
          const key = normalizeRecText(txt);
          const nodeDesc = s.nodeId?.description || 'General Node';
          if (!uniqueRecsMap.has(key)) {
            const recNo = `R${pdfRecCounter++}`;
            const resS = s.residualRiskS || '';
            const resL = s.residualRiskL || '';
            const resRR = s.residualRiskRR || ((resS && resL) ? calcPdfScore(resS, resL) : '');

            uniqueRecsMap.set(key, {
              recNo,
              statement: txt,
              nodes: [nodeDesc],
              iS: s.inherentRiskS || '',
              iL: s.inherentRiskL || '',
              iRR: s.inherentRiskRR || ((s.inherentRiskS && s.inherentRiskL) ? calcPdfScore(s.inherentRiskS, s.inherentRiskL) : ''),
              mS: s.mitigatedRiskS || '',
              mL: s.mitigatedRiskL || '',
              mRR: s.mitigatedRiskRR || ((s.mitigatedRiskS && s.mitigatedRiskL) ? calcPdfScore(s.mitigatedRiskS, s.mitigatedRiskL) : ''),
              rS: resS,
              rL: resL,
              rRR: resRR,
              status: s.status || 'Proposed'
            });
          } else {
            const existing = uniqueRecsMap.get(key);
            if (!existing.nodes.includes(nodeDesc)) {
              existing.nodes.push(nodeDesc);
            }
          }
        }
      });

      const recRegisterHead = [[
        { content: 'Rec #', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Node', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Recommendation Statement', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Inherent Risk', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Mitigated Risk', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Residual Risk', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Status', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } }
      ], [
        { content: 'S', styles: { halign: 'center' } },
        { content: 'L', styles: { halign: 'center' } },
        { content: 'IR', styles: { halign: 'center' } },
        { content: 'S', styles: { halign: 'center' } },
        { content: 'L', styles: { halign: 'center' } },
        { content: 'MR', styles: { halign: 'center' } },
        { content: 'S', styles: { halign: 'center' } },
        { content: 'L', styles: { halign: 'center' } },
        { content: 'RR', styles: { halign: 'center' } }
      ]];

      const recRegisterBody = Array.from(uniqueRecsMap.values()).map(r => [
        r.recNo,
        r.nodes.join(', '),
        r.statement,
        r.iS, r.iL, r.iRR,
        r.mS, r.mL, r.mRR,
        r.rS, r.rL, r.rRR,
        r.status
      ]);

      if (recRegisterBody.length > 0) {
        doc.autoTable({
          startY: 80,
          theme: 'grid',
          head: recRegisterHead,
          body: recRegisterBody,
          headStyles: { fillColor: primaryDark, textColor: headerText, fontStyle: 'bold', fontSize: 9 },
          styles: { fontSize: 8, cellPadding: 5, lineColor: [200, 200, 200] },
          alternateRowStyles: { fillColor: rowLight },
          columnStyles: {
            0: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 70 },
            2: { cellWidth: 165 },
            3: { cellWidth: 14, halign: 'center' },
            4: { cellWidth: 14, halign: 'center' },
            5: { cellWidth: 18, halign: 'center' },
            6: { cellWidth: 14, halign: 'center' },
            7: { cellWidth: 14, halign: 'center' },
            8: { cellWidth: 18, halign: 'center' },
            9: { cellWidth: 14, halign: 'center' },
            10: { cellWidth: 14, halign: 'center' },
            11: { cellWidth: 18, halign: 'center' },
            12: { cellWidth: 35, halign: 'center' }
          },
          didParseCell: function(cellData) {
            // Color IR (col 5), MR (col 8), RR (col 11) cells
            if (cellData.section === 'body' && (cellData.column.index === 5 || cellData.column.index === 8 || cellData.column.index === 11)) {
              const val = parseInt(cellData.cell.raw);
              if (!isNaN(val) && val > 0) {
                let s = '', l = '';
                if (cellData.column.index === 5) {
                  s = cellData.row.raw?.[3];
                  l = cellData.row.raw?.[4];
                } else if (cellData.column.index === 8) {
                  s = cellData.row.raw?.[6];
                  l = cellData.row.raw?.[7];
                } else if (cellData.column.index === 11) {
                  s = cellData.row.raw?.[9];
                  l = cellData.row.raw?.[10];
                }

                const color = getPdfRiskColor(s, l, val);
                if (color) {
                  cellData.cell.styles.fillColor = color;
                  const isDark = (color[0] * 299 + color[1] * 587 + color[2] * 114) / 1000 < 140;
                  cellData.cell.styles.textColor = isDark ? 255 : 0;
                  cellData.cell.styles.fontStyle = 'bold';
                  cellData.cell.styles.halign = 'center';
                  cellData.cell.styles.valign = 'middle';
                }
              }
            }
          }
        });
      } else {
        doc.setTextColor(0);
        doc.setFontSize(12);
        doc.text("No recommendations found in this study.", 40, 100);
      }

      const safeStudyName = (data.study?.studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
      const nodeSuffix = exportAll ? 'All_Nodes' : (selectedNode?.description || 'Node').replace(/[/\\?%*:|"<>]/g, '_').substring(0, 30);
      doc.save(`Full_HAZOP_Report_${safeStudyName}_${nodeSuffix}.pdf`);
    } catch (e) {
      console.error('Error generating full PDF:', e);
      let reason = e.message || 'Unknown error occurred.';
      if (reason.includes('Failed to fetch')) {
        reason = 'Network connection failed or server is unreachable. Please check your internet connection.';
      } else if (reason.includes('401')) {
        reason = 'Your login session has expired. Please refresh the page and log in again.';
      } else if (reason.includes('403')) {
        reason = 'Access denied. You do not have permission to export this study.';
      } else if (reason.includes('404')) {
        reason = 'Study data was not found on the server.';
      } else if (reason.includes('500') || reason.includes('502') || reason.includes('504')) {
        reason = 'Server timeout or database error while generating PDF. Please try again.';
      } else if (reason.includes('jspdf') || reason.includes('autoTable')) {
        reason = 'PDF generation engine encountered a layout error. Please verify the study has valid node and worksheet entries.';
      }
      alert(`⚠️ PDF Generation Failed!\n\nReason: ${reason}\n\nTechnical details: ${e.message}`);
    }
  };

  // Export Only Recommendations in standardized PDF format
  const exportRecommendationsOnlyPDFHandler = async () => {
    if (!study || !study._id) {
      alert('Study not found.');
      return;
    }

    try {
      const apiUrl = API_BASE;
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };

      const [scRes, colRes, nodeRes, rcRes] = await Promise.all([
        fetch(`${apiUrl}/api/scenarios/${study._id}?hasRecommendations=true`, { headers }),
        fetch(`${apiUrl}/api/columns/${study._id}/recommendations`, { headers }),
        fetch(`${apiUrl}/api/nodes/${study._id}`, { headers }),
        fetch(`${apiUrl}/api/risk-criteria/${study._id}`, { headers })
      ]);

      if (!scRes.ok) {
        const errJson = await scRes.json().catch(() => ({}));
        throw new Error(errJson.message || `Failed to fetch recommendations (HTTP ${scRes.status})`);
      }

      const recScenarios = await scRes.json();
      const colData = colRes.ok ? await colRes.json() : { columns: [] };
      const studyNodes = nodeRes.ok ? await nodeRes.json() : (nodes || []);
      const activeCriteria = rcRes.ok ? await rcRes.json() : riskCriteria;

      const sortedRecScenarios = sortStudyScenarios(recScenarios || [], studyNodes);
      const { recNumberMap, uniqueRecommendations } = buildStudyRecommendationRegistry(sortedRecScenarios);

      exportRecommendationsOnlyPDF({
        study,
        uniqueRecommendations,
        recNumberMap,
        riskCriteria: activeCriteria,
        columns: colData.columns || []
      });
    } catch (e) {
      console.error('Error generating recommendations-only PDF:', e);
      alert(`⚠️ Recommendations PDF Generation Failed!\n\n${e.message}`);
    }
  };

  const handleRefreshWorksheet = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      if (canEdit) {
        const saveResult = await handleManualSave();
        if (saveResult && saveResult.ok === false) {
          const msg = saveResult.error ? `\n\nReason: ${saveResult.error}` : '';
          const proceed = window.confirm(
            `⚠️ Some unsaved worksheet changes could not be saved before refreshing.${msg}\n\nClick "OK" to refresh anyway (unsaved edits may be lost), or "Cancel" to stay.`
          );
          if (!proceed) return;
        }
      }
      if (pendingSavesRef.current.size > 0) {
        await Promise.allSettled(Array.from(pendingSavesRef.current));
      }

      const activeNodeId = selectedNodeId;
      await Promise.allSettled([
        fetchNodes(),
        fetchRiskCriteria(),
        fetchAllDeviations(),
        fetchAllCauses(),
        fetchStudyRecommendations(),
        activeNodeId ? fetchScenarios(activeNodeId, true) : Promise.resolve()
      ]);
      setSuggestionSyncTick(t => t + 1);
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <StudyLayout activeTab="pha-worksheets" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="pha-container-flush">
        
        {/* Metadata Header */}
        <div className="pha-metadata-flush">
          <div className="pha-metadata-header">
            <h2>HAZOP WORK SHEET</h2>
            <div className="pha-metadata-header-right">
              <div>DOC NO: <span style={{color: '#004d80', fontWeight: 'bold'}}>HAZOP-{study.projectNumber}</span></div>
              <div>DATE: <span style={{color: '#004d80', fontWeight: 'bold'}}>{currentDate}</span></div>
              <div>REV: <span style={{color: '#004d80', fontWeight: 'bold'}}>0</span></div>
            </div>
          </div>
          
          <div className="pha-metadata-row">
            <div className="pha-metadata-cell" style={{flex: 2}}>
              <span className="pha-metadata-label">SITE / LOCATION</span>
              <span className="pha-metadata-value">{study.facility || study.facilityName || study.siteLocation || 'N/A'}</span>
            </div>
            <div className="pha-metadata-cell">
              <span className="pha-metadata-label">PLANT/UNIT</span>
              <span className="pha-metadata-value">{study.plantUnit || study.plant || 'N/A'}</span>
            </div>
          </div>
          
          <div className="pha-metadata-row">
            <div className="pha-metadata-cell">
              <span className="pha-metadata-label">NODE</span>
              <span className="pha-metadata-value">
                {selectedNode ? `Node ${selectedNode.nodeNumber || (nodes.findIndex(n => String(n._id) === String(selectedNode._id)) + 1)}: ${selectedNode.description}` : 'No node selected'}
              </span>
            </div>
          </div>
          
          <div className="pha-metadata-row pha-metadata-intent-row">
            <div className="pha-metadata-cell" style={{alignItems: 'flex-start', minHeight: '52px'}}>
              <span className="pha-metadata-label" style={{marginTop: '4px'}}>INTENTION</span>
              <div className="pha-metadata-value" style={{whiteSpace: 'pre-wrap', wordBreak: 'break-word', width: '100%'}}>
                {canEdit && selectedNode ? (
                  <AutoResizeTextarea 
                    value={selectedNode.intention || ''}
                    spellCheck={true}
                    dataGramm="false"
                    placeholder="Design Intention..."
                    minHeight={48}
                    onChange={(e) => {
                      const val = e.target.value;
                      const nId = selectedNode._id;
                      setNodes(prev => {
                        const next = prev.map(n => n._id === nId ? { ...n, intention: val } : n);
                        nodesRef.current = next;
                        return next;
                      });
                      markDirty(`node:${nId}`, () => {
                        const latestNode = nodesRef.current.find(n => n._id === nId);
                        const token = localStorage.getItem('token');
                        return fetch(`${API_BASE}/api/nodes/${nId}`, {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                          body: JSON.stringify({ intention: latestNode?.intention ?? val })
                        });
                      });
                    }}
                    onBlur={async (e) => {
                      const val = e.target.value;
                      const nId = selectedNode._id;
                      try {
                        const token = localStorage.getItem('token');
                        await trackSave(trackAutoSave(`node:${nId}`, () =>
                          fetch(`${API_BASE}/api/nodes/${nId}`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                            body: JSON.stringify({ intention: val })
                          })
                        ));
                      } catch (err) {
                        console.error('Failed to update node intention:', err);
                      }
                    }}
                  />
                ) : (
                  <span>{selectedNode ? selectedNode.intention : 'Design Intention...'}</span>
                )}
              </div>
            </div>
          </div>
          
          {selectedNode && selectedNode.equipments && selectedNode.equipments.length > 0 && (
            <div className="pha-metadata-row pha-metadata-equipments">
              <div className="pha-metadata-cell" style={{flex: 1, padding: 0}}>
                <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '12px'}}>
                  <thead>
                    <tr style={{backgroundColor: '#f5f7fa', borderBottom: '1px solid #e0e0e0'}}>
                      <th style={{padding: '5px', textAlign: 'left', borderRight: '1px solid #e0e0e0'}}>TAG NO.</th>
                      <th style={{padding: '5px', textAlign: 'left', borderRight: '1px solid #e0e0e0'}}>EQUIPMENT NAME</th>
                      <th style={{padding: '5px', textAlign: 'left', borderRight: '1px solid #e0e0e0'}}>OPERATION CONDITION</th>
                      <th style={{padding: '5px', textAlign: 'left', borderRight: '1px solid #e0e0e0'}}>CAPACITY</th>
                      <th style={{padding: '5px', textAlign: 'left', borderRight: '1px solid #e0e0e0'}}>MOC</th>
                      <th style={{padding: '5px', textAlign: 'left', borderRight: '1px solid #e0e0e0'}}>DESIGN TEMP</th>
                      <th style={{padding: '5px', textAlign: 'left'}}>DESIGN PRESSURE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedNode.equipments.map((eq, i) => (
                      <tr key={i} style={{borderBottom: '1px solid #e0e0e0'}}>
                        <td style={{padding: '5px', borderRight: '1px solid #e0e0e0'}}>{eq.tagNo}</td>
                        <td style={{padding: '5px', borderRight: '1px solid #e0e0e0'}}>{eq.equipmentName}</td>
                        <td style={{padding: '5px', borderRight: '1px solid #e0e0e0'}}>{eq.operationCondition}</td>
                        <td style={{padding: '5px', borderRight: '1px solid #e0e0e0'}}>{eq.capacity}</td>
                        <td style={{padding: '5px', borderRight: '1px solid #e0e0e0'}}>{eq.moc}</td>
                        <td style={{padding: '5px', borderRight: '1px solid #e0e0e0'}}>{eq.designTemp}</td>
                        <td style={{padding: '5px'}}>{eq.designPressure}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Toolbar */}
        <div className="pha-toolbar-flush">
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
            className="toolbar-btn"
            onClick={handleRefreshWorksheet}
            disabled={isRefreshing}
            title="Refresh worksheet data from server"
          >
            {isRefreshing ? '⏳ Refreshing...' : '🔄 Refresh'}
          </button>
          {canEdit && (
            <button className="toolbar-btn add-btn" onClick={handleQuickAddDeviation} disabled={!selectedNodeId}>
              <span style={{fontSize:'14px'}}>⊕</span> Add Deviation
            </button>
          )}
          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={handleLoad18StandardDeviations} 
              disabled={!selectedNodeId} 
              title="Initialize all 18 standard deviations for the selected node in one click"
              style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
            >
              <span style={{fontSize:'14px'}}>📋</span> 18 Deviations
            </button>
          )}
          
          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={handleDuplicateWorksheet} 
              disabled={!selectedNodeId}
              title="Duplicate current worksheet/node with all scenarios"
              style={{fontSize: '12px', fontWeight: '600'}}
            >
              📋 Duplicate Worksheet
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={() => handleDuplicateRows()} 
              disabled={selectedRowIds.length === 0}
              title="Duplicate selected row(s)"
              style={{fontSize: '12px'}}
            >
              📋 Duplicate Selected {selectedRowIds.length > 0 ? `(${selectedRowIds.length})` : ''}
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={() => {
                const targetSc = scenarios.find(s => s._id === selectedRowIds[0]);
                if (targetSc) handleInsertFullRow(targetSc, 'below');
              }} 
              disabled={selectedRowIds.length !== 1}
              title="Full-Row Insertion: Insert a complete new row (new Deviation & Cause) immediately below the selected row (Alt+I)"
              style={{
                fontSize: '12px', 
                fontWeight: '600', 
                color: selectedRowIds.length === 1 ? '#047857' : 'inherit',
                borderColor: selectedRowIds.length === 1 ? '#10b981' : 'inherit',
                background: selectedRowIds.length === 1 ? '#ecfdf5' : 'inherit'
              }}
            >
              ⊞ Insert Full Row Below
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={() => {
                const targetSc = scenarios.find(s => s._id === selectedRowIds[0]);
                if (targetSc) handleInsertFullRow(targetSc, 'above');
              }} 
              disabled={selectedRowIds.length !== 1}
              title="Full-Row Insertion: Insert a complete new row (new Deviation & Cause) immediately above the selected row"
              style={{
                fontSize: '12px', 
                fontWeight: '600', 
                color: selectedRowIds.length === 1 ? '#047857' : 'inherit',
                borderColor: selectedRowIds.length === 1 ? '#34d399' : 'inherit'
              }}
            >
              ⊞ Insert Full Row Above
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={() => {
                const targetSc = scenarios.find(s => s._id === selectedRowIds[0]);
                if (targetSc) handleInsertRowBelow(targetSc, 'below');
              }} 
              disabled={selectedRowIds.length !== 1}
              title="Insert a sub-row (new consequence/safeguard under the same deviation & cause) below the selected row"
              style={{fontSize: '12px', fontWeight: '600', color: selectedRowIds.length === 1 ? '#1d4ed8' : 'inherit'}}
            >
              ➕ Insert Sub-Row Below
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={handleCopyRows} 
              disabled={selectedRowIds.length === 0}
              title="Copy selected rows to clipboard"
              style={{fontSize: '12px'}}
            >
              📄 Copy {selectedRowIds.length > 0 ? `(${selectedRowIds.length})` : ''}
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={handlePasteRows} 
              disabled={!selectedNodeId}
              title="Paste copied rows from worksheet or Excel (Ctrl+V)"
              style={{
                fontSize: '12px', 
                color: (clipboardScenarios && clipboardScenarios.length > 0) ? '#2563eb' : 'inherit',
                fontWeight: (clipboardScenarios && clipboardScenarios.length > 0) ? '600' : 'normal'
              }}
            >
              📋 Paste {(clipboardScenarios && clipboardScenarios.length > 0) ? `(${clipboardScenarios.length})` : ''}
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={handleDeleteSelected} 
              disabled={selectedRowIds.length === 0}
              style={{ color: selectedRowIds.length > 0 ? '#ef4444' : 'inherit', borderColor: selectedRowIds.length > 0 ? '#ef4444' : 'inherit', fontSize: '12px' }}
            >
              🗑️ Delete Selected ({selectedRowIds.length})
            </button>
          )}

          {canEdit && (
            <button 
              className="toolbar-btn" 
              onClick={handleUndo} 
              disabled={undoStack.length === 0}
              title={undoStack.length > 0 ? `Undo ${undoStack[undoStack.length - 1].description} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
              style={{
                fontSize: '12px',
                fontWeight: undoStack.length > 0 ? '600' : 'normal',
                color: undoStack.length > 0 ? '#2563eb' : '#94a3b8',
                borderColor: undoStack.length > 0 ? '#2563eb' : 'inherit'
              }}
            >
              ↩️ Undo {undoStack.length > 0 ? `(${undoStack.length})` : ''}
            </button>
          )}

          <button 
            className="toolbar-btn" 
            onClick={() => setShowRecentlyDeletedModal(true)} 
            title="View and restore recently deleted items"
            style={{
              fontSize: '12px',
              fontWeight: recentlyDeleted.length > 0 ? '600' : 'normal',
              color: recentlyDeleted.length > 0 ? '#d97706' : 'inherit',
              borderColor: recentlyDeleted.length > 0 ? '#d97706' : 'inherit'
            }}
          >
            🕒 Recently Deleted {recentlyDeleted.length > 0 ? `(${recentlyDeleted.length})` : ''}
          </button>
          
          <button className="toolbar-btn icon-only" onClick={() => window.print()} title="Print">🖨️</button>
          <button 
            className="toolbar-btn" 
            onClick={() => navigateAfterFlushing('bowtie')} 
            title="Open BowTie Analysis for this Study" 
            style={{fontSize: '12px', fontWeight: '700', color: '#db2777', borderColor: '#fbcfe8', background: '#fdf2f8'}}
          >
            🎀 BowTie Analysis
          </button>
          <button className="toolbar-btn" onClick={() => setShowReportSettings(true)} title="Report Settings" style={{fontSize: '12px'}}>⚙️ Report Settings</button>
          <button className="toolbar-btn" onClick={() => setShowImportModal(true)} title="Import Data" style={{fontSize: '12px'}}>📤 Import</button>
          <input id="file-upload-input" type="file" accept=".csv, .xls, .xlsx, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel" style={{display: 'none'}} onChange={handleFileUpload} />
          <button className="toolbar-btn" onClick={() => exportToExcel(false)} title="Export Current Node to Excel with Matrix Colors" style={{fontSize: '12px', fontWeight: '600', color: '#16a34a'}}>📥 Excel (Node)</button>
          <button className="toolbar-btn" onClick={() => exportToExcel(true)} title="Export All Nodes to Excel with Matrix Colors" style={{fontSize: '12px', fontWeight: '600', color: '#15803d'}}>📥 Excel (All)</button>
          <button className="toolbar-btn" onClick={() => exportToCSV(false)} title="Export CSV" style={{fontSize: '12px'}}>📥 CSV</button>
          <button className="toolbar-btn" onClick={() => exportToPDF(false)} title="Export Current Node to PDF" style={{fontSize: '12px', fontWeight: '600', color: '#dc2626'}}>📥 PDF (Node)</button>
          <button className="toolbar-btn" onClick={() => exportToPDF(true)} title="Export All Nodes to PDF" style={{fontSize: '12px', fontWeight: '600', color: '#991b1b'}}>📥 PDF (All)</button>
          <button className="toolbar-btn" onClick={exportRecommendationsOnlyPDFHandler} title="Export Only Recommendations to Formatted PDF" style={{fontSize: '12px', fontWeight: '600', color: '#0f766e'}}>📥 PDF (Reco)</button>
          <button 
            className={`toolbar-btn ${isFocusMode ? 'active' : ''}`} 
            onClick={() => {
              const nextVal = !isFocusMode;
              setIsFocusMode(nextVal);
              localStorage.setItem('pha_focus_mode', String(nextVal));
            }} 
            title={isFocusMode ? "Exit Focus Mode (Esc)" : "Enter Focus Mode (Full Screen Focused View)"} 
            style={{
              fontSize: '12px', 
              fontWeight: 'bold', 
              color: isFocusMode ? '#ef4444' : '#10b981', 
              borderColor: isFocusMode ? '#ef4444' : '#10b981',
              backgroundColor: isFocusMode ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.08)',
              boxShadow: isFocusMode ? '0 0 8px rgba(239, 68, 68, 0.35)' : 'none'
            }}
          >
            {isFocusMode ? '✖ Exit Focus' : '⛶ Focus Mode'}
          </button>

          {!isFocusMode && (
            <button 
              className={`toolbar-btn ${!hideDecomposition ? 'active' : ''}`} 
              onClick={() => {
                const nextVal = !hideDecomposition;
                setHideDecomposition(nextVal);
                localStorage.setItem('pha_hide_decomposition', String(nextVal));
              }} 
              title={hideDecomposition ? "Show Deviation Decomposition columns (Guideword, Parameter, Material, Equipment, Instrument)" : "Hide Deviation Decomposition columns"} 
              style={{
                fontSize: '12px', 
                fontWeight: '600', 
                color: hideDecomposition ? '#64748b' : '#2563eb', 
                borderColor: hideDecomposition ? '#cbd5e1' : '#93c5fd',
                backgroundColor: hideDecomposition ? 'transparent' : 'rgba(37, 99, 235, 0.08)'
              }}
            >
              {hideDecomposition ? '👁️ Show Decomposition' : '🙈 Hide Decomposition'}
            </button>
          )}

          <div style={{display: 'inline-flex', alignItems: 'center', gap: '3px'}}>
            <button 
              type="button"
              className="toolbar-btn" 
              onClick={() => {
                const el = document.querySelector('.pha-table-wrapper-flush');
                if (el) el.scrollBy({ left: -450, behavior: 'smooth' });
              }} 
              title="Scroll columns left" 
              style={{padding: '5px 10px', fontSize: '12px', fontWeight: 'bold'}}
            >
              ◀
            </button>
            <button 
              type="button"
              className="toolbar-btn" 
              onClick={() => {
                const el = document.querySelector('.pha-table-wrapper-flush');
                if (el) el.scrollBy({ left: 450, behavior: 'smooth' });
              }} 
              title="Scroll columns right" 
              style={{padding: '5px 10px', fontSize: '12px', fontWeight: 'bold'}}
            >
              ▶
            </button>
          </div>
          
          <div className="pha-node-selector">
            NODE: 
            <select disabled={!canEdit} value={selectedNodeId} onChange={async (e) => {
              const nextVal = e.target.value;
              if (nextVal === '__ADD_NEW_NODE__') {
                handleQuickAddNode(false);
              } else if (nextVal === '__INSERT_NODE_HERE__') {
                handleQuickAddNode(true);
              } else {
                if (canEdit) {
                  const saveResult = await handleManualSave();
                  if (saveResult && saveResult.ok === false) {
                    const msg = saveResult.error ? `\n\nReason: ${saveResult.error}` : '';
                    const proceed = window.confirm(
                      `⚠️ Some changes in the current node could not be saved.${msg}\n\nClick "OK" to switch nodes anyway (unsaved edits may be lost), or "Cancel" to stay and retry saving.`
                    );
                    if (!proceed) return;
                  }
                }
                setSelectedNodeId(nextVal);
              }
            }}>
              {nodes.length === 0 && <option value="">No nodes</option>}
              {nodes.map((n, i) => (
                <option key={n._id} value={n._id}>Node {n.nodeNumber || (i + 1)}: {n.description}</option>
              ))}
              {canEdit && selectedNodeId && (
                <option value="__INSERT_NODE_HERE__" style={{fontStyle: 'italic', color: '#16a34a'}}>
                  + Insert Node After Node {selectedNode?.nodeNumber || (nodes.findIndex(n => String(n._id) === String(selectedNodeId)) + 1)}...
                </option>
              )}
              {canEdit && (
                <option value="__ADD_NEW_NODE__" style={{fontStyle: 'italic', color: '#2563eb'}}>
                  + Add New Node (at end)...
                </option>
              )}
            </select>
          </div>
          
          <div className="pha-row-count">
            {scenarios.length} rows
          </div>

          {/* Text Size Increase / Decrease Controls */}
          <div className="pha-text-size-controls">
            <span className="text-size-label">Text:</span>
            <button 
              type="button" 
              className="pha-text-size-btn"
              onClick={handleDecreaseFontSize}
              title="Decrease worksheet text size (Alt + Minus)"
              disabled={fontSize <= 10}
            >
              A-
            </button>
            <span 
              className="pha-text-size-indicator"
              onClick={handleResetFontSize}
              title="Click to reset default size (13.5px) [Alt + 0]"
            >
              {fontSize}px
            </span>
            <button 
              type="button" 
              className="pha-text-size-btn"
              onClick={handleIncreaseFontSize}
              title="Increase worksheet text size (Alt + Plus)"
              disabled={fontSize >= 22}
            >
              A+
            </button>
          </div>

          {/* Column Width Reset Control */}
          <div className="pha-text-size-controls" style={{ marginLeft: '4px' }}>
            <button
              type="button"
              className="pha-text-size-btn"
              style={{
                width: 'auto',
                padding: '0 8px',
                fontSize: '11px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
              onClick={handleResetAllColWidths}
              title="Reset all column widths to default (Double-click any column edge to reset individual column)"
            >
              <span style={{ fontSize: '13px' }}>↔</span> Reset Widths
            </button>
          </div>

          <span className="editable-indicator-badge" title="Fields with warm highlighting and borders are directly editable.">
            ✏️ Highlighted fields are editable
          </span>
          
          <div className="pha-shortcuts">
            <span><strong>Enter:</strong> Add row at current column level</span> | 
            <span><strong>Shift+Enter:</strong> Multi-line text</span> | 
            <span>Deviation ➔ Cause ➔ Consequence ➔ Safeguard ➔ Recommendation</span>
          </div>
        </div>

        {/* Data Grid */}
        <div 
          className="pha-table-wrapper-flush"
          style={{
            '--pha-table-font-size': `${fontSize}px`
          }}
        >
          <table ref={tableRef} className="pha-table" style={{ fontSize: `${fontSize}px`, ...tableColStyles }}>
            <thead>
              <tr>
                <th className="th-primary" rowSpan={2} style={{width: '78px', minWidth: '78px', textAlign: 'center'}}>
                  <input disabled={!canEdit}  data-gramm="false" spellcheck="false" 
                    type="checkbox" 
                    checked={scenarios.length > 0 && selectedRowIds.length === scenarios.length}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    style={{ cursor: 'pointer' }}
                  />
                </th>
                <th className="th-primary w-sr" rowSpan={2}>
                  SR.
                  {renderColResizer('sr')}
                </th>
                
                {/* Decomposition of Deviation - Hidden in Focus Mode */}
                {!isDecompositionHidden && <th className="th-primary" colSpan={5} style={{borderBottom: 'none'}}></th>}
                
                <th className="th-primary w-deviation" rowSpan={2}>
                  DEVIATION
                  {renderColResizer('deviation')}
                </th>
                <th className="th-primary w-cause" rowSpan={2}>
                  CAUSE
                  {renderColResizer('cause')}
                </th>
                
                <th className="th-primary" colSpan={2} style={{borderBottom: 'none'}}>CONSEQUENCES</th>
                <th className="th-primary w-cat" rowSpan={2}>
                  CAT
                  {renderColResizer('cat')}
                </th>
                
                <th className="th-primary th-risk-inherent" colSpan={3} style={{borderBottom: 'none'}}>INHERENT RISK</th>
                
                <th className="th-primary w-protection" rowSpan={2}>
                  EXISTING PROTECTION<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(Safeguards / IPLs / Barriers)</span>
                  {renderColResizer('protection')}
                </th>
                {hasAnyBowtie && (
                  <th className="th-primary w-safe-type" rowSpan={2} style={{textAlign: 'center'}} title="Define Safeguard Type for BowTie: P = Preventive, M = Mitigative">
                    TYPE<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(P / M)</span>
                    {renderColResizer('safeType')}
                  </th>
                )}
                
                <th className="th-primary th-risk-mitigated" colSpan={3} style={{borderBottom: 'none'}}>MITIGATED RISK</th>
                
                <th className="th-primary w-additional" rowSpan={2}>
                  RECOMMENDATIONS<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(Additional Protection)</span>
                  {renderColResizer('additional')}
                </th>
                {hasAnyBowtie && (
                  <th className="th-primary w-safe-type" rowSpan={2} style={{textAlign: 'center'}} title="Define Additional Protection Type for BowTie: P = Preventive, M = Mitigative">
                    TYPE<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(P / M)</span>
                    {renderColResizer('safeType')}
                  </th>
                )}
                
                <th className="th-primary th-risk-residual" colSpan={3} style={{borderBottom: 'none'}}>RESIDUAL RISK</th>
                <th className="th-primary w-remarks" rowSpan={2}>
                  REMARKS
                  {renderColResizer('remarks')}
                </th>
                <th className="th-primary w-status" rowSpan={2}>
                  STATUS
                  {renderColResizer('status')}
                </th>
                <th className="th-primary w-lopa" rowSpan={2} style={{textAlign: 'center'}}>
                  LOPA
                  {renderColResizer('lopa')}
                </th>
                <th className="th-primary w-bowtie" rowSpan={2} style={{textAlign: 'center'}}>
                  BOWTIE
                  {renderColResizer('bowtie')}
                </th>
              </tr>
              <tr>
                {/* Sub headers - Hidden in Focus Mode */}
                {!isDecompositionHidden && (
                  <>
                    <th className="th-sub w-guideword">
                      DEVIATION
                      {renderColResizer('guideword')}
                    </th>
                    <th className="th-sub w-parameter">
                      PARAMETER<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(Param)</span>
                      {renderColResizer('parameter')}
                    </th>
                    <th className="th-sub w-material">
                      MATERIAL<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(Material)</span>
                      {renderColResizer('material')}
                    </th>
                    <th className="th-sub w-from">
                      EQUIPMENT<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(Equipment)</span>
                      {renderColResizer('from')}
                    </th>
                    <th className="th-sub w-to">
                      INSTRUMENT<br/><span style={{fontSize:'8px', fontWeight:'normal'}}>(Instrument)</span>
                      {renderColResizer('to')}
                    </th>
                  </>
                )}
                
                <th className="th-sub w-cons-imm">
                  Immediate
                  {renderColResizer('consImm')}
                </th>
                <th className="th-sub w-cons-ult">
                  Ultimate
                  {renderColResizer('consUlt')}
                </th>
                
                <th className="th-sub th-risk-inherent th-sub-risk w-risk-s">
                  S
                  {renderColResizer('riskS')}
                </th>
                <th className="th-sub th-risk-inherent th-sub-risk w-risk-l">
                  L
                  {renderColResizer('riskL')}
                </th>
                <th className="th-sub th-risk-inherent th-sub-risk w-risk-rr">
                  S×L=IR
                  {renderColResizer('riskRR')}
                </th>
                
                <th className="th-sub th-risk-mitigated th-sub-risk w-risk-s">
                  S
                  {renderColResizer('riskS')}
                </th>
                <th className="th-sub th-risk-mitigated th-sub-risk w-risk-l">
                  L
                  {renderColResizer('riskL')}
                </th>
                <th className="th-sub th-risk-mitigated th-sub-risk w-risk-rr">
                  S×L=MR
                  {renderColResizer('riskRR')}
                </th>
                
                <th className="th-sub th-risk-residual th-sub-risk w-risk-s">
                  S
                  {renderColResizer('riskS')}
                </th>
                <th className="th-sub th-risk-residual th-sub-risk w-risk-l">
                  L
                  {renderColResizer('riskL')}
                </th>
                <th className="th-sub th-risk-residual th-sub-risk w-risk-rr">
                  S×L=RR
                  {renderColResizer('riskRR')}
                </th>
              </tr>
            </thead>
            <tbody>
              {!loading && scenarios.length === 0 && (
                <tr>
                  <td colSpan={(isDecompositionHidden ? 21 : 26) + (hasAnyBowtie ? 1 : 0)}>
                    <div className="pha-empty-state">
                      NO SCENARIOS YET — CLICK "+ ADD DEVIATION" TO BEGIN
                      {canEdit && (
                        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '12px' }}>
                          <button className="btn-add-scenario-large" onClick={handleQuickAddDeviation} disabled={!selectedNodeId}>
                            <span style={{fontSize:'16px'}}>⊕</span> ADD DEVIATION / NEW SCENARIO
                          </button>
                          <button 
                            className="btn-add-scenario-large" 
                            onClick={handleLoad18StandardDeviations} 
                            disabled={!selectedNodeId}
                            style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', color: '#fff' }}
                          >
                            <span style={{fontSize:'16px'}}>📋</span> LOAD 18 STANDARD DEVIATIONS FOR THIS NODE
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              
              {!loading && processedScenarios.map((sc, index) => (
                <tr 
                  key={sc._id}
                  id={`scenario-row-${sc._id}`}
                  className={selectedRowIds.includes(sc._id) ? 'selected-row' : ''}
                  onContextMenu={(e) => handleRowContextMenu(e, sc)}
                >
                  <td style={{textAlign: 'center', backgroundColor: 'var(--bg-paper)', verticalAlign: 'middle', padding: '6px 4px'}}>
                    <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px'}}>
                      <input disabled={!canEdit} 
                        type="checkbox" 
                        checked={selectedRowIds.includes(sc._id)}
                        onChange={(e) => handleSelectRow(sc._id, e.target.checked)}
                        style={{ cursor: 'pointer' }}
                        title="Select row"
                      />
                      {canEdit && (
                        <>
                          <button 
                            type="button"
                            className="row-action-btn btn-full-row"
                            onClick={(e) => { e.stopPropagation(); handleInsertFullRow(sc, 'below'); }}
                            title="Full-Row Insertion: Insert a complete new row (new Deviation & Cause) below this row"
                          >
                            ⊞
                          </button>
                          <button 
                            type="button"
                            className="row-action-btn btn-sub-row"
                            onClick={(e) => { e.stopPropagation(); handleInsertRowBelow(sc, 'below'); }}
                            title="Insert Sub-Row: Add row under same deviation & cause below"
                          >
                            +
                          </button>
                          <button 
                            type="button"
                            className="row-action-btn btn-duplicate"
                            onClick={(e) => { e.stopPropagation(); handleDuplicateRows([sc._id], sc._id); }}
                            title="Duplicate this row below"
                          >
                            📋
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  {sc.isNewDev && (
                    <>
                      <td className="w-sr bg-deviation" rowSpan={sc.devSpanCount} style={{textAlign: 'center', fontWeight: 'bold', color: '#1d4ed8'}}>{sc.badgeDev}</td>
                      
                      {!isDecompositionHidden && (
                        <>
                          <td className="w-guideword bg-deviation" rowSpan={sc.devSpanCount}>
                            <EditableSelect disabled={!canEdit}  
                              className="cell-guideword cell-select" 
                              style={{width:'100%', border:'none', background:'transparent', padding:'4px'}}
                              options={uniqueDropdownOptions.guidewords} 
                              value={sc.deviationId?.guidewords} 
                              onChange={(e) => handleDeviationFieldChange(sc.deviationId?._id, 'guidewords', e.target.value)} 
                              onBlur={(e) => handleDeviationFieldBlur(sc.deviationId?._id, 'guidewords', e.target.value)} 
                              placeholder="Guideword"
                            />
                          </td>
                          <td className="w-parameter bg-deviation" rowSpan={sc.devSpanCount}>
                            <EditableSelect disabled={!canEdit}  
                              className="cell-parameter cell-select" 
                              style={{width:'100%', border:'none', background:'transparent', padding:'4px'}}
                              options={uniqueDropdownOptions.parameters} 
                              value={sc.deviationId?.parameter} 
                              onChange={(e) => handleDeviationFieldChange(sc.deviationId?._id, 'parameter', e.target.value)} 
                              onBlur={(e) => handleDeviationFieldBlur(sc.deviationId?._id, 'parameter', e.target.value)} 
                              placeholder="Parameter"
                            />
                          </td>
                          <td className="w-material bg-deviation" rowSpan={sc.devSpanCount}>
                            <EditableSelect disabled={!canEdit}  
                              className="cell-material cell-select" 
                              style={{width:'100%', border:'none', background:'transparent', padding:'4px'}}
                              options={uniqueDropdownOptions.materials} 
                              value={sc.deviationId?.processFlowMaterial} 
                              onChange={(e) => handleDeviationFieldChange(sc.deviationId?._id, 'processFlowMaterial', e.target.value)} 
                              onBlur={(e) => handleDeviationFieldBlur(sc.deviationId?._id, 'processFlowMaterial', e.target.value)} 
                              placeholder="Material"
                            />
                          </td>
                          <td className="w-from bg-deviation" rowSpan={sc.devSpanCount}>
                            <EditableSelect disabled={!canEdit}  
                              className="cell-from cell-select" 
                              style={{width:'100%', border:'none', background:'transparent', padding:'4px'}}
                              options={uniqueDropdownOptions.equipments} 
                              value={sc.deviationId?.locationFrom} 
                              onChange={(e) => handleDeviationFieldChange(sc.deviationId?._id, 'locationFrom', e.target.value)} 
                              onBlur={(e) => handleDeviationFieldBlur(sc.deviationId?._id, 'locationFrom', e.target.value)} 
                              placeholder="From (Eq.)"
                            />
                          </td>
                          <td className="w-to bg-deviation" rowSpan={sc.devSpanCount}>
                            <EditableSelect disabled={!canEdit}  
                              className="cell-to cell-select" 
                              style={{width:'100%', border:'none', background:'transparent', padding:'4px'}}
                              options={uniqueDropdownOptions.instruments} 
                              value={sc.deviationId?.locationTo} 
                              onChange={(e) => handleDeviationFieldChange(sc.deviationId?._id, 'locationTo', e.target.value)} 
                              onBlur={(e) => handleDeviationFieldBlur(sc.deviationId?._id, 'locationTo', e.target.value)} 
                              placeholder="To (Inst.)"
                            />
                          </td>
                        </>
                      )}
                      
                      <td className="w-deviation bg-deviation" rowSpan={sc.devSpanCount}>
                        <AutocompleteTextarea disabled={!canEdit} 
                          value={getCleanDeviationDisplay(sc.deviationId?.deviationAuto)} 
                          onChange={(e) => handleDeviationTextChange(sc.deviationId?._id, e.target.value)}
                          onBlur={(e) => handleDeviationTextBlur(sc.deviationId?._id, e.target.value)}
                          suggestions={deviationSuggestions}
                          dropdownMode={true}
                          placeholder="Select or type deviation..."
                          style={{fontStyle:'italic', display:'inline-block', width:'100%', verticalAlign:'top'}}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.target.blur();
                              handleInsertFullRow(sc, 'below');
                            }
                          }}
                        />
                      </td>
                    </>
                  )}
                  
                  {sc.isNewCause && (
                    <td className="w-cause bg-cause" rowSpan={sc.causeSpanCount}>
                      <span className="badge-cause">{sc.badgeCause}</span>
                      <AutocompleteTextarea disabled={!canEdit} 
                        value={sc.causeId?.description || ''} 
                        onChange={(e) => handleCauseTextChange(sc.causeId?._id, e.target.value)}
                        onBlur={(e) => handleCauseTextBlur(sc.causeId?._id, e.target.value)}
                        suggestions={uniqueSuggestions.causes}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            e.target.blur();
                            handleQuickAddCause(sc.deviationId?._id, sc._id);
                          }
                        }}
                        style={{display:'inline-block', width:'calc(100% - 40px)', verticalAlign:'top'}}
                        placeholder="Description..."
                      />
                    </td>
                  )}
                  
                  {/* Editable Cells */}
                  {sc.isNewCons && (
                    <>
                      <td className="w-cons-imm bg-consequence" rowSpan={sc.consSpanCount}>
                        <span className="badge-cons">{sc.badgeCons}</span>
                        <AutocompleteTextarea disabled={!canEdit} 
                          style={{display:'inline-block', width:'calc(100% - 45px)', verticalAlign:'top'}}
                          value={sc.consequencesImmediate || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'consequencesImmediate', e.target.value)}
                          onBlur={(e) => handleBlur(sc._id, 'consequencesImmediate', e.target.value)}
                          suggestions={uniqueSuggestions.consImm}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.target.blur();
                              handleQuickAddConsequence(sc.deviationId?._id, sc.causeId?._id, sc._id);
                            }
                          }}
                        />
                      </td>
                      <td className="w-cons-ult bg-consequence" rowSpan={sc.consSpanCount}>
                        <AutocompleteTextarea disabled={!canEdit} 
                          value={sc.consequencesUltimate || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'consequencesUltimate', e.target.value)}
                          onBlur={(e) => handleBlur(sc._id, 'consequencesUltimate', e.target.value)}
                          suggestions={uniqueSuggestions.consUlt}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.target.blur();
                              handleQuickAddConsequence(sc.deviationId?._id, sc.causeId?._id, sc._id);
                            }
                          }}
                        />
                      </td>
                      <td className="w-cat bg-consequence" rowSpan={sc.consSpanCount}>
                        <select disabled={!canEdit} className="cell-select" value={sc.consequenceCategory || ''} onChange={(e) => handleSelectChangeAndSave(sc._id, 'consequenceCategory', e.target.value)}>
                          <option value=""></option>
                          {riskCriteria?.consequenceCategories?.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                        </select>
                      </td>
                      
                      <td className="w-risk-s" rowSpan={sc.consSpanCount}>
                        <select disabled={!canEdit} className="risk-level-select" value={sc.inherentRiskS || ''} onChange={(e) => handleSelectChangeAndSave(sc._id, 'inherentRiskS', e.target.value)}>
                          {renderSeverityOptions(sc.inherentRiskS)}
                        </select>
                      </td>
                      <td className="w-risk-l" rowSpan={sc.consSpanCount}>
                        <select disabled={!canEdit} className="risk-level-select" value={sc.inherentRiskL || ''} onChange={(e) => handleSelectChangeAndSave(sc._id, 'inherentRiskL', e.target.value)}>
                          {renderLikelihoodOptions(sc.inherentRiskL)}
                        </select>
                      </td>
                      <td className="w-risk-rr" rowSpan={sc.consSpanCount} style={{backgroundColor: getRiskColor(sc.inherentRiskS, sc.inherentRiskL)}}><input disabled={!canEdit} style={{textAlign:'center', fontWeight:'bold', background:'transparent', border:'none', color: getRiskColor(sc.inherentRiskS, sc.inherentRiskL) !== 'transparent' ? '#000' : 'inherit'}} value={sc.inherentRiskRR || ''} readOnly title="Auto-calculated from matrix"/></td>
                    </>
                  )}
                  
                  {sc.isNewSafe && (
                    <>
                      <td className="w-protection bg-protection" rowSpan={sc.safeSpanCount}>
                        <span className="badge-safe">
                          {sc.badgeSafe}
                          {sc.displaySafeNo && (
                            <span style={{ marginLeft: '4px', fontSize: '10px', color: '#0369a1', background: '#e0f2fe', padding: '1px 4px', borderRadius: '3px' }}>
                              {sc.displaySafeNo}
                            </span>
                          )}
                        </span>
                        <AutocompleteTextarea disabled={!canEdit} 
                          style={{display:'inline-block', width:'calc(100% - 75px)', verticalAlign:'top'}}
                          value={sc.presentProtection || ''} 
                          onChange={(e) => handleCellChange(sc._id, 'presentProtection', e.target.value)}
                          onBlur={(e) => handleBlur(sc._id, 'presentProtection', e.target.value)}
                          suggestions={uniqueSuggestions.prots}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.target.blur();
                              handleQuickAddSafeguard(sc);
                            }
                          }}
                        />
                      </td>
                      {hasAnyBowtie && (
                        <td
                          className="w-safe-type bg-protection"
                          rowSpan={sc.safeSpanCount}
                          style={{
                            textAlign: 'center',
                            verticalAlign: 'middle',
                            padding: '4px',
                            borderLeft: '1px solid var(--border-color, #e2e8f0)',
                            backgroundColor: (sc.isBowtie && (sc.presentProtection || '').trim() && !sc.safeguardType)
                              ? 'rgba(245, 158, 11, 0.12)'
                              : undefined
                          }}
                        >
                          <div
                            style={{
                              display: 'inline-flex',
                              gap: '4px',
                              padding: '2px',
                              borderRadius: '6px',
                              border: (sc.isBowtie && (sc.presentProtection || '').trim() && !sc.safeguardType)
                                ? '1px dashed #d97706'
                                : '1px solid transparent'
                            }}
                            title={
                              sc.isBowtie && (sc.presentProtection || '').trim() && !sc.safeguardType
                                ? 'Select P (Preventive) or M (Mitigative) for BowTie'
                                : 'Safeguard Type: P = Preventive (Left), M = Mitigative (Right)'
                            }
                          >
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleSafeguardTypeChange(sc, 'P')}
                              title="Preventive Safeguard (Cause → Immediate Consequence)"
                              style={{
                                minWidth: '26px',
                                height: '24px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '700',
                                cursor: canEdit ? 'pointer' : 'default',
                                border: sc.safeguardType === 'P' ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                                backgroundColor: sc.safeguardType === 'P' ? '#dbeafe' : '#ffffff',
                                color: sc.safeguardType === 'P' ? '#1d4ed8' : '#64748b',
                                opacity: canEdit ? 1 : 0.75,
                                transition: 'all 0.15s ease'
                              }}
                            >
                              P
                            </button>
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleSafeguardTypeChange(sc, 'M')}
                              title="Mitigative Safeguard (Immediate Consequence → Ultimate Consequence)"
                              style={{
                                minWidth: '26px',
                                height: '24px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '700',
                                cursor: canEdit ? 'pointer' : 'default',
                                border: sc.safeguardType === 'M' ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                backgroundColor: sc.safeguardType === 'M' ? '#ede9fe' : '#ffffff',
                                color: sc.safeguardType === 'M' ? '#6d28d9' : '#64748b',
                                opacity: canEdit ? 1 : 0.75,
                                transition: 'all 0.15s ease'
                              }}
                            >
                              M
                            </button>
                          </div>
                        </td>
                      )}
                    </>
                  )}
                  
                  {sc.isNewCons && (
                    <>
                      <td className="w-risk-s" rowSpan={sc.consSpanCount}>
                        <select disabled={!canEdit} className="risk-level-select" value={sc.mitigatedRiskS || ''} onChange={(e) => handleSelectChangeAndSave(sc._id, 'mitigatedRiskS', e.target.value)}>
                          {renderSeverityOptions(sc.mitigatedRiskS)}
                        </select>
                      </td>
                      <td className="w-risk-l" rowSpan={sc.consSpanCount}>
                        <select disabled={!canEdit} className="risk-level-select" value={sc.mitigatedRiskL || ''} onChange={(e) => handleSelectChangeAndSave(sc._id, 'mitigatedRiskL', e.target.value)}>
                          {renderLikelihoodOptions(sc.mitigatedRiskL)}
                        </select>
                      </td>
                      <td className="w-risk-rr" rowSpan={sc.consSpanCount} style={{backgroundColor: getRiskColor(sc.mitigatedRiskS, sc.mitigatedRiskL)}}><input disabled={!canEdit} style={{textAlign:'center', fontWeight:'bold', background:'transparent', border:'none', color: getRiskColor(sc.mitigatedRiskS, sc.mitigatedRiskL) !== 'transparent' ? '#000' : 'inherit'}} value={sc.mitigatedRiskRR || ''} readOnly title="Auto-calculated from matrix"/></td>
                    </>
                  )}
                  
                  {sc.isNewRec && (
                    <>
                      <td className="w-additional" rowSpan={sc.recSpanCount}>
                        <div style={{display: 'flex', flexDirection: 'column', gap: '4px'}}>
                          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px'}}>
                            <div style={{display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap'}}>
                              {sc.displayRecNo && (
                                <span style={{fontWeight: 'bold', fontSize: '11px', color: '#2563eb'}}>
                                  {sc.displayRecNo}.
                                </span>
                              )}
                            </div>
                            {canEdit && sc.additionalProtection && (
                              <button
                                type="button"
                                onClick={() => handleDeleteRecommendation(sc)}
                                title={`Delete recommendation ${sc.displayRecNo || ''}`}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#ef4444',
                                  cursor: 'pointer',
                                  fontSize: '13px',
                                  padding: '2px 4px',
                                  lineHeight: 1
                                }}
                              >
                                ✕
                              </button>
                            )}
                          </div>
                          <AutocompleteTextarea disabled={!canEdit} 
                            style={{flex: 1}}
                            value={sc.additionalProtection || ''} 
                            onChange={(e) => handleCellChange(sc._id, 'additionalProtection', e.target.value)}
                            onBlur={(e) => handleBlur(sc._id, 'additionalProtection', e.target.value)}
                            suggestions={uniqueSuggestions.recs}
                            placeholder="Enter recommendation (Press Enter to add row, Shift+Enter for new line)"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                e.target.blur();
                                handleQuickAddRecommendation(sc);
                              }
                            }}
                          />
                        </div>
                      </td>
                      {hasAnyBowtie && (
                        <td
                          className="w-safe-type"
                          rowSpan={sc.recSpanCount}
                          style={{
                            textAlign: 'center',
                            verticalAlign: 'middle',
                            padding: '4px',
                            borderLeft: '1px solid var(--border-color, #e2e8f0)',
                            backgroundColor: (sc.isBowtie && (sc.additionalProtection || '').trim() && !sc.additionalProtectionType)
                              ? 'rgba(245, 158, 11, 0.12)'
                              : undefined
                          }}
                        >
                          <div
                            style={{
                              display: 'inline-flex',
                              gap: '4px',
                              padding: '2px',
                              borderRadius: '6px',
                              border: (sc.isBowtie && (sc.additionalProtection || '').trim() && !sc.additionalProtectionType)
                                ? '1px dashed #d97706'
                                : '1px solid transparent'
                            }}
                            title={
                              sc.isBowtie && (sc.additionalProtection || '').trim() && !sc.additionalProtectionType
                                ? 'Select P (Preventive) or M (Mitigative) for BowTie'
                                : 'Additional Protection Type: P = Preventive (Left), M = Mitigative (Right)'
                            }
                          >
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleAdditionalProtectionTypeChange(sc, 'P')}
                              title="Preventive Safeguard (Cause → Immediate Consequence)"
                              style={{
                                minWidth: '26px',
                                height: '24px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '700',
                                cursor: canEdit ? 'pointer' : 'default',
                                border: sc.additionalProtectionType === 'P' ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                                backgroundColor: sc.additionalProtectionType === 'P' ? '#dbeafe' : '#ffffff',
                                color: sc.additionalProtectionType === 'P' ? '#1d4ed8' : '#64748b',
                                opacity: canEdit ? 1 : 0.75,
                                transition: 'all 0.15s ease'
                              }}
                            >
                              P
                            </button>
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleAdditionalProtectionTypeChange(sc, 'M')}
                              title="Mitigative Safeguard (Immediate Consequence → Ultimate Consequence)"
                              style={{
                                minWidth: '26px',
                                height: '24px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '700',
                                cursor: canEdit ? 'pointer' : 'default',
                                border: sc.additionalProtectionType === 'M' ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                backgroundColor: sc.additionalProtectionType === 'M' ? '#ede9fe' : '#ffffff',
                                color: sc.additionalProtectionType === 'M' ? '#6d28d9' : '#64748b',
                                opacity: canEdit ? 1 : 0.75,
                                transition: 'all 0.15s ease'
                              }}
                            >
                              M
                            </button>
                          </div>
                        </td>
                      )}
                    </>
                  )}

                  {sc.isNewCons && (
                    <>
                      <td className="w-risk-s" rowSpan={sc.consSpanCount}>
                        <select disabled={!canEdit} className="risk-level-select" value={sc.residualRiskS || ''} onChange={(e) => handleSelectChangeAndSave(sc._id, 'residualRiskS', e.target.value)}>
                          {renderSeverityOptions(sc.residualRiskS || '')}
                        </select>
                      </td>
                      <td className="w-risk-l" rowSpan={sc.consSpanCount}>
                        <select disabled={!canEdit} className="risk-level-select" value={sc.residualRiskL || ''} onChange={(e) => handleSelectChangeAndSave(sc._id, 'residualRiskL', e.target.value)}>
                          {renderLikelihoodOptions(sc.residualRiskL || '')}
                        </select>
                      </td>
                      <td className="w-risk-rr" rowSpan={sc.consSpanCount} style={{backgroundColor: getRiskColor(sc.residualRiskS, sc.residualRiskL)}}>
                        <input disabled={!canEdit} style={{textAlign:'center', fontWeight:'bold', background:'transparent', border:'none', color: getRiskColor(sc.residualRiskS, sc.residualRiskL) !== 'transparent' ? '#000' : 'inherit'}} value={sc.residualRiskRR || calculateRiskScore(sc.residualRiskS, sc.residualRiskL)} readOnly title="Auto-calculated from matrix"/>
                      </td>
                    </>
                  )}
                  <td className="w-remarks" style={{ position: 'relative' }}>
                    <div className="remarks-container" style={{ position: 'relative', width: '100%', height: '100%' }}>
                      <AutoResizeTextarea 
                        spellCheck={true} 
                        value={sc.remarks || ''} 
                        onChange={(e) => handleCellChange(sc._id, 'remarks', e.target.value)}
                        onBlur={(e) => handleBlur(sc._id, 'remarks', e.target.value)}
                        placeholder="Add comment..."
                        minHeight={36}
                        style={{
                          backgroundColor: sc.remarksColor || sc.riskData?.remarksColor || 'transparent',
                          borderLeft: (sc.remarksColor || sc.riskData?.remarksColor) ? `4px solid #f59e0b` : 'none',
                          paddingLeft: (sc.remarksColor || sc.riskData?.remarksColor) ? '8px' : '4px',
                          transition: 'background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease'
                        }}
                      />
                      {canEdit && (
                        <div className="remarks-highlight-bar" style={{
                          display: 'flex', alignItems: 'center', gap: '3px', marginTop: '2px', padding: '2px 4px',
                          background: 'rgba(241, 245, 249, 0.9)', borderRadius: '4px', width: 'fit-content'
                        }}>
                          <span style={{ fontSize: '9px', color: '#64748b', fontWeight: 'bold', marginRight: '2px' }}>Highlight:</span>
                          {[
                            { color: '#fef08a', label: 'Yellow' },
                            { color: '#bbf7d0', label: 'Green' },
                            { color: '#bfdbfe', label: 'Blue' },
                            { color: '#fed7aa', label: 'Orange' },
                            { color: '#fecdd3', label: 'Pink' }
                          ].map(c => (
                            <button
                              key={c.color}
                              type="button"
                              title={`Highlight ${c.label}`}
                              onClick={() => {
                                handleCellChange(sc._id, 'remarksColor', c.color);
                                handleBlur(sc._id, 'remarksColor', c.color);
                              }}
                              style={{
                                width: '13px',
                                height: '13px',
                                borderRadius: '50%',
                                backgroundColor: c.color,
                                border: (sc.remarksColor || sc.riskData?.remarksColor) === c.color ? '2px solid #0f172a' : '1px solid #cbd5e1',
                                cursor: 'pointer',
                                padding: 0
                              }}
                            />
                          ))}
                          {(sc.remarksColor || sc.riskData?.remarksColor) && (
                            <button
                              type="button"
                              title="Clear Highlight"
                              onClick={() => {
                                handleCellChange(sc._id, 'remarksColor', '');
                                handleBlur(sc._id, 'remarksColor', '');
                              }}
                              style={{
                                width: '13px',
                                height: '13px',
                                borderRadius: '50%',
                                backgroundColor: '#ffffff',
                                border: '1px solid #cbd5e1',
                                cursor: 'pointer',
                                padding: 0,
                                fontSize: '8px',
                                lineHeight: '11px',
                                textAlign: 'center',
                                color: '#ef4444'
                              }}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="w-status">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <select disabled={!canEdit}  
                        className="cell-select"
                        value={sc.status || ''} 
                        onChange={(e) => handleSelectChangeAndSave(sc._id, 'status', e.target.value)}
                      >
                        <option value=""></option>
                        <option value="Proposed">Proposed</option>
                        <option value="Pending">Pending</option>
                        <option value="Implemented">Implemented</option>
                        <option value="Closed">Closed</option>
                        <option value="N/A">N/A</option>
                      </select>
                      <button 
                        onClick={() => {
                          if(window.confirm('Are you sure you want to delete this scenario row?')) {
                            handleDelete(sc._id);
                          }
                        }}
                        style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '0 8px', fontSize: '14px' }}
                        title="Delete Scenario"
                      >
                        🗑️
                      </button>
                    </div>
                  </td>
                  {sc.isNewCons && (
                    <td 
                      className="w-lopa" 
                      rowSpan={sc.consSpanCount}
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        backgroundColor: sc.isLopa ? 'rgba(34, 197, 94, 0.08)' : 'inherit',
                        borderLeft: '1px solid var(--border-color, #e2e8f0)'
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', padding: '4px' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: canEdit ? 'pointer' : 'default', margin: 0 }}>
                          <input 
                            disabled={!canEdit}
                            type="checkbox"
                            checked={!!sc.isLopa}
                            onChange={(e) => handleToggleLopa(sc, e.target.checked)}
                            style={{ width: '18px', height: '18px', cursor: canEdit ? 'pointer' : 'default', accentColor: '#16a34a' }}
                            title={sc.isLopa ? "Included in LOPA Worksheet (Click to uncheck)" : "Tick to send this Consequence, Cause & Safeguards to LOPA Worksheet"}
                          />
                        </label>
                        {sc.isLopa && (
                          <button
                            type="button"
                            onClick={() => navigateAfterFlushing('lopa')}
                            title="Open in LOPA Worksheet"
                            style={{
                              fontSize: '9.5px',
                              fontWeight: '700',
                              color: '#15803d',
                              backgroundColor: '#dcfce7',
                              border: '1px solid #86efac',
                              borderRadius: '4px',
                              padding: '2px 5px',
                              cursor: 'pointer',
                              lineHeight: 1.2
                            }}
                          >
                            LOPA ↗
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                  {sc.isNewCons && (
                    <td
                      className="w-bowtie"
                      rowSpan={sc.consSpanCount}
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        backgroundColor: sc.isBowtie ? 'rgba(219, 39, 119, 0.08)' : 'inherit',
                        borderLeft: '1px solid var(--border-color, #e2e8f0)'
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', padding: '4px' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: canEdit ? 'pointer' : 'default', margin: 0 }}>
                          <input
                            disabled={!canEdit}
                            type="checkbox"
                            checked={!!sc.isBowtie}
                            onChange={(e) => handleToggleBowtie(sc, e.target.checked)}
                            style={{ width: '18px', height: '18px', cursor: canEdit ? 'pointer' : 'default', accentColor: '#db2777' }}
                            title={sc.isBowtie ? "Included in BowTie Analysis (Click to uncheck)" : "Tick to send Immediate Consequence (Center), Ultimate Consequence (Right), Cause (Left) & Safeguards (P/M) to BowTie"}
                          />
                        </label>
                        {sc.isBowtie && (
                          <button
                            type="button"
                            onClick={() => {
                              localStorage.setItem('bowtie_focus_consequence_group', sc.consequenceGroupId || sc._id);
                              navigateAfterFlushing('bowtie');
                            }}
                            title="Open in BowTie Analysis"
                            style={{
                              fontSize: '9.5px',
                              fontWeight: '700',
                              color: '#be185d',
                              backgroundColor: '#fce7f3',
                              border: '1px solid #f9a8d4',
                              borderRadius: '4px',
                              padding: '2px 5px',
                              cursor: 'pointer',
                              lineHeight: 1.2
                            }}
                          >
                            BOWTIE ↗
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      
      {isModalOpen && selectedNodeId && (
        <AddScenarioModal 
          studyId={study._id} 
          nodeId={selectedNodeId}
          initialDeviationId={modalInitialData.deviationId}
          initialCauseId={modalInitialData.causeId}
          onClose={() => setIsModalOpen(false)} 
          onSuccess={handleAddScenarioSuccess} 
        />
      )}
        
      {/* Datalists for dropdown autocompletes */}
      <datalist id="list-guidewords">
        {uniqueDropdownOptions.guidewords.map(g => <option key={g} value={g} />)}
      </datalist>
      <datalist id="list-parameters">
        {uniqueDropdownOptions.parameters.map(p => <option key={p} value={p} />)}
      </datalist>
      <datalist id="list-materials">
        {uniqueDropdownOptions.materials.map(m => <option key={m} value={m} />)}
      </datalist>
      <datalist id="list-equipments">
        {uniqueDropdownOptions.equipments.map(e => <option key={e} value={e} />)}
      </datalist>
      <datalist id="list-instruments">
        {uniqueDropdownOptions.instruments.map(i => <option key={i} value={i} />)}
      </datalist>

      {showReportSettings && (
        <ReportSettingsModal
          study={study}
          onClose={() => setShowReportSettings(false)}
          onSave={() => {
            // Re-fetch or rely on next PDF export picking up changes
          }}
        />
      )}

      {showImportModal && (
        <div className="modal-overlay" style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 100000,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{
            background: 'var(--bg-paper, #fff)', padding: '24px', borderRadius: '8px', 
            width: '450px', boxShadow: '0 10px 15px rgba(0,0,0,0.1)'
          }}>
            <h3 style={{marginTop: 0, color: 'var(--primary-main, #3b82f6)'}}>Import Options</h3>
            <p style={{fontSize: '13px', color: 'var(--text-secondary, #6b7280)', marginBottom: '16px'}}>
              How would you like to import the file data?
            </p>
            
            <div style={{marginBottom: '20px', display: 'flex', flexDirection: 'column', gap: '12px'}}>
              <label style={{display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '14px'}}>
                <input type="radio" name="importMode" checked={importMode === 'append'} onChange={() => setImportMode('append')} /> 
                Append to Existing (Add to current Node)
              </label>
              <label style={{display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '14px'}}>
                <input type="radio" name="importMode" checked={importMode === 'overwrite'} onChange={() => setImportMode('overwrite')} /> 
                Overwrite Existing (Replace current Node's scenarios)
              </label>
              <label style={{display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '14px'}}>
                <input type="radio" name="importMode" checked={importMode === 'new'} onChange={() => setImportMode('new')} /> 
                Add New (Create a new Node)
              </label>
            </div>
            
            {importMode === 'new' && (
              <div style={{marginBottom: '20px'}}>
                <label style={{display: 'block', fontSize: '12px', marginBottom: '6px', fontWeight: 'bold'}}>New Node Name/Description (Optional if file has Node banners)</label>
                <input 
                  type="text" 
                  value={newNodeName} 
                  onChange={e => setNewNodeName(e.target.value)} 
                  style={{width: '95%', padding: '10px', borderRadius: '4px', border: '1px solid #d1d5db'}} 
                  placeholder="Leave blank to use Node name(s) from file..." 
                />
              </div>
            )}

            <div style={{display: 'flex', justifyContent: 'flex-end', gap: '12px'}}>
              <button 
                onClick={() => setShowImportModal(false)} 
                style={{padding: '8px 16px', background: 'transparent', border: '1px solid #d1d5db', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'}}
              >
                Cancel
              </button>
              <button 
                onClick={() => document.getElementById('file-upload-input').click()} 
                style={{padding: '8px 16px', background: 'var(--primary-main, #3b82f6)', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'}}
              >
                Select File & Import
              </button>
            </div>
          </div>
        </div>
      )}

      <AddRecommendationModal 
        isOpen={recModalConfig.isOpen}
        onClose={() => setRecModalConfig({ isOpen: false, targetScenario: null })}
        onConfirm={handleConfirmAddRec}
        existingRecommendations={allStudyRecommendations}
        nextRecNo={nextRecNo}
      />


      {/* Floating Exit Focus Mode Button */}
      {isFocusMode && (
        <button
          type="button"
          onClick={() => setIsFocusMode(false)}
          title="Exit Focus Mode (Esc)"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 99999,
            padding: '10px 18px',
            backgroundColor: '#ef4444',
            color: '#ffffff',
            border: 'none',
            borderRadius: '24px',
            fontWeight: '700',
            fontSize: '13px',
            cursor: 'pointer',
            boxShadow: '0 4px 16px rgba(239, 68, 68, 0.45)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'transform 0.2s ease, box-shadow 0.2s ease'
          }}
          onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
          onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
        >
          <span>✖</span>
          <span>Exit Focus Mode</span>
          <kbd style={{
            background: 'rgba(255,255,255,0.25)',
            padding: '1px 6px',
            borderRadius: '4px',
            fontSize: '11px',
            fontWeight: 'normal'
          }}>Esc</kbd>
        </button>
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

      {/* Recently Deleted Modal / Trash Bin */}
      {showRecentlyDeletedModal && (
        <div className="modal-overlay" style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 100000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: 'var(--bg-paper, #ffffff)',
            borderRadius: '12px',
            width: '100%',
            maxWidth: '850px',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35)',
            overflow: 'hidden',
            border: '1px solid var(--divider, #cbd5e1)'
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '16px 24px',
              borderBottom: '1px solid var(--divider, #e2e8f0)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '22px' }}>🕒</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a', fontWeight: 'bold' }}>
                    Recently Deleted Items
                  </h3>
                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                    Restore any deleted scenario row or recommendation
                  </span>
                </div>
              </div>
              <button 
                onClick={() => setShowRecentlyDeletedModal(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '22px', cursor: 'pointer', color: '#64748b' }}
              >
                &times;
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '20px', overflowY: 'auto', flex: 1 }}>
              {recentlyDeleted.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '50px 20px', color: '#94a3b8' }}>
                  <div style={{ fontSize: '44px', marginBottom: '12px' }}>🗑️</div>
                  <p style={{ margin: 0, fontSize: '16px', fontWeight: '600', color: '#475569' }}>No recently deleted items</p>
                  <p style={{ margin: '6px 0 0 0', fontSize: '13px' }}>Deleted scenario rows and recommendations will appear here for easy 1-click restoration.</p>
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#64748b' }}>
                      <th style={{ padding: '8px 12px' }}>TYPE</th>
                      <th style={{ padding: '8px 12px' }}>DETAILS</th>
                      <th style={{ padding: '8px 12px' }}>NODE</th>
                      <th style={{ padding: '8px 12px' }}>DELETED</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right' }}>ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentlyDeleted.map(item => (
                      <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            textTransform: 'uppercase',
                            backgroundColor: item.type === 'recommendation' ? '#fef3c7' : '#dbeafe',
                            color: item.type === 'recommendation' ? '#b45309' : '#1d4ed8'
                          }}>
                            {item.type}
                          </span>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ fontWeight: '600', color: '#0f172a' }}>{item.title}</div>
                          {item.details && <div style={{ fontSize: '12px', color: '#64748b', marginTop: '3px' }}>{item.details}</div>}
                        </td>
                        <td style={{ padding: '12px', color: '#475569', fontSize: '12px', whiteSpace: 'nowrap' }}>
                          {item.nodeName}
                        </td>
                        <td style={{ padding: '12px', color: '#64748b', fontSize: '12px', whiteSpace: 'nowrap' }}>
                          {new Date(item.deletedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button 
                            onClick={() => handleRestoreItem(item)}
                            style={{
                              backgroundColor: '#10b981',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '4px',
                              padding: '6px 14px',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer'
                            }}
                          >
                            ↩️ Restore
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Modal Footer */}
            {recentlyDeleted.length > 0 && (
              <div style={{
                padding: '14px 24px',
                borderTop: '1px solid var(--divider, #e2e8f0)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#f8fafc'
              }}>
                <button 
                  onClick={handleClearRecentlyDeleted}
                  style={{
                    background: 'transparent',
                    border: '1px solid #ef4444',
                    color: '#ef4444',
                    borderRadius: '4px',
                    padding: '6px 14px',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: '600'
                  }}
                >
                  Clear Trash
                </button>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button 
                    onClick={handleRestoreAllRecentlyDeleted}
                    style={{
                      backgroundColor: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '4px',
                      padding: '7px 18px',
                      cursor: 'pointer',
                      fontSize: '12px',
                      fontWeight: '600'
                    }}
                  >
                    ↩️ Restore All ({recentlyDeleted.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {contextMenu.visible && contextMenu.scenario && (
        <div 
          className="pha-context-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ padding: '4px 14px 6px', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', borderBottom: '1px solid var(--divider)', marginBottom: '4px' }}>
            ROW ACTIONS {contextMenu.scenario.badgeDev ? `(ROW ${contextMenu.scenario.badgeDev}${contextMenu.scenario.badgeCause ? '.' + contextMenu.scenario.badgeCause.split('.')[1] : ''})` : ''}
          </div>
          {canEdit && (
            <>
              <button 
                type="button"
                className="pha-context-menu-item"
                onClick={() => {
                  const sc = contextMenu.scenario;
                  setContextMenu({ visible: false, x: 0, y: 0, scenario: null });
                  handleInsertFullRow(sc, 'below');
                }}
              >
                <span style={{ color: '#059669', fontWeight: 'bold' }}>⊞</span> Insert Full Row Below
              </button>
              <button 
                type="button"
                className="pha-context-menu-item"
                onClick={() => {
                  const sc = contextMenu.scenario;
                  setContextMenu({ visible: false, x: 0, y: 0, scenario: null });
                  handleInsertFullRow(sc, 'above');
                }}
              >
                <span style={{ color: '#059669', fontWeight: 'bold' }}>⊞</span> Insert Full Row Above
              </button>
              <button 
                type="button"
                className="pha-context-menu-item"
                onClick={() => {
                  const sc = contextMenu.scenario;
                  setContextMenu({ visible: false, x: 0, y: 0, scenario: null });
                  handleInsertRowBelow(sc, 'below');
                }}
              >
                <span style={{ color: '#2563eb', fontWeight: 'bold' }}>➕</span> Insert Sub-Row Below
              </button>
              <div className="pha-context-menu-divider" />
              <button 
                type="button"
                className="pha-context-menu-item"
                onClick={() => {
                  const sc = contextMenu.scenario;
                  setContextMenu({ visible: false, x: 0, y: 0, scenario: null });
                  handleDuplicateRows([sc._id], sc._id);
                }}
              >
                <span>📋</span> Duplicate Row Below
              </button>
              <button 
                type="button"
                className="pha-context-menu-item"
                onClick={() => {
                  const sc = contextMenu.scenario;
                  setContextMenu({ visible: false, x: 0, y: 0, scenario: null });
                  setSelectedRowIds([sc._id]);
                  handleDuplicateRows([sc._id], sc._id);
                }}
              >
                <span>📄</span> Copy Row
              </button>
              <button 
                type="button"
                className="pha-context-menu-item"
                onClick={() => {
                  const sc = contextMenu.scenario;
                  setContextMenu({ visible: false, x: 0, y: 0, scenario: null });
                  openAddRecModal(sc);
                }}
              >
                <span>💡</span> Pick Recommendation (from library)
              </button>
              <div className="pha-context-menu-divider" />
              <button 
                type="button"
                className="pha-context-menu-item danger"
                onClick={() => {
                  const sc = contextMenu.scenario;
                  setContextMenu({ visible: false, x: 0, y: 0, scenario: null });
                  if (window.confirm('Are you sure you want to delete this scenario row?')) {
                    handleDelete(sc._id);
                  }
                }}
              >
                <span>🗑️</span> Delete Row
              </button>
            </>
          )}
        </div>
      )}
    </StudyLayout>
  );
};

export default PHAWorksheet;
