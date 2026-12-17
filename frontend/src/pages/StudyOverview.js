import React, { useState, useEffect } from 'react';
import './StudyOverview.css';
import StudyLayout from '../components/StudyLayout';
import { sortNodes, sortStudyScenarios } from '../utils/recommendationUtils';
import { getApiUrl } from '../utils/apiConfig';

const StudyOverview = ({ study, onBack, onNavigate, theme, toggleTheme, canEdit, onUpdate }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [stats, setStats] = useState({
    totalNodes: 0,
    totalScenarios: 0,
    totalRecommendations: 0,
    totalDrawings: 0
  });
  const [loadingStats, setLoadingStats] = useState(true);

  const apiUrl = getApiUrl();

  const fetchStudyStats = async () => {
    if (!study?._id) return;
    setLoadingStats(true);
    try {
      const token = localStorage.getItem('token');
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

      // 1. Try dedicated study stats endpoint first
      try {
        const statsRes = await fetch(`${apiUrl}/api/studies/${study._id}/stats`, { headers });
        if (statsRes.ok) {
          const data = await statsRes.json();
          setStats({
            totalNodes: Number(data.totalNodes) || 0,
            totalScenarios: Number(data.totalScenarios) || 0,
            totalRecommendations: Number(data.totalRecommendations) || 0,
            totalDrawings: Number(data.totalDrawings) || 0
          });
          setLoadingStats(false);
          return;
        }
      } catch (err) {
        console.warn('Dedicated stats endpoint unavailable, falling back to parallel fetch:', err);
      }

      // 2. Fallback: Fetch nodes, scenarios, and documents in parallel
      const [nodesRes, scenariosRes, docsRes] = await Promise.allSettled([
        fetch(`${apiUrl}/api/nodes/${study._id}`, { headers }),
        fetch(`${apiUrl}/api/scenarios/${study._id}`, { headers }),
        fetch(`${apiUrl}/api/documents/${study._id}`, { headers })
      ]);

      let nodeCount = 0;
      let scenarioCount = 0;
      let recCount = 0;
      let docCount = 0;

      if (nodesRes.status === 'fulfilled' && nodesRes.value.ok) {
        const nodesData = await nodesRes.value.json();
        nodeCount = Array.isArray(nodesData) ? nodesData.length : 0;
      }

      if (scenariosRes.status === 'fulfilled' && scenariosRes.value.ok) {
        const scenariosData = await scenariosRes.value.json();
        if (Array.isArray(scenariosData)) {
          scenarioCount = scenariosData.length;
          recCount = scenariosData.filter(
            s => (s.additionalProtection && s.additionalProtection.trim() !== '') ||
                 (s.recommendationNo && s.recommendationNo.trim() !== '')
          ).length;
        }
      }

      if (docsRes.status === 'fulfilled' && docsRes.value.ok) {
        const docsData = await docsRes.value.json();
        docCount = Array.isArray(docsData) ? docsData.length : 0;
      }

      setStats({
        totalNodes: nodeCount,
        totalScenarios: scenarioCount,
        totalRecommendations: recCount,
        totalDrawings: docCount
      });
    } catch (error) {
      console.error('Error fetching study stats:', error);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    fetchStudyStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study?._id]);

  useEffect(() => {
    if (study) {
      setFormData({
        studyName: study.studyName || '',
        projectName: study.projectName || '',
        clientName: study.clientName || '',
        facilitator: study.facilitator || '',
        siteLocation: study.siteLocation || '',
        plantUnit: study.plantUnit || '',
        businessUnit: study.businessUnit || ''
      });
    }
  }, [study]);

  if (!study) return null;

  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setIsSaving(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${apiUrl}/api/studies/${study._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });

      if (response.ok) {
        const updatedStudy = await response.json();
        setIsEditing(false);
        if (onUpdate) {
          onUpdate(updatedStudy);
        }
      } else {
        const err = await response.json().catch(() => ({}));
        console.error('Failed to update study:', err);
        alert(`Failed to save changes: ${err.message || `HTTP ${response.status}`}`);
      }
    } catch (error) {
      console.error('Error saving study:', error);
      alert('Error saving changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setFormData({
      studyName: study.studyName || '',
      projectName: study.projectName || '',
      clientName: study.clientName || '',
      facilitator: study.facilitator || '',
      siteLocation: study.siteLocation || '',
      plantUnit: study.plantUnit || '',
      businessUnit: study.businessUnit || ''
    });
    setIsEditing(false);
  };

  const handleExportCSV = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${apiUrl}/api/studies/${study._id}/full-export-data`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch export data');
      const data = await res.json();

      let csv = "NODE,SR.,DEVIATION (PARAM),DEVIATION (MATERIAL),DEVIATION (EQUIPMENT),DEVIATION (INSTRUMENT),DEVIATION,CAUSE,CONSEQUENCE (IMMEDIATE),CONSEQUENCE (ULTIMATE),CAT,INHERENT RISK S,INHERENT RISK L,INHERENT RISK RR,EXISTING PROTECTION,MITIGATED RISK S,MITIGATED RISK L,MITIGATED RISK RR,ADDITIONAL PROTECTION (REC),RESIDUAL RISK S,RESIDUAL RISK L,RESIDUAL RISK RR,REMARKS,STATUS\n";
      const escape = (str) => `"${(str || '').toString().replace(/"/g, '""')}"`;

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

      const sortedNodes = sortNodes(data.nodes || []);
      const sortedScenarios = sortStudyScenarios(data.scenarios || [], sortedNodes);

      sortedScenarios.forEach((sc, idx) => {
        const curNodeId = sc.nodeId?._id ? String(sc.nodeId._id) : (sc.nodeId ? String(sc.nodeId) : null);
        if (curNodeId !== lastNodeId) {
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

        csv += [
          escape(sc.nodeId?.description || 'Node'),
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
          escape(sc.mitigatedRiskS),
          escape(sc.mitigatedRiskL),
          escape(sc.mitigatedRiskRR),
          escape(sc.additionalProtection),
          escape(sc.residualRiskS),
          escape(sc.residualRiskL),
          escape(sc.residualRiskRR),
          escape(sc.remarks),
          escape(sc.status)
        ].join(',') + '\n';
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `Full_Study_${(study.studyName || 'PHA').replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
      link.click();
    } catch (err) {
      console.error(err);
      alert('Error exporting CSV: ' + err.message);
    }
  };

  const handleFullExport = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${apiUrl}/api/studies/${study._id}/full-export-data`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch full study data');
      const data = await res.json();

      const sortedNodes = sortNodes(data.nodes || []);
      const sortedScenarios = sortStudyScenarios(data.scenarios || [], sortedNodes);

      const riskCriteria = data.riskCriteria;
      const getRiskColor = (s, l) => {
        if (!s || !l || !riskCriteria) return 'transparent';
        const cell = riskCriteria.matrixCells?.find(c => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l));
        if (!cell) return 'transparent';
        const cat = riskCriteria.riskCategories?.find(c => c.name === cell.category);
        return cat ? cat.color : 'transparent';
      };

      let tableHtml = `
        <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
          <!--[if gte mso 9]>
          <xml>
            <x:ExcelWorkbook>
              <x:ExcelWorksheets>
                <x:ExcelWorksheet>
                  <x:Name>Full PHA Report</x:Name>
                  <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
                </x:ExcelWorksheet>
              </x:ExcelWorksheets>
            </x:ExcelWorkbook>
          </xml>
          <![endif]-->
          <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
          <style>
            th { background-color: #0f172a; color: #ffffff; font-weight: bold; border: 1px solid #94a3b8; padding: 6px; font-size: 11px; }
            td { border: 1px solid #cbd5e1; padding: 5px; font-size: 11px; vertical-align: top; }
            .section-header { background-color: #0369a1; color: #ffffff; font-size: 13px; font-weight: bold; }
            .node-header { background-color: #e2e8f0; color: #0f172a; font-size: 12px; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>PROCESS HAZARD ANALYSIS (PHA) STUDY REPORT</h2>
          <table border="1" style="margin-bottom: 20px;">
            <tr><th colspan="2" class="section-header">1. STUDY INFORMATION</th></tr>
            <tr><td><b>Study Name:</b></td><td>${data.study?.studyName || ''}</td></tr>
            <tr><td><b>Project Name:</b></td><td>${data.study?.projectName || ''}</td></tr>
            <tr><td><b>Client Name:</b></td><td>${data.study?.clientName || ''}</td></tr>
            <tr><td><b>Facilitator:</b></td><td>${data.study?.facilitator || ''}</td></tr>
            <tr><td><b>Facility / Location:</b></td><td>${data.study?.facilityName || data.study?.siteLocation || ''}</td></tr>
            <tr><td><b>Plant / Unit:</b></td><td>${data.study?.plantUnit || ''}</td></tr>
            <tr><td><b>Created Date:</b></td><td>${data.study?.createdAt ? new Date(data.study.createdAt).toLocaleDateString() : ''}</td></tr>
          </table>

          <table border="1" style="margin-bottom: 20px;">
            <thead>
              <tr><th colspan="4" class="section-header">2. TEAM MEMBERS</th></tr>
              <tr><th>NAME</th><th>TITLE</th><th>DEPARTMENT</th><th>EXPERTISE</th></tr>
            </thead>
            <tbody>
              ${(data.teamMembers || []).map(t => `
                <tr>
                  <td>${t.name || t.fullName || ''}</td>
                  <td>${t.title || ''}</td>
                  <td>${t.department || ''}</td>
                  <td>${t.expertise || ''}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <table border="1" style="margin-bottom: 20px;">
            <thead>
              <tr><th colspan="4" class="section-header">3. STUDY NODES</th></tr>
              <tr><th>NODE #</th><th>TITLE / DESCRIPTION</th><th>DESIGN INTENTION</th><th>BOUNDARY</th></tr>
            </thead>
            <tbody>
              ${sortedNodes.map((n, i) => `
                <tr>
                  <td align="center"><b>${n.nodeNumber || i + 1}</b></td>
                  <td><b>${n.description || ''}</b></td>
                  <td>${n.intention || ''}</td>
                  <td>${n.boundary || ''}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <table border="1" style="margin-bottom: 20px;">
            <thead>
              <tr><th colspan="17" class="section-header">4. PHA WORKSHEET (ALL NODES)</th></tr>
              <tr>
                <th rowspan="2">#</th>
                <th rowspan="2">DEVIATION</th>
                <th rowspan="2">CAUSE</th>
                <th rowspan="2">CONSEQUENCES</th>
                <th rowspan="2">CAT</th>
                <th colspan="3">INHERENT RISK</th>
                <th rowspan="2">EXISTING PROTECTION (SAFEGUARDS / IPLS / BARRIERS)</th>
                <th colspan="3">MITIGATED RISK</th>
                <th rowspan="2">RECOMMENDATIONS (ADDITIONAL PROTECTION)</th>
                <th colspan="3">RESIDUAL RISK</th>
                <th rowspan="2">STATUS</th>
              </tr>
              <tr>
                <th>S</th><th>L</th><th>RR</th>
                <th>S</th><th>L</th><th>RR</th>
                <th>S</th><th>L</th><th>RR</th>
              </tr>
            </thead>
            <tbody>
      `;

      let lastNodeId = null;
      let devCounter = 0;
      let causeCounter = 0;
      let consCounter = 0;
      let safeCounter = 0;
      let lastDevId = null;
      let lastCauseId = null;
      let lastConsKey = null;

      const formatWithNumber = (num, text) => {
        if (!text || !String(text).trim()) return '';
        const trimmed = String(text).trim();
        const cleaned = trimmed.replace(/^\d+(\.\d+)*\s*[:.-]?\s*/, '');
        return num ? `${num} ${cleaned}` : cleaned;
      };

      sortedScenarios.forEach((sc, idx) => {
        const nodeDesc = sc.nodeId?.description || 'General Node';
        const curNodeId = sc.nodeId?._id ? String(sc.nodeId._id) : (sc.nodeId ? String(sc.nodeId) : null);
        if (curNodeId !== lastNodeId) {
          lastNodeId = curNodeId;
          devCounter = 0;
          causeCounter = 0;
          consCounter = 0;
          safeCounter = 0;
          lastDevId = null;
          lastCauseId = null;
          lastConsKey = null;
          tableHtml += `
            <tr class="node-header">
              <td colspan="17">📁 NODE: ${nodeDesc}</td>
            </tr>
          `;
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

        const irColor = getRiskColor(sc.inherentRiskS, sc.inherentRiskL);
        const mrColor = getRiskColor(sc.mitigatedRiskS, sc.mitigatedRiskL);
        const rrColor = getRiskColor(sc.residualRiskS, sc.residualRiskL);

        const imm = formatWithNumber(consNum, sc.consequencesImmediate);
        const ult = (sc.consequencesUltimate || '').trim();
        const consFormatted = imm ? (ult ? `${imm}<br/>${ult}` : imm) : (ult ? `${consNum} ${ult}` : '');

        tableHtml += `
          <tr>
            <td align="center">${isSameDev ? '' : devCounter}</td>
            <td>${isSameDev ? '' : (sc.deviationId?.deviationAuto || '')}</td>
            <td>${isSameCause ? '' : formatWithNumber(causeNum, sc.causeId?.description)}</td>
            <td>${isSameCons ? '' : consFormatted}</td>
            <td align="center">${isSameCons ? '' : (sc.consequenceCategory || '')}</td>
            <td align="center"><b>${isSameCons ? '' : (sc.inherentRiskS || '')}</b></td>
            <td align="center"><b>${isSameCons ? '' : (sc.inherentRiskL || '')}</b></td>
            <td align="center" style="background-color: ${irColor}; font-weight: bold; color: ${irColor !== 'transparent' ? '#000' : 'inherit'}">${isSameCons ? '' : (sc.inherentRiskRR || '')}</td>
            <td>${formatWithNumber(safeNum, sc.presentProtection)}</td>
            <td align="center"><b>${sc.mitigatedRiskS || ''}</b></td>
            <td align="center"><b>${sc.mitigatedRiskL || ''}</b></td>
            <td align="center" style="background-color: ${mrColor}; font-weight: bold; color: ${mrColor !== 'transparent' ? '#000' : 'inherit'}">${sc.mitigatedRiskRR || ''}</td>
            <td>${sc.additionalProtection || ''}</td>
            <td align="center"><b>${sc.residualRiskS || ''}</b></td>
            <td align="center"><b>${sc.residualRiskL || ''}</b></td>
            <td align="center" style="background-color: ${rrColor}; font-weight: bold; color: ${rrColor !== 'transparent' ? '#000' : 'inherit'}">${sc.residualRiskRR || ''}</td>
            <td>${sc.status || ''}</td>
          </tr>
        `;
      });

      // Recommendations Section in Excel
      const recs = (data.scenarios || []).filter(s => s.additionalProtection && s.additionalProtection.trim() !== '');
      tableHtml += `
            </tbody>
          </table>

          <table border="1">
            <thead>
              <tr><th colspan="6" class="section-header">5. RECOMMENDATIONS SUMMARY</th></tr>
              <tr><th>#</th><th>RECOMMENDATION STATEMENT</th><th>NODE</th><th>DEVIATION</th><th>CAUSE</th><th>CONSEQUENCE</th></tr>
            </thead>
            <tbody>
      `;

      recs.forEach((r, rIdx) => {
        tableHtml += `
          <tr>
            <td align="center"><b>${r.recommendationNo || `R${rIdx + 1}`}</b></td>
            <td>${r.additionalProtection}</td>
            <td>${r.nodeId?.description || ''}</td>
            <td>${r.deviationId?.deviationAuto || ''}</td>
            <td>${r.causeId?.description || ''}</td>
            <td>${r.consequencesImmediate || ''}</td>
          </tr>
        `;
      });

      tableHtml += `</tbody></table></body></html>`;

      const blob = new Blob([tableHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `Full_Study_${(study.studyName || 'PHA').replace(/[^a-zA-Z0-9_-]/g, '_')}.xls`;
      link.click();
    } catch (err) {
      console.error(err);
      alert('Error generating full export: ' + err.message);
    }
  };

  return (
    <StudyLayout activeTab="overview" onBack={onBack} onNavigate={onNavigate} theme={theme} toggleTheme={toggleTheme}>
      <div className="overview-container">
        <div className="content-header">
          <h2>STUDY OVERVIEW</h2>
          <div className="export-buttons">
            <button className="theme-toggle" onClick={toggleTheme} style={{ padding: '10px 20px', borderRadius: '20px', fontSize: '11px', fontWeight: '800', cursor: 'pointer', backgroundColor: 'var(--bg-paper)', color: 'var(--text-primary)', border: '1px solid var(--divider)' }}>
              {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
            </button>
            {canEdit && (
              <button 
                className="btn-export save" 
                onClick={handleSave} 
                disabled={isSaving}
                style={{
                  backgroundColor: isSaving ? '#94a3b8' : '#0ea5e9',
                  cursor: isSaving ? 'wait' : 'pointer'
                }}
              >
                {isSaving ? 'SAVING...' : 'SAVE CHANGES'}
              </button>
            )}
            <button className="btn-export csv" onClick={handleExportCSV}>EXPORT CSV</button>
            <button className="btn-export json" onClick={handleFullExport}>FULL EXPORT</button>
          </div>
        </div>

        <div className="study-details-card">


          <div className="detail-row">
            <span className="detail-label">STUDY NAME</span>
            <input data-gramm="false" spellCheck={true} 
              type="text" 
              name="studyName" 
              className="detail-value-input" 
              value={formData.studyName} 
              onChange={handleInputChange} 
              disabled={!canEdit}
              placeholder="Study Name"
            />
          </div>
          <div className="detail-row">
            <span className="detail-label">PROJECT NAME</span>
            <input data-gramm="false" spellCheck={true} 
              type="text" 
              name="projectName" 
              className="detail-value-input" 
              value={formData.projectName} 
              onChange={handleInputChange} 
              disabled={!canEdit}
              placeholder="Project Name"
            />
          </div>
          <div className="detail-row">
            <span className="detail-label">CLIENT NAME</span>
            <input data-gramm="false" spellCheck={true} 
              type="text" 
              name="clientName" 
              className="detail-value-input" 
              value={formData.clientName} 
              onChange={handleInputChange} 
              disabled={!canEdit}
              placeholder="Client Name"
            />
          </div>
          <div className="detail-row">
            <span className="detail-label">FACILITATOR</span>
            <input data-gramm="false" spellCheck={true} 
              type="text" 
              name="facilitator" 
              className="detail-value-input" 
              value={formData.facilitator} 
              onChange={handleInputChange} 
              disabled={!canEdit}
              placeholder="Facilitator"
            />
          </div>
          <div className="detail-row">
            <span className="detail-label">SITE / LOCATION</span>
            <input data-gramm="false" spellCheck={true} 
              type="text" 
              name="siteLocation" 
              className="detail-value-input" 
              value={formData.siteLocation} 
              onChange={handleInputChange} 
              disabled={!canEdit}
              placeholder="Site / Location"
            />
          </div>
          <div className="detail-row">
            <span className="detail-label">PLANT / UNIT</span>
            <input data-gramm="false" spellCheck={true} 
              type="text" 
              name="plantUnit" 
              className="detail-value-input" 
              value={formData.plantUnit} 
              onChange={handleInputChange} 
              disabled={!canEdit}
              placeholder="Plant / Unit"
            />
          </div>
          <div className="detail-row">
            <span className="detail-label">BUSINESS UNIT</span>
            <input data-gramm="false" spellCheck={true} 
              type="text" 
              name="businessUnit" 
              className="detail-value-input" 
              value={formData.businessUnit} 
              onChange={handleInputChange} 
              disabled={!canEdit}
              placeholder="Business Unit"
            />
          </div>
        </div>

        <div className="stats-row">
          <div 
            className="stat-card clickable" 
            onClick={() => onNavigate && onNavigate('nodes-registry')}
            title="Click to view Nodes Registry"
          >
            <div className="stat-icon nodes-icon">📋</div>
            <div className="stat-info">
              <span className="stat-value">{loadingStats ? '—' : stats.totalNodes}</span>
              <span className="stat-label">TOTAL NODES</span>
            </div>
          </div>
          <div 
            className="stat-card clickable" 
            onClick={() => onNavigate && onNavigate('pha-worksheets')}
            title="Click to view PHA Worksheet Scenarios"
          >
            <div className="stat-icon scenarios-icon">⚡</div>
            <div className="stat-info">
              <span className="stat-value">{loadingStats ? '—' : stats.totalScenarios}</span>
              <span className="stat-label">TOTAL SCENARIOS</span>
            </div>
          </div>
          <div 
            className="stat-card clickable" 
            onClick={() => onNavigate && onNavigate('recommendations')}
            title="Click to view Recommendations Registry"
          >
            <div className="stat-icon recs-icon">🎯</div>
            <div className="stat-info">
              <span className="stat-value">{loadingStats ? '—' : stats.totalRecommendations}</span>
              <span className="stat-label">RECOMMENDATIONS</span>
            </div>
          </div>
          <div 
            className="stat-card clickable" 
            onClick={() => onNavigate && onNavigate('documents')}
            title="Click to view Drawings / Documents"
          >
            <div className="stat-icon drawings-icon">📐</div>
            <div className="stat-info">
              <span className="stat-value">{loadingStats ? '—' : stats.totalDrawings}</span>
              <span className="stat-label">DRAWINGS</span>
            </div>
          </div>
        </div>
      </div>
    </StudyLayout>
  );
};

export default StudyOverview;
