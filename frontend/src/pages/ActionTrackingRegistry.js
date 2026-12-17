import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import StudyLayout from '../components/StudyLayout';
import ManageColumnsModal from '../components/ManageColumnsModal';
import AutoResizeTextarea from '../components/AutoResizeTextarea';
import { useManualSave } from '../utils/useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';
import { getApiUrl } from '../utils/apiConfig';
import { sortStudyScenarios, buildStudyRecommendationRegistry } from '../utils/recommendationUtils';
import './DynamicRegistry.css';

const API_BASE = getApiUrl();

const ActionTrackingRegistry = ({
  study,
  onBack,
  onNavigate,
  theme,
  toggleTheme,
  canEdit,
  canUpdateActionStatus,
  isActionOwner,
  isManager,
  currentUser
}) => {
  const canEditFull = Boolean(canEdit);
  const canUpdateStatus = canUpdateActionStatus !== undefined ? Boolean(canUpdateActionStatus) : canEditFull;
  const isManagerUser = Boolean(isManager);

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
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [ownerFilter, setOwnerFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [historyModalScenarioId, setHistoryModalScenarioId] = useState(null);
  const [isSummaryModalOpen, setIsSummaryModalOpen] = useState(false);
  const [updateModalState, setUpdateModalState] = useState(null); // { scenario, status, remarks, comment, saving }
  const [sortConfig, setSortConfig] = useState({ key: 'default', direction: 'asc' });
  const [extensionModalState, setExtensionModalState] = useState(null); // { scenario, requestedDueDate, reason, saving }
  const [reviewModalState, setReviewModalState] = useState(null); // { scenario, decision, reviewComment, saving }
  const [sendingReminderId, setSendingReminderId] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [emailNotice, setEmailNotice] = useState(null);
  const emailNoticeTimerRef = useRef(null);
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
  } = useManualSave({ enabled: canUpdateStatus });

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study._id]);

  const sortedScenarios = useMemo(() => {
    return sortStudyScenarios(scenarios, nodes);
  }, [scenarios, nodes]);

  const { recNumberMap } = useMemo(() => {
    return buildStudyRecommendationRegistry(sortedScenarios);
  }, [sortedScenarios]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      
      // Fetch Custom Columns
      const colRes = await fetch(`${API_BASE}/api/columns/${study._id}/actions`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (colRes.ok) {
        const colData = await colRes.json();
        setColumns(colData.columns || []);
      }

      // Fetch Scenarios (filtered for recommendations)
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

    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const showEmailNotice = (emailNotification, mode = 'assigned') => {
    if (!emailNotification) return;
    if (emailNoticeTimerRef.current) clearTimeout(emailNoticeTimerRef.current);

    if (emailNotification.sent) {
      const target = emailNotification.recipientEmail
        ? `${emailNotification.recipientName} (${emailNotification.recipientEmail})`
        : (emailNotification.recipientName || 'Responsible Person');
      setEmailNotice({
        type: 'success',
        text: mode === 'reminder'
          ? `📧 Reminder email sent to ${target} with action details.`
          : `📧 Action details sent via email to ${target}.`
      });
    } else if (!emailNotification.skipped) {
      setEmailNotice({
        type: 'warning',
        text: `⚠️ Assigned to ${emailNotification.recipientName || 'Responsible Person'}, but email was not sent: ${emailNotification.reason || 'Unknown error'}`
      });
    }

    emailNoticeTimerRef.current = setTimeout(() => {
      setEmailNotice(null);
    }, 7000);
  };

  useEffect(() => {
    return () => {
      if (emailNoticeTimerRef.current) clearTimeout(emailNoticeTimerRef.current);
    };
  }, []);

  const mergeUpdatedScenario = (updated) => {
    if (!updated || !updated._id) return;
    const { emailNotification, ...cleanUpdated } = updated;
    if (emailNotification) {
      showEmailNotice(emailNotification, 'assigned');
    }
    setScenarios(prev => {
      const next = prev.map(sc => (sc._id === cleanUpdated._id ? cleanUpdated : sc));
      scenariosRef.current = next;
      return next;
    });
  };

  const saveActionScenarioById = async (scId) => {
    const latest = scenariosRef.current.find(s => s._id === scId);
    if (!latest) return;
    const token = localStorage.getItem('token');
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

    const bodyPayload = canEditFull
      ? {
          additionalProtection: latest.additionalProtection || '',
          status: latest.status || '',
          remarks: latest.remarks || '',
          actionTrackingData: sanitizeStringMap(latest.actionTrackingData)
        }
      : {
          status: latest.status || '',
          remarks: latest.remarks || ''
        };

    const res = await fetch(`${API_BASE}/api/scenarios/${scId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(bodyPayload)
    });
    if (res.ok) {
      const updated = await res.json();
      mergeUpdatedScenario(updated);
    }
    return res;
  };

  const handleCellChange = (id, field, value, isCustom = false) => {
    const applyUpdate = (prev) => prev.map(sc => {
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
    scenariosRef.current = applyUpdate(scenariosRef.current || []);
    setScenarios(applyUpdate);
    markDirty(`action:${id}`, () => saveActionScenarioById(id));
  };

  const handleBlur = async (id, field, value, isCustom = false) => {
    if (!canUpdateStatus) return;
    if (!canEditFull && (isCustom || (field !== 'status' && field !== 'remarks'))) return;

    try {
      const token = localStorage.getItem('token');
      const sc = scenariosRef.current.find(s => s._id === id);
      if (!sc) return;

      let payload = {};
      if (isCustom) {
        payload.actionTrackingData = { ...(sc.actionTrackingData || {}) };
        payload.actionTrackingData[field] = value;
      } else {
        payload[field] = value;
      }

      const res = await trackAutoSave(`action:${id}`, () =>
        fetch(`${API_BASE}/api/scenarios/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        })
      );
      if (res && res.ok) {
        const updated = await res.json();
        mergeUpdatedScenario(updated);
      }
    } catch (error) {
      console.error('Failed to save scenario:', error);
    }
  };

  const handleOpenUpdateModal = (sc) => {
    setUpdateModalState({
      scenario: sc,
      status: sc.status || '',
      remarks: sc.remarks || '',
      comment: '',
      saving: false
    });
  };

  const handleSubmitStatusUpdate = async (e) => {
    e.preventDefault();
    if (!updateModalState || !updateModalState.scenario) return;

    setUpdateModalState(prev => ({ ...prev, saving: true }));
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/scenarios/${updateModalState.scenario._id}/action-update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          status: updateModalState.status,
          remarks: updateModalState.remarks,
          comment: updateModalState.comment
        })
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.message || 'Failed to update action status');
        setUpdateModalState(prev => ({ ...prev, saving: false }));
        return;
      }
      mergeUpdatedScenario(data);
      setUpdateModalState(null);
    } catch (error) {
      console.error('Action status update failed:', error);
      alert('Failed to update action status.');
      setUpdateModalState(prev => ({ ...prev, saving: false }));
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
            disabled={!canEditFull}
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
          disabled={!canEditFull}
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
          disabled={!canEditFull}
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
        disabled={!canEditFull}
        onChange={(e) => handleCellChange(sc._id, col.id, e.target.value, true)}
        onBlur={(e) => handleBlur(sc._id, col.id, e.target.value, true)}
        minHeight={36}
      />
    );
  };

  const todayIso = new Date().toISOString().split('T')[0];

  const isScenarioOverdue = (sc) => {
    const due = sc.actionTrackingData?.dueDate;
    if (!due) return false;
    const st = String(sc.status || '').trim().toLowerCase();
    if (st === 'completed' || st === 'closed') return false;
    return due < todayIso;
  };

  const actionSummary = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let completed = 0;
    let closed = 0;
    let overdue = 0;
    const ownerMap = new Map();
    const allUpdates = [];

    scenarios.forEach((sc, idx) => {
      const st = String(sc.status || '').trim().toLowerCase();
      if (st === 'in progress') inProgress++;
      else if (st === 'completed') completed++;
      else if (st === 'closed') closed++;
      else open++; // Blank or Open

      const overdueFlag = isScenarioOverdue(sc);
      if (overdueFlag) overdue++;

      const ownerName = (sc.actionTrackingData && sc.actionTrackingData.assignAction) || 'Unassigned';
      if (!ownerMap.has(ownerName)) {
        ownerMap.set(ownerName, { owner: ownerName, total: 0, open: 0, inProgress: 0, done: 0, overdue: 0 });
      }
      const oStats = ownerMap.get(ownerName);
      oStats.total++;
      if (st === 'in progress') oStats.inProgress++;
      else if (st === 'completed' || st === 'closed') oStats.done++;
      else oStats.open++;
      if (overdueFlag) oStats.overdue++;

      (sc.actionHistory || []).forEach(entry => {
        allUpdates.push({
          ...entry,
          scenarioId: sc._id,
          rowLabel: recNumberMap[sc._id] || `R${idx + 1}`,
          recommendation: sc.additionalProtection || '',
          nodeName: sc.nodeId?.description || ''
        });
      });
    });

    allUpdates.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));

    const total = scenarios.length;
    const doneCount = completed + closed;
    const completionPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

    return {
      total,
      open,
      inProgress,
      completed,
      closed,
      doneCount,
      overdue,
      completionPct,
      ownerBreakdown: Array.from(ownerMap.values()).sort((a, b) => b.total - a.total),
      recentUpdates: allUpdates
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenarios, todayIso]);

  const uniqueOwners = useMemo(() => {
    const names = new Set();
    teamMembers.forEach(m => m.fullName && names.add(m.fullName));
    scenarios.forEach(sc => {
      const assigned = sc.actionTrackingData?.assignAction;
      if (assigned) names.add(assigned);
    });
    return Array.from(names).sort();
  }, [teamMembers, scenarios]);

  const handleExportSummaryExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows = sortedScenarios.map((sc, idx) => ({
      'Action #': recNumberMap[sc._id] || `R${idx + 1}`,
      'Node': sc.nodeId?.description || '',
      'Recommendation': sc.additionalProtection || '',
      'Responsible Person': sc.actionTrackingData?.assignAction || 'Unassigned',
      'Due Date': sc.actionTrackingData?.dueDate || '',
      'Status': sc.status || 'Open',
      'Overdue': isScenarioOverdue(sc) ? 'Yes' : 'No',
      'Remarks': sc.remarks || '',
      'Updates Count': (sc.actionHistory || []).length,
      'Last Updated': sc.updatedAt ? new Date(sc.updatedAt).toLocaleString() : ''
    }));
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Action_Summary');

    const ownerRows = actionSummary.ownerBreakdown.map(o => ({
      'Responsible Person': o.owner,
      'Total Actions': o.total,
      'Open': o.open,
      'In Progress': o.inProgress,
      'Completed / Closed': o.done,
      'Overdue': o.overdue
    }));
    const wsOwners = XLSX.utils.json_to_sheet(ownerRows);
    XLSX.utils.book_append_sheet(wb, wsOwners, 'Owner_Breakdown');

    const historyRows = actionSummary.recentUpdates.map(h => ({
      'Timestamp': h.updatedAt ? new Date(h.updatedAt).toLocaleString() : '',
      'Action #': h.rowLabel,
      'Node': h.nodeName,
      'Recommendation': h.recommendation,
      'Updated By': h.updatedByName || h.updatedByEmail || '',
      'Role': h.updatedByRole || '',
      'Field': h.field || '',
      'Old Value': h.oldValue || '',
      'New Value': h.newValue || '',
      'Comment': h.comment || ''
    }));
    const wsHistory = XLSX.utils.json_to_sheet(historyRows);
    XLSX.utils.book_append_sheet(wb, wsHistory, 'Update_History');

    const safeStudy = (study.studyName || 'Study').replace(/[^a-zA-Z0-9_-]+/g, '_');
    XLSX.writeFile(wb, `${safeStudy}_Action_Tracking_Summary.xlsx`);
  };

  const handleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
  };

  const getSortIndicator = (key) => {
    if (sortConfig.key !== key) return ' ↕';
    return sortConfig.direction === 'asc' ? ' ↑' : ' ↓';
  };

  const handleSendReminder = async (sc) => {
    if (!sc?._id) return;
    setSendingReminderId(sc._id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/scenarios/${sc._id}/action-reminder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({})
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to send reminder');
      }
      const updated = await res.json();
      const { emailNotification, ...cleanUpdated } = updated;
      setScenarios(prev => {
        const next = prev.map(item => (item._id === cleanUpdated._id ? cleanUpdated : item));
        scenariosRef.current = next;
        return next;
      });
      if (emailNotification) {
        showEmailNotice(emailNotification, 'reminder');
      }
      const ownerLabel = (sc.actionTrackingData && sc.actionTrackingData.assignAction) || 'Action Owner';
      if (emailNotification && emailNotification.sent) {
        alert(`Reminder email sent to ${emailNotification.recipientName || ownerLabel} (${emailNotification.recipientEmail})!`);
      } else if (emailNotification && emailNotification.reason) {
        alert(`Reminder logged in history, but email was not sent: ${emailNotification.reason}`);
      } else {
        alert(`Reminder sent to ${ownerLabel}!`);
      }
    } catch (err) {
      alert(err.message || 'Failed to send reminder');
    } finally {
      setSendingReminderId(null);
    }
  };

  const handleRequestExtensionSubmit = async (e) => {
    e.preventDefault();
    if (!extensionModalState?.scenario?._id) return;
    if (!extensionModalState.requestedDueDate) {
      alert('Please select a new due date.');
      return;
    }
    setExtensionModalState(prev => ({ ...prev, saving: true }));
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/scenarios/${extensionModalState.scenario._id}/due-date-extension`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          requestedDueDate: extensionModalState.requestedDueDate,
          reason: extensionModalState.reason
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to request extension');
      }
      const updated = await res.json();
      setScenarios(prev => prev.map(item => (item._id === updated._id ? updated : item)));
      setExtensionModalState(null);
    } catch (err) {
      alert(err.message || 'Failed to request extension');
      setExtensionModalState(prev => (prev ? { ...prev, saving: false } : null));
    }
  };

  const handleReviewExtensionSubmit = async (e) => {
    e.preventDefault();
    if (!reviewModalState?.scenario?._id) return;
    setReviewModalState(prev => ({ ...prev, saving: true }));
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/scenarios/${reviewModalState.scenario._id}/due-date-extension/review`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          decision: reviewModalState.decision,
          reviewComment: reviewModalState.reviewComment
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to review extension request');
      }
      const updated = await res.json();
      setScenarios(prev => prev.map(item => (item._id === updated._id ? updated : item)));
      setReviewModalState(null);
    } catch (err) {
      alert(err.message || 'Failed to review extension request');
      setReviewModalState(prev => (prev ? { ...prev, saving: false } : null));
    }
  };

  const filteredScenarios = useMemo(() => {
    const userName = String(currentUser?.name || '').trim().toLowerCase();
    const userEmail = String(currentUser?.email || '').trim().toLowerCase();

    const filtered = sortedScenarios.filter(sc => {
      // Action Owner (not Manager) only sees actions assigned to them
      if (isActionOwner && !isManagerUser && !canEditFull) {
        const assigned = String((sc.actionTrackingData && sc.actionTrackingData.assignAction) || '').trim().toLowerCase();
        const matchesName = userName && assigned === userName;
        const matchesEmail = userEmail && assigned === userEmail;
        if (!matchesName && !matchesEmail) return false;
      }

      if (statusFilter !== 'ALL') {
        const st = String(sc.status || '').trim().toLowerCase();
        if (statusFilter === 'OPEN' && st !== '' && st !== 'open') return false;
        if (statusFilter === 'IN_PROGRESS' && st !== 'in progress') return false;
        if (statusFilter === 'COMPLETED' && st !== 'completed') return false;
        if (statusFilter === 'CLOSED' && st !== 'closed') return false;
        if (statusFilter === 'OVERDUE' && !isScenarioOverdue(sc)) return false;
      }

      if (ownerFilter !== 'ALL') {
        const assigned = (sc.actionTrackingData && sc.actionTrackingData.assignAction) || '';
        if (ownerFilter === 'UNASSIGNED') {
          if (assigned) return false;
        } else if (assigned !== ownerFilter) {
          return false;
        }
      }

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const recNo = (recNumberMap[sc._id] || '').toLowerCase();
        const node = (sc.nodeId?.description || '').toLowerCase();
        const rec = (sc.additionalProtection || '').toLowerCase();
        const remarks = (sc.remarks || '').toLowerCase();
        const status = (sc.status || '').toLowerCase();
        const actionData = Object.values(sc.actionTrackingData || {}).join(' ').toLowerCase();
        if (!recNo.includes(term) && !node.includes(term) && !rec.includes(term) && !remarks.includes(term) && !status.includes(term) && !actionData.includes(term)) {
          return false;
        }
      }

      return true;
    });

    if (sortConfig.key === 'default') return filtered;

    const getSortValue = (sc, key) => {
      switch (key) {
        case 'node':
          return String(sc.nodeId?.description || '').toLowerCase();
        case 'recommendation':
          return String(sc.additionalProtection || '').toLowerCase();
        case 'assignAction':
          return String((sc.actionTrackingData && sc.actionTrackingData.assignAction) || '').toLowerCase();
        case 'dueDate':
          return String((sc.actionTrackingData && sc.actionTrackingData.dueDate) || '');
        case 'status':
          return String(sc.status || '').toLowerCase();
        case 'remarks':
          return String(sc.remarks || '').toLowerCase();
        case 'createdAt':
          return sc.createdAt ? new Date(sc.createdAt).getTime() : 0;
        case 'updatedAt':
          return sc.updatedAt ? new Date(sc.updatedAt).getTime() : 0;
        default:
          return String((sc.actionTrackingData && sc.actionTrackingData[key]) || '').toLowerCase();
      }
    };

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const valA = getSortValue(a, sortConfig.key);
      const valB = getSortValue(b, sortConfig.key);
      if (typeof valA === 'number' && typeof valB === 'number') {
        return (valA - valB) * dir;
      }
      return String(valA).localeCompare(String(valB)) * dir;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedScenarios, recNumberMap, searchTerm, statusFilter, ownerFilter, todayIso, sortConfig, isActionOwner, isManagerUser, canEditFull, currentUser]);

  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredScenarios.length / pageSize));

  const paginatedScenarios = useMemo(() => {
    if (pageSize === 'all') return filteredScenarios;
    const start = (currentPage - 1) * pageSize;
    return filteredScenarios.slice(start, start + pageSize);
  }, [filteredScenarios, currentPage, pageSize]);

  const activeHistoryScenario = useMemo(() => {
    if (!historyModalScenarioId) return null;
    return scenarios.find(s => s._id === historyModalScenarioId) || null;
  }, [scenarios, historyModalScenarioId]);

  if (!study) return null;

  return (
    <StudyLayout activeTab="action-tracking" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="dynamic-container">
        <div className="dynamic-header">
          <h2>ACTION TRACKING REGISTRY</h2>
          <span className="editable-indicator-badge">
            {canEditFull
              ? '✏️ Highlighted fields are editable'
              : isActionOwner
                ? '🔐 Action Owner Mode: You can update Status & Remarks/Comments'
                : '👁️ Read-Only View'}
          </span>
        </div>

        {/* Summary Dashboard Bar */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
          gap: '10px',
          marginBottom: '14px'
        }}>
          {[
            { key: 'ALL', label: 'Total Actions', value: actionSummary.total, color: '#0f172a', bg: '#f8fafc', border: '#cbd5e1' },
            { key: 'OPEN', label: 'Open', value: actionSummary.open, color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
            { key: 'IN_PROGRESS', label: 'In Progress', value: actionSummary.inProgress, color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd' },
            { key: 'COMPLETED', label: 'Completed', value: actionSummary.completed, color: '#15803d', bg: '#f0fdf4', border: '#bbf7d0' },
            { key: 'CLOSED', label: 'Closed', value: actionSummary.closed, color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
            { key: 'OVERDUE', label: 'Overdue', value: actionSummary.overdue, color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' }
          ].map(card => {
            const isSelected = statusFilter === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => { setStatusFilter(card.key); setCurrentPage(1); }}
                style={{
                  textAlign: 'left',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: card.bg,
                  border: isSelected ? `2px solid ${card.color}` : `1px solid ${card.border}`,
                  cursor: 'pointer',
                  boxShadow: isSelected ? '0 2px 8px rgba(0,0,0,0.08)' : 'none'
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{card.label}</div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: card.color, marginTop: '2px' }}>{card.value}</div>
              </button>
            );
          })}
          <div style={{
            padding: '10px 14px',
            borderRadius: '10px',
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontWeight: 700, color: '#475569' }}>
              <span>COMPLETION</span>
              <span>{actionSummary.completionPct}%</span>
            </div>
            <div style={{ height: '8px', backgroundColor: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginTop: '6px' }}>
              <div style={{ width: `${actionSummary.completionPct}%`, height: '100%', backgroundColor: '#10b981', transition: 'width 0.3s ease' }} />
            </div>
            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
              {actionSummary.recentUpdates.length} update(s) logged
            </div>
          </div>
        </div>

        <div className="dynamic-toolbar" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input 
            type="text" 
            className="registry-search-input" 
            placeholder="🔍 Search actions, recommendations, nodes..." 
            value={searchTerm} 
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} 
          />
          <select
            value={`${sortConfig.key}:${sortConfig.direction}`}
            onChange={(e) => {
              const [key, direction] = e.target.value.split(':');
              setSortConfig({ key, direction });
              setCurrentPage(1);
            }}
            style={{
              padding: '8px 10px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '12px',
              backgroundColor: '#fff',
              color: '#334155'
            }}
            title="Sort Actions"
          >
            <option value="default:asc">Sort: Default Order</option>
            <option value="updatedAt:desc">Timestamp: Recently Updated</option>
            <option value="updatedAt:asc">Timestamp: Oldest Updated</option>
            <option value="createdAt:desc">Timestamp: Newest Created</option>
            <option value="createdAt:asc">Timestamp: Oldest Created</option>
            <option value="dueDate:asc">Due Date: Earliest First</option>
            <option value="dueDate:desc">Due Date: Latest First</option>
            <option value="status:asc">Status: A → Z</option>
            <option value="status:desc">Status: Z → A</option>
            <option value="assignAction:asc">Owner: A → Z</option>
            <option value="recommendation:asc">Recommendation: A → Z</option>
          </select>
          <select
            value={ownerFilter}
            onChange={(e) => { setOwnerFilter(e.target.value); setCurrentPage(1); }}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              backgroundColor: 'var(--bg-paper, #fff)',
              color: 'var(--text-primary, #1e293b)'
            }}
            title="Filter by Responsible Person"
          >
            <option value="ALL">👤 All Owners</option>
            <option value="UNASSIGNED">Unassigned</option>
            {uniqueOwners.map(name => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          {currentUser?.name && uniqueOwners.includes(currentUser.name) && (
            <button
              type="button"
              className="btn-manage-columns"
              onClick={() => {
                setOwnerFilter(prev => (prev === currentUser.name ? 'ALL' : currentUser.name));
                setCurrentPage(1);
              }}
              style={{
                backgroundColor: ownerFilter === currentUser.name ? '#0f766e' : '#f1f5f9',
                color: ownerFilter === currentUser.name ? '#ffffff' : '#0f172a',
                border: '1px solid #cbd5e1'
              }}
            >
              🙋 My Actions
            </button>
          )}
          {canUpdateStatus && (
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
            className="btn-manage-columns"
            disabled={isRefreshing}
            onClick={async () => {
              if (isRefreshing) return;
              setIsRefreshing(true);
              try {
                if (canUpdateStatus) {
                  await handleManualSave();
                }
                await fetchData();
              } finally {
                setIsRefreshing(false);
              }
            }}
            style={{ backgroundColor: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1' }}
            title="Refresh Action Tracking data from server"
          >
            {isRefreshing ? '⏳ Refreshing...' : '🔄 Refresh'}
          </button>
          <button
            type="button"
            className="btn-manage-columns"
            onClick={() => setIsSummaryModalOpen(true)}
            style={{ backgroundColor: '#0f766e', color: '#ffffff', border: 'none' }}
            title="View Action Tracking Summary & Recent Update History"
          >
            📊 SUMMARY &amp; ACTIVITY ({actionSummary.recentUpdates.length})
          </button>
          <button 
            className="btn-manage-columns" 
            onClick={() => onNavigate('recommendations')}
            style={{ backgroundColor: '#0284c7', color: '#ffffff', border: 'none' }}
            title="Go to Recommendations Registry"
          >
            🎯 RECOMMENDATIONS REGISTRY
          </button>
          {canEditFull && (
            <button className="btn-manage-columns" onClick={() => setIsManageColumnsOpen(true)}>
              <span className="icon">◫</span> MANAGE COLUMNS
            </button>
          )}
        </div>

        {emailNotice && (
          <div
            style={{
              marginBottom: '12px',
              padding: '10px 14px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              fontSize: '13px',
              fontWeight: 600,
              backgroundColor: emailNotice.type === 'success' ? '#ecfdf5' : '#fffbeb',
              color: emailNotice.type === 'success' ? '#065f46' : '#92400e',
              border: `1px solid ${emailNotice.type === 'success' ? '#a7f3d0' : '#fde68a'}`
            }}
          >
            <span>{emailNotice.text}</span>
            <button
              type="button"
              onClick={() => setEmailNotice(null)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'inherit',
                fontWeight: 700,
                fontSize: '14px'
              }}
              title="Dismiss"
            >
              ✕
            </button>
          </div>
        )}

        <div className="dynamic-table-wrapper">
          <table className="dynamic-table">
            <thead>
              <tr>
                <th style={{width:'50px'}}>#</th>
                <th className="col-node">NODE</th>
                <th className="col-custom" style={{width: '200px'}}>RECOMMENDATION</th>
                <th style={{width: '135px', textAlign: 'center'}}>ACTIONS</th>
                <th className="col-custom">RESPONSIBLE PERSON</th>
                <th className="col-custom" style={{ cursor: 'pointer' }} onClick={() => handleSort('dueDate')}>
                  TRACK DUE DATE{getSortIndicator('dueDate')}
                </th>
                <th className="col-custom" style={{ cursor: 'pointer' }} onClick={() => handleSort('status')}>
                  UPDATE STATUS{getSortIndicator('status')}
                </th>
                <th className="col-custom" style={{ cursor: 'pointer' }} onClick={() => handleSort('remarks')}>
                  REMARKS{getSortIndicator('remarks')}
                </th>
                {columns.map(col => (
                  <th key={col.id} className="col-custom" style={{ cursor: 'pointer' }} onClick={() => handleSort(col.id)}>
                    {col.label}{getSortIndicator(col.id)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!loading && paginatedScenarios.map((sc, index) => {
                const globalIndex = pageSize === 'all' ? index + 1 : (currentPage - 1) * pageSize + index + 1;
                const displayActionNo = recNumberMap[sc._id] || `R${globalIndex}`;
                const historyCount = (sc.actionHistory || []).length;
                const overdueRow = isScenarioOverdue(sc);
                return (
                <tr key={sc._id} style={overdueRow ? { backgroundColor: 'rgba(254, 226, 226, 0.35)' } : undefined}>
                  <td style={{textAlign:'center'}}>
                    {displayActionNo}
                    {overdueRow && (
                      <div style={{ fontSize: '10px', color: '#dc2626', fontWeight: 700 }}>OVERDUE</div>
                    )}
                  </td>
                  <td className="col-node">{sc.nodeId?.description || ''}</td>
                  <td className="col-custom">
                    <AutoResizeTextarea dataGramm="false" spellCheck={true} 
                      value={sc.additionalProtection || ''} 
                      disabled={!canEditFull}
                      onChange={(e) => handleCellChange(sc._id, 'additionalProtection', e.target.value)}
                      onBlur={(e) => handleBlur(sc._id, 'additionalProtection', e.target.value)}
                      minHeight={36}
                    />
                  </td>
                  <td style={{textAlign: 'center', whiteSpace: 'nowrap'}}>
                    <div style={{display: 'inline-flex', flexDirection: 'column', gap: '3px', alignItems: 'center'}}>
                      {canUpdateStatus && (
                        <button
                          type="button"
                          onClick={() => handleOpenUpdateModal(sc)}
                          title="Update Status & Add Comment"
                          style={{
                            cursor: 'pointer',
                            color: '#0f766e',
                            background: '#ecfdf5',
                            border: '1px solid #a7f3d0',
                            borderRadius: '4px',
                            padding: '2px 7px',
                            fontSize: '11px',
                            fontWeight: '700'
                          }}
                        >
                          💬 Update
                        </button>
                      )}
                      {(isManagerUser || canEditFull) && (
                        <button
                          type="button"
                          disabled={sendingReminderId === sc._id}
                          onClick={() => handleSendReminder(sc)}
                          title="Send Due Date Reminder to Action Owner"
                          style={{
                            cursor: sendingReminderId === sc._id ? 'wait' : 'pointer',
                            color: '#b45309',
                            background: '#fffbeb',
                            border: '1px solid #fde68a',
                            borderRadius: '4px',
                            padding: '2px 7px',
                            fontSize: '11px',
                            fontWeight: 600
                          }}
                        >
                          {sendingReminderId === sc._id ? 'Sending...' : '🔔 Remind'}
                        </button>
                      )}
                      {isActionOwner && !isManagerUser && (
                        <button
                          type="button"
                          onClick={() => setExtensionModalState({
                            scenario: sc,
                            requestedDueDate: (sc.actionTrackingData && sc.actionTrackingData.dueDate) || '',
                            reason: '',
                            saving: false
                          })}
                          title="Request Due Date Extension from Manager"
                          style={{
                            cursor: 'pointer',
                            color: '#1d4ed8',
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            borderRadius: '4px',
                            padding: '2px 7px',
                            fontSize: '11px',
                            fontWeight: 600
                          }}
                        >
                          📅 Extend
                        </button>
                      )}
                      {sc.dueDateExtensionRequest?.status === 'pending' && (
                        <div style={{ fontSize: '10px', color: '#b45309', fontWeight: 700, marginTop: '2px' }}>
                          Ext Req: {sc.dueDateExtensionRequest.requestedDueDate}
                          {(isManagerUser || canEditFull) && (
                            <div style={{ display: 'flex', gap: '3px', justifyContent: 'center', marginTop: '2px' }}>
                              <button
                                type="button"
                                onClick={() => setReviewModalState({ scenario: sc, decision: 'approved', reviewComment: '', saving: false })}
                                title="Approve Due Date Extension"
                                style={{ cursor: 'pointer', background: '#10b981', color: '#fff', border: 'none', borderRadius: '3px', padding: '1px 5px', fontSize: '10px' }}
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                onClick={() => setReviewModalState({ scenario: sc, decision: 'declined', reviewComment: '', saving: false })}
                                title="Decline Due Date Extension"
                                style={{ cursor: 'pointer', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '3px', padding: '1px 5px', fontSize: '10px' }}
                              >
                                ✕
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setHistoryModalScenarioId(sc._id)}
                        title="View Update History"
                        style={{
                          cursor: 'pointer',
                          color: '#475569',
                          background: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          borderRadius: '4px',
                          padding: '2px 7px',
                          fontSize: '11px',
                          fontWeight: '600'
                        }}
                      >
                        📜 History ({historyCount})
                      </button>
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
                          fontSize: '11px',
                          fontWeight: '600',
                          textDecoration: 'underline'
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
                          fontSize: '11px',
                          fontWeight: '600',
                          textDecoration: 'underline'
                        }}
                      >
                        ⚡ Worksheet
                      </button>
                    </div>
                  </td>
                  <td className="col-custom">
                    <select
                      value={(sc.actionTrackingData && sc.actionTrackingData.assignAction) || ''} 
                      disabled={!canEditFull}
                      onChange={(e) => {
                        handleCellChange(sc._id, 'assignAction', e.target.value, true);
                        handleBlur(sc._id, 'assignAction', e.target.value, true);
                      }}
                    >
                      <option value=""></option>
                      {sc.actionTrackingData?.assignAction &&
                        !teamMembers.some(m => m.fullName === sc.actionTrackingData.assignAction) && (
                          <option value={sc.actionTrackingData.assignAction}>
                            {sc.actionTrackingData.assignAction}
                          </option>
                      )}
                      {teamMembers.map((member, i) => (
                        <option key={member._id || i} value={member.fullName}>
                          {member.fullName}{member.email ? '' : ' (no email)'}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="col-custom">
                    <input data-gramm="false" spellcheck="false" 
                      type="date"
                      value={(sc.actionTrackingData && sc.actionTrackingData.dueDate) || ''} 
                      disabled={!canEditFull}
                      onChange={(e) => handleCellChange(sc._id, 'dueDate', e.target.value, true)}
                      onBlur={(e) => handleBlur(sc._id, 'dueDate', e.target.value, true)}
                    />
                  </td>
                  <td className="col-custom">
                    <select
                      value={sc.status || ''} 
                      disabled={!canUpdateStatus}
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
                      disabled={!canUpdateStatus}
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
                {(searchTerm || statusFilter !== 'ALL' || ownerFilter !== 'ALL') && ` (filtered from ${scenarios.length})`}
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

      {isManageColumnsOpen && canEditFull && (
        <ManageColumnsModal 
          studyId={study._id}
          registryType="actions"
          onClose={() => setIsManageColumnsOpen(false)}
          onSave={handleColumnsSaved}
        />
      )}

      {/* Request Due Date Extension Modal (Action Owner) */}
      {extensionModalState && (
        <div className="modal-overlay" style={{ zIndex: 10000 }}>
          <div className="modal-content" style={{ maxWidth: '480px', width: '92%', padding: '24px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>📅 Request Due Date Extension</h3>
              <button type="button" onClick={() => setExtensionModalState(null)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>&times;</button>
            </div>
            <p style={{ fontSize: '13px', color: '#475569', backgroundColor: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <strong>Current Due Date:</strong> {(extensionModalState.scenario.actionTrackingData && extensionModalState.scenario.actionTrackingData.dueDate) || 'Not set'}
            </p>
            <form onSubmit={handleRequestExtensionSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>NEW REQUESTED DUE DATE</label>
                <input
                  type="date"
                  required
                  value={extensionModalState.requestedDueDate}
                  onChange={(e) => setExtensionModalState(prev => ({ ...prev, requestedDueDate: e.target.value }))}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>REASON FOR EXTENSION</label>
                <textarea
                  rows={3}
                  value={extensionModalState.reason}
                  onChange={(e) => setExtensionModalState(prev => ({ ...prev, reason: e.target.value }))}
                  placeholder="Explain why due date extension is needed..."
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" onClick={() => setExtensionModalState(null)} style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>Cancel</button>
                <button type="submit" disabled={extensionModalState.saving} style={{ padding: '8px 14px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  {extensionModalState.saving ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Due Date Extension Modal (Manager) */}
      {reviewModalState && (
        <div className="modal-overlay" style={{ zIndex: 10000 }}>
          <div className="modal-content" style={{ maxWidth: '480px', width: '92%', padding: '24px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>
                {reviewModalState.decision === 'approved' ? '✅ Approve Due Date Extension' : '❌ Decline Due Date Extension'}
              </h3>
              <button type="button" onClick={() => setReviewModalState(null)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>&times;</button>
            </div>
            <div style={{ fontSize: '13px', color: '#475569', backgroundColor: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <div><strong>Requested By:</strong> {reviewModalState.scenario.dueDateExtensionRequest?.requestedBy || 'Action Owner'}</div>
              <div><strong>Requested Due Date:</strong> {reviewModalState.scenario.dueDateExtensionRequest?.requestedDueDate}</div>
              <div><strong>Reason:</strong> {reviewModalState.scenario.dueDateExtensionRequest?.reason || '—'}</div>
            </div>
            <form onSubmit={handleReviewExtensionSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>MANAGER COMMENT (OPTIONAL)</label>
                <textarea
                  rows={3}
                  value={reviewModalState.reviewComment}
                  onChange={(e) => setReviewModalState(prev => ({ ...prev, reviewComment: e.target.value }))}
                  placeholder="Add approval/decline note..."
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" onClick={() => setReviewModalState(null)} style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>Cancel</button>
                <button
                  type="submit"
                  disabled={reviewModalState.saving}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '6px',
                    border: 'none',
                    background: reviewModalState.decision === 'approved' ? '#10b981' : '#ef4444',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {reviewModalState.saving ? 'Saving...' : reviewModalState.decision === 'approved' ? 'Confirm Approve' : 'Confirm Decline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Status & Comment Modal */}
      {updateModalState && (
        <div className="modal-overlay" style={{ zIndex: 10000 }}>
          <div className="modal-content" style={{ maxWidth: '520px', width: '92%', padding: '24px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>💬 Update Action Status &amp; Comment</h3>
              <button type="button" onClick={() => setUpdateModalState(null)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>&times;</button>
            </div>
            <p style={{ fontSize: '13px', color: '#475569', backgroundColor: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <strong>Recommendation:</strong> {updateModalState.scenario.additionalProtection || '—'}
            </p>
            <form onSubmit={handleSubmitStatusUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>STATUS</label>
                <select
                  value={updateModalState.status}
                  onChange={(e) => setUpdateModalState(prev => ({ ...prev, status: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                >
                  <option value="">-- Select Status --</option>
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>REMARKS (SHOWN ON ROW)</label>
                <textarea
                  rows={2}
                  value={updateModalState.remarks}
                  onChange={(e) => setUpdateModalState(prev => ({ ...prev, remarks: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontFamily: 'inherit' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>UPDATE COMMENT (LOGGED IN HISTORY)</label>
                <textarea
                  rows={3}
                  placeholder="Describe progress, evidence, or reason for status change..."
                  value={updateModalState.comment}
                  onChange={(e) => setUpdateModalState(prev => ({ ...prev, comment: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontFamily: 'inherit' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" className="btn-cancel" onClick={() => setUpdateModalState(null)}>Cancel</button>
                <button type="submit" className="btn-save" disabled={updateModalState.saving}>
                  {updateModalState.saving ? 'Saving...' : 'Save Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Per-Row Update History Modal */}
      {activeHistoryScenario && (
        <div className="modal-overlay" style={{ zIndex: 10000 }}>
          <div className="modal-content" style={{ maxWidth: '640px', width: '94%', maxHeight: '82vh', overflowY: 'auto', padding: '24px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>📜 Action Update History</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
                  Due Date Extended: {activeHistoryScenario.dueDateExtensionCount || 0} time(s)
                </span>
                <button type="button" onClick={() => setHistoryModalScenarioId(null)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>&times;</button>
              </div>
            </div>
            <div style={{ fontSize: '13px', color: '#334155', backgroundColor: '#f8fafc', padding: '10px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '14px' }}>
              <div><strong>Node:</strong> {activeHistoryScenario.nodeId?.description || '—'}</div>
              <div><strong>Recommendation:</strong> {activeHistoryScenario.additionalProtection || '—'}</div>
              <div><strong>Assigned To:</strong> {activeHistoryScenario.actionTrackingData?.assignAction || 'Unassigned'} | <strong>Current Status:</strong> {activeHistoryScenario.status || 'Open'}</div>
            </div>
            {(!activeHistoryScenario.actionHistory || activeHistoryScenario.actionHistory.length === 0) ? (
              <div style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>
                No update history logged yet for this action.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[...activeHistoryScenario.actionHistory].reverse().map((item, idx) => (
                  <div key={item._id || idx} style={{ padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>
                      <span>
                        <strong style={{ color: '#0f172a' }}>{item.updatedByName || item.updatedByEmail || 'User'}</strong>
                        {item.updatedByRole ? ` (${item.updatedByRole})` : ''}
                      </span>
                      <span>{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : ''}</span>
                    </div>
                    <div style={{ fontSize: '13px', color: '#1e293b' }}>
                      <strong>{item.field}:</strong>{' '}
                      {item.field === 'Comment' ? (
                        <span>{item.newValue}</span>
                      ) : (
                        <>
                          <span style={{ color: '#64748b' }}>{item.oldValue || '(empty)'}</span>
                          {' → '}
                          <span style={{ color: '#0f766e', fontWeight: 700 }}>{item.newValue || '(empty)'}</span>
                        </>
                      )}
                    </div>
                    {item.comment && item.field !== 'Comment' && (
                      <div style={{ marginTop: '6px', fontSize: '12px', color: '#334155', backgroundColor: '#f1f5f9', padding: '6px 8px', borderRadius: '6px' }}>
                        💬 {item.comment}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Study-Wide Summary & Activity Modal */}
      {isSummaryModalOpen && (
        <div className="modal-overlay" style={{ zIndex: 10000 }}>
          <div className="modal-content" style={{ maxWidth: '860px', width: '95%', maxHeight: '86vh', overflowY: 'auto', padding: '24px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', gap: '10px', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>📊 Action Tracking Summary &amp; Update History</h3>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handleExportSummaryExcel}
                  style={{ padding: '7px 14px', backgroundColor: '#10b981', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}
                >
                  📥 Export Summary (.xlsx)
                </button>
                <button type="button" onClick={() => setIsSummaryModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer' }}>&times;</button>
              </div>
            </div>

            <h4 style={{ margin: '10px 0 8px 0', color: '#0f172a' }}>Owner-wise Action Breakdown</h4>
            <div style={{ overflowX: 'auto', marginBottom: '18px' }}>
              <table className="dynamic-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Responsible Person</th>
                    <th style={{ textAlign: 'center' }}>Total</th>
                    <th style={{ textAlign: 'center' }}>Open</th>
                    <th style={{ textAlign: 'center' }}>In Progress</th>
                    <th style={{ textAlign: 'center' }}>Completed / Closed</th>
                    <th style={{ textAlign: 'center' }}>Overdue</th>
                  </tr>
                </thead>
                <tbody>
                  {actionSummary.ownerBreakdown.map(o => (
                    <tr key={o.owner}>
                      <td><strong>{o.owner}</strong></td>
                      <td style={{ textAlign: 'center' }}>{o.total}</td>
                      <td style={{ textAlign: 'center' }}>{o.open}</td>
                      <td style={{ textAlign: 'center' }}>{o.inProgress}</td>
                      <td style={{ textAlign: 'center', color: '#047857', fontWeight: 700 }}>{o.done}</td>
                      <td style={{ textAlign: 'center', color: o.overdue > 0 ? '#dc2626' : '#64748b', fontWeight: o.overdue > 0 ? 700 : 400 }}>{o.overdue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h4 style={{ margin: '10px 0 8px 0', color: '#0f172a' }}>Recent Update History ({actionSummary.recentUpdates.length})</h4>
            {actionSummary.recentUpdates.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: '#64748b', backgroundColor: '#f8fafc', borderRadius: '8px' }}>
                No action tracking updates recorded yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
                {actionSummary.recentUpdates.slice(0, 100).map((item, idx) => (
                  <div key={item._id || idx} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#64748b', marginBottom: '3px' }}>
                      <span>
                        <strong style={{ color: '#0284c7' }}>{item.rowLabel}</strong> &bull;{' '}
                        <strong style={{ color: '#0f172a' }}>{item.updatedByName || item.updatedByEmail || 'User'}</strong>
                        {item.updatedByRole ? ` (${item.updatedByRole})` : ''}
                      </span>
                      <span>{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : ''}</span>
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#1e293b' }}>
                      <strong>{item.field}:</strong>{' '}
                      {item.field === 'Comment' ? item.newValue : `${item.oldValue || '(empty)'} → ${item.newValue || '(empty)'}`}
                    </div>
                    {item.comment && item.field !== 'Comment' && (
                      <div style={{ fontSize: '12px', color: '#334155', marginTop: '4px' }}>💬 {item.comment}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </StudyLayout>
  );
};

export default ActionTrackingRegistry;
