import React, { useState, useEffect, useMemo, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import { getApiUrl, safeFetchJson } from '../utils/apiConfig';
import { buildHazopReportHtml, getDefaultReportTexts } from '../utils/hazopReportHtmlBuilder';
import { generateHazopReportDocx } from '../utils/hazopReportDocxBuilder';
import { renderAllMarkedPdfPids } from '../utils/pdfPageRenderer';
import './HazopReportBuilder.css';

const API_BASE = getApiUrl();

const AutoResizeTextarea = ({ value, onChange, placeholder, disabled, minHeight = 54 }) => {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = Math.max(minHeight, ref.current.scrollHeight) + 'px';
    }
  }, [value, minHeight]);

  return (
    <textarea
      ref={ref}
      value={value || ''}
      disabled={disabled}
      placeholder={placeholder}
      rows={1}
      onChange={(e) => {
        if (onChange) onChange(e);
        e.target.style.height = 'auto';
        e.target.style.height = Math.max(minHeight, e.target.scrollHeight) + 'px';
      }}
      style={{
        minHeight: `${minHeight}px`,
        resize: 'vertical',
        overflow: 'hidden'
      }}
    />
  );
};

const DEFAULT_SECTIONS = {
  cover: true,
  disclaimer: true,
  docControl: true,
  toc: true,
  abbreviations: true,
  executiveSummary: true,
  introduction: true,
  objective: true,
  scope: true,
  methodology: true,
  teamAndWorkshop: true,
  plantDescription: true,
  conclusions: true,
  references: true,
  att01: true,
  att02: true,
  att03: true,
  att04: true,
  att05: true,
  att06: true,
  att07: true,
  att08: true,
  att09: true,
  att10: true,
  att11: true
};

const SECTION_LABELS = [
  { key: 'cover', label: 'Cover Page' },
  { key: 'disclaimer', label: 'Confidentiality & Legal Disclaimer' },
  { key: 'docControl', label: 'Document Control Sheet' },
  { key: 'toc', label: 'Table of Contents & Lists' },
  { key: 'abbreviations', label: 'Abbreviations' },
  { key: 'executiveSummary', label: 'Executive Summary & Table 1' },
  { key: 'introduction', label: '1. Introduction' },
  { key: 'objective', label: '2. Objective of Study' },
  { key: 'scope', label: '3. Scope of Study' },
  { key: 'methodology', label: '4. Methodology, Flowchart & 5×5 Matrix' },
  { key: 'teamAndWorkshop', label: '5. Team & Workshop Details' },
  { key: 'plantDescription', label: '6. Plant Description & Node List' },
  { key: 'conclusions', label: '7. Conclusions & Recommendations' },
  { key: 'references', label: 'References & End Page' },
  { key: 'att01', label: 'Attachment 01 – Study Team Members' },
  { key: 'att02', label: 'Attachment 02 – Team Attendance Record' },
  { key: 'att03', label: 'Attachment 03 – Drawing & Ref Docs' },
  { key: 'att04', label: 'Attachment 04 – Node List' },
  { key: 'att05', label: 'Attachment 05 – HAZOP Worksheet' },
  { key: 'att06', label: 'Attachment 06 – Recommendations' },
  { key: 'att07', label: 'Attachment 07 – Risk Matrix' },
  { key: 'att08', label: 'Attachment 08 – HAZOP Flowchart' },
  { key: 'att09', label: 'Attachment 09 – Attendance Sheet' },
  { key: 'att10', label: 'Attachment 10 – Node Marked P&IDs' },
  { key: 'att11', label: 'Attachment 11 – MOM' }
];

const ATTACHMENT_ITEMS = [
  { key: 'att01', label: 'Attachment 01 – Study Team Members' },
  { key: 'att02', label: 'Attachment 02 – Team Attendance Record' },
  { key: 'att03', label: 'Attachment 03 – Drawing & Ref Docs' },
  { key: 'att04', label: 'Attachment 04 – Node List' },
  { key: 'att05', label: 'Attachment 05 – HAZOP Worksheet' },
  { key: 'att06', label: 'Attachment 06 – Recommendations' },
  { key: 'att07', label: 'Attachment 07 – Risk Matrix' },
  { key: 'att08', label: 'Attachment 08 – HAZOP Flowchart' },
  { key: 'att09', label: 'Attachment 09 – Attendance Sheet' },
  { key: 'att10', label: 'Attachment 10 – Node Marked P&IDs' },
  { key: 'att11', label: 'Attachment 11 – MOM' }
];

const HazopReportBuilder = ({ study, onBack, onNavigate, theme, toggleTheme, canEdit, onUpdate }) => {
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [sections, setSections] = useState(DEFAULT_SECTIONS);
  const [previewMode, setPreviewMode] = useState('main'); // 'main' | 'full' | 'att01'..'att11'
  const [att10PdfUrl, setAtt10PdfUrl] = useState('');
  const [att10Loading, setAtt10Loading] = useState(false);
  const [renderedPidPages, setRenderedPidPages] = useState({});
  const [exportingDocx, setExportingDocx] = useState(false);

  // Editable form synced with Study + reportConfig
  const [form, setForm] = useState({
    clientName: '',
    siteLocation: '',
    scope: '',
    objective: '',
    executiveSummary: '',
    documentNo: '',
    revisionNo: 'Rev. 00',
    documentStatus: 'Draft HAZOP Report',
    reportDate: '',
    preparedBy: '',
    reviewedBy: '',
    approvedBy: '',
    reasonForIssue: 'Issued for Client Review',
    clientIntro: '',
    perpetualIntro: '',
    studyBackground: '',
    reportPurpose: '',
    processDescription: '',
    conclusionsText: '',
    referencesText: '',
    disclaimerText: '',
    workshopVenue: '',
    systemsCovered: '',
    softwareUsed: 'PS-MagnaShield',
    copyrightText: 'Copyright © Perpetual Solutions 2026-27'
  });

  const fetchReportData = async () => {
    if (!study?._id) return;
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/studies/${study._id}/report-data`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setReportData(data);
        const s = data.study || {};
        const cfg = s.reportConfig || {};
        const defaults = getDefaultReportTexts(data);
        setForm({
          clientName: s.clientName || '',
          siteLocation: s.siteLocation || '',
          scope: (s.scope && s.scope.trim()) ? s.scope : defaults.scope,
          objective: (s.objective && s.objective.trim()) ? s.objective : defaults.objective,
          executiveSummary: (s.executiveSummary && s.executiveSummary.trim()) ? s.executiveSummary : defaults.executiveSummary,
          documentNo: cfg.documentNo || `PS/${s.phaType || 'HAZOP'}/${new Date().getFullYear()}`,
          revisionNo: cfg.revisionNo || 'Rev. 00',
          documentStatus: cfg.documentStatus || 'Draft HAZOP Report',
          reportDate: cfg.reportDate || new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
          preparedBy: cfg.preparedBy || s.studyCoordinator || '',
          reviewedBy: cfg.reviewedBy || s.facilitator || '',
          approvedBy: cfg.approvedBy || '',
          reasonForIssue: cfg.reasonForIssue || 'Issued for Client Review',
          clientIntro: (cfg.clientIntro && cfg.clientIntro.trim()) ? cfg.clientIntro : defaults.clientIntro,
          perpetualIntro: (cfg.perpetualIntro && cfg.perpetualIntro.trim()) ? cfg.perpetualIntro : defaults.perpetualIntro,
          studyBackground: (cfg.studyBackground && cfg.studyBackground.trim()) ? cfg.studyBackground : defaults.studyBackground,
          reportPurpose: (cfg.reportPurpose && cfg.reportPurpose.trim()) ? cfg.reportPurpose : defaults.reportPurpose,
          processDescription: (cfg.processDescription && cfg.processDescription.trim()) ? cfg.processDescription : defaults.processDescription,
          conclusionsText: (cfg.conclusionsText && cfg.conclusionsText.trim()) ? cfg.conclusionsText : defaults.conclusionsText,
          referencesText: (cfg.referencesText && cfg.referencesText.trim()) ? cfg.referencesText : defaults.referencesText,
          disclaimerText: (cfg.disclaimerText && cfg.disclaimerText.trim()) ? cfg.disclaimerText : defaults.disclaimerText,
          workshopVenue: cfg.workshopVenue || s.facility || '',
          systemsCovered: cfg.systemsCovered || s.studyName || '',
          softwareUsed: cfg.softwareUsed || 'PS-MagnaShield',
          copyrightText: cfg.copyrightText || `Copyright © Perpetual Solutions ${new Date().getFullYear()}`
        });
      }
    } catch (err) {
      console.error('Failed to fetch report data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReportData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study?._id]);

  // Pre-render uploaded PDF P&ID pages into PNGs for inline display & printing
  useEffect(() => {
    let cancelled = false;
    const pids = reportData?.nodeMarkedPids || [];
    if (pids.length === 0) {
      setRenderedPidPages({});
      return;
    }
    renderAllMarkedPdfPids(pids, API_BASE || window.location.origin).then((map) => {
      if (!cancelled) setRenderedPidPages(map);
    });
    return () => {
      cancelled = true;
    };
  }, [reportData?.nodeMarkedPids]);

  const handleFieldChange = (key, val) => {
    setForm(prev => ({ ...prev, [key]: val }));
  };

  const handleClientLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !study?._id) return;
    setUploadingLogo(true);
    setStatusMsg('');
    try {
      const token = localStorage.getItem('token');
      const fd = new FormData();
      fd.append('logo', file);
      const data = await safeFetchJson(`${API_BASE}/api/studies/${study._id}/client-logo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd
      });
      setReportData(prev => prev ? {
        ...prev,
        study: { ...prev.study, clientLogoPath: data.clientLogoPath }
      } : prev);
      if (onUpdate && data.study) onUpdate(data.study);
      setStatusMsg('Client logo uploaded and applied to Top-Right header.');
    } catch (err) {
      setStatusMsg(`Logo upload error: ${err.message}`);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!study?._id) return;
    setSaving(true);
    setStatusMsg('');
    try {
      const token = localStorage.getItem('token');
      const payload = {
        clientName: form.clientName,
        siteLocation: form.siteLocation,
        scope: form.scope,
        objective: form.objective,
        executiveSummary: form.executiveSummary,
        reportConfig: {
          documentNo: form.documentNo,
          revisionNo: form.revisionNo,
          documentStatus: form.documentStatus,
          reportDate: form.reportDate,
          preparedBy: form.preparedBy,
          reviewedBy: form.reviewedBy,
          approvedBy: form.approvedBy,
          reasonForIssue: form.reasonForIssue,
          clientIntro: form.clientIntro,
          perpetualIntro: form.perpetualIntro,
          studyBackground: form.studyBackground,
          reportPurpose: form.reportPurpose,
          processDescription: form.processDescription,
          conclusionsText: form.conclusionsText,
          referencesText: form.referencesText,
          disclaimerText: form.disclaimerText,
          workshopVenue: form.workshopVenue,
          systemsCovered: form.systemsCovered,
          softwareUsed: form.softwareUsed,
          copyrightText: form.copyrightText
        }
      };

      const updated = await safeFetchJson(`${API_BASE}/api/studies/${study._id}/report-config`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      if (onUpdate) onUpdate(updated);
      setStatusMsg('Report configuration saved to study.');
    } catch (err) {
      setStatusMsg(`Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  // Live merged reportData reflecting unsaved form edits immediately in preview
  const liveReportData = useMemo(() => {
    if (!reportData) return null;
    return {
      ...reportData,
      study: {
        ...reportData.study,
        clientName: form.clientName,
        siteLocation: form.siteLocation,
        scope: form.scope,
        objective: form.objective,
        executiveSummary: form.executiveSummary,
        reportConfig: {
          documentNo: form.documentNo,
          revisionNo: form.revisionNo,
          documentStatus: form.documentStatus,
          reportDate: form.reportDate,
          preparedBy: form.preparedBy,
          reviewedBy: form.reviewedBy,
          approvedBy: form.approvedBy,
          reasonForIssue: form.reasonForIssue,
          clientIntro: form.clientIntro,
          perpetualIntro: form.perpetualIntro,
          studyBackground: form.studyBackground,
          reportPurpose: form.reportPurpose,
          processDescription: form.processDescription,
          conclusionsText: form.conclusionsText,
          referencesText: form.referencesText,
          disclaimerText: form.disclaimerText,
          workshopVenue: form.workshopVenue,
          systemsCovered: form.systemsCovered,
          softwareUsed: form.softwareUsed,
          copyrightText: form.copyrightText
        }
      }
    };
  }, [reportData, form]);

  const reportHtml = useMemo(() => {
    if (!liveReportData) return '';
    return buildHazopReportHtml(liveReportData, {
      sections,
      mode: previewMode,
      frontendOrigin: window.location.origin,
      backendOrigin: API_BASE || window.location.origin,
      renderedPidPages
    });
  }, [liveReportData, sections, previewMode, renderedPidPages]);

  const openPrintWindow = (htmlContent) => {
    if (!htmlContent) return;
    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('Please allow pop-ups to print or save the PDF.');
      return;
    }
    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
    setTimeout(() => {
      printWin.focus();
      printWin.print();
    }, 600);
  };

  const fetchAttachment10PdfUrl = async () => {
    if (!study?._id) return null;
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_BASE}/api/studies/${study._id}/attachment-10-pdf`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const errText = await res.text();
      let msg = 'No Node Marked P&IDs uploaded yet.';
      try {
        const parsed = JSON.parse(errText);
        if (parsed.message) msg = parsed.message;
      } catch (e) {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  };

  useEffect(() => {
    let cancelled = false;
    let createdUrl = '';
    if (previewMode === 'att10' && (reportData?.nodeMarkedPids?.length || 0) > 0) {
      setAtt10Loading(true);
      fetchAttachment10PdfUrl()
        .then((url) => {
          if (cancelled) {
            if (url) URL.revokeObjectURL(url);
            return;
          }
          createdUrl = url;
          setAtt10PdfUrl(url || '');
        })
        .catch(() => {
          if (!cancelled) setAtt10PdfUrl('');
        })
        .finally(() => {
          if (!cancelled) setAtt10Loading(false);
        });
    } else {
      setAtt10PdfUrl('');
    }
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMode, study?._id, reportData?.nodeMarkedPids?.length]);

  const handlePrintMode = async (modeOverride) => {
    if (!liveReportData) return;
    if (modeOverride === 'att10') {
      try {
        setStatusMsg('Compiling full-page Node Marked P&IDs PDF...');
        const blobUrl = att10PdfUrl || (await fetchAttachment10PdfUrl());
        if (!blobUrl) return;
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${(study.studyName || 'HAZOP').replace(/[^\w-]+/g, '_')}_Attachment_10_Node_Marked_PIDs.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.open(blobUrl, '_blank');
        setStatusMsg('Attachment 10 PDF compiled and opened.');
      } catch (err) {
        setStatusMsg(`Attachment 10: ${err.message}`);
        alert(err.message);
      }
      return;
    }

    const html = buildHazopReportHtml(liveReportData, {
      sections,
      mode: modeOverride,
      frontendOrigin: window.location.origin,
      backendOrigin: API_BASE || window.location.origin,
      renderedPidPages
    });
    openPrintWindow(html);
  };

  const handleDownloadDocx = async (modeOverride) => {
    if (!liveReportData) return;
    setExportingDocx(true);
    setStatusMsg('Generating editable Word (.docx) document...');
    try {
      const blob = await generateHazopReportDocx(liveReportData, {
        sections,
        mode: modeOverride,
        frontendOrigin: window.location.origin,
        backendOrigin: API_BASE || window.location.origin,
        renderedPidPages
      });
      const safeName = (study.studyName || 'HAZOP').replace(/[^\w-]+/g, '_');
      const suffix =
        modeOverride === 'main'
          ? 'Main_Report'
          : modeOverride === 'full'
            ? 'Full_Report_With_Attachments'
            : modeOverride.toUpperCase();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}_${suffix}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setStatusMsg(`Word document (${suffix}.docx) downloaded.`);
    } catch (err) {
      console.error('DOCX generation error:', err);
      setStatusMsg(`DOCX generation failed: ${err.message}`);
      alert(`DOCX generation failed: ${err.message}`);
    } finally {
      setExportingDocx(false);
    }
  };

  const toggleAllSections = (val) => {
    const next = {};
    Object.keys(DEFAULT_SECTIONS).forEach(k => { next[k] = val; });
    setSections(next);
  };

  if (!study) return null;

  const stats = reportData?.summaryStats || {};

  return (
    <StudyLayout
      activeTab="hazop-report"
      onBack={onBack}
      onNavigate={onNavigate}
      theme={theme}
      toggleTheme={toggleTheme}
    >
      <div className="report-builder-container">
        {/* Top Action Bar */}
        <div className="report-builder-header">
          <div className="report-builder-title">
            <h2>📑 HAZOP Report Generator</h2>
            <span className="report-badge">AUTO-GENERATED FROM STUDY DATA</span>
          </div>
          <div className="report-builder-actions">
            <button
              type="button"
              className="btn-rb-secondary"
              onClick={fetchReportData}
              disabled={loading}
            >
              🔄 Refresh Data
            </button>
            {canEdit && (
              <button
                type="button"
                className="btn-rb-secondary"
                onClick={handleSaveConfig}
                disabled={saving}
              >
                {saving ? 'Saving...' : '💾 Save Settings'}
              </button>
            )}
            <button
              type="button"
              className="btn-rb-secondary"
              onClick={() => handlePrintMode('main')}
              disabled={loading || !liveReportData}
              title="Generate Main Report PDF only (Cover to References)"
            >
              📄 Main Report PDF
            </button>
            <button
              type="button"
              className="btn-rb-primary"
              onClick={() => handlePrintMode(previewMode)}
              disabled={loading || !reportHtml}
              title="Print / Save current preview as PDF"
            >
              🖨️ Print Current PDF
            </button>
            <button
              type="button"
              className="btn-rb-docx"
              onClick={() => handleDownloadDocx('main')}
              disabled={loading || exportingDocx || !liveReportData}
              title="Download Main Report as editable Word (.docx)"
            >
              {exportingDocx ? 'Generating...' : '📝 Main (.docx)'}
            </button>
            <button
              type="button"
              className="btn-rb-docx"
              onClick={() => handleDownloadDocx(previewMode)}
              disabled={loading || exportingDocx || !liveReportData}
              title="Download current view as editable Word (.docx)"
            >
              {exportingDocx ? 'Generating...' : '📝 Current (.docx)'}
            </button>
          </div>
        </div>

        {statusMsg && <div className="report-status-banner">{statusMsg}</div>}

        <div className="report-builder-workspace">
          {/* Left Configuration Sidebar */}
          <div className="report-config-pane">
            {/* Logos Card */}
            <div className="rb-card">
              <h3>Header &amp; Cover Logos</h3>
              <div className="rb-logos-preview">
                <div className="rb-logo-slot">
                  <span>Top-Left (Perpetual)</span>
                  <img src="/perpetual-logo.png" alt="Perpetual Solutions" />
                </div>
                <div className="rb-logo-slot">
                  <span>Top-Right (Client Logo)</span>
                  {reportData?.study?.clientLogoPath ? (
                    <img src={`${API_BASE}${reportData.study.clientLogoPath}`} alt="Client Logo" />
                  ) : (
                    <div className="rb-logo-empty">No Client Logo</div>
                  )}
                </div>
              </div>
              {canEdit && (
                <label className="rb-upload-label">
                  <span>{uploadingLogo ? 'Uploading...' : '⬆ Upload / Change Client Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleClientLogoUpload}
                    disabled={uploadingLogo}
                    style={{ display: 'none' }}
                  />
                </label>
              )}
            </div>

            {/* Document Control & Metadata */}
            <div className="rb-card">
              <h3>Document Control &amp; Study Info</h3>
              <div className="rb-grid-2">
                <div>
                  <label>Client Name</label>
                  <input value={form.clientName} onChange={e => handleFieldChange('clientName', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Document No.</label>
                  <input value={form.documentNo} onChange={e => handleFieldChange('documentNo', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Revision No.</label>
                  <input value={form.revisionNo} onChange={e => handleFieldChange('revisionNo', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Report Date</label>
                  <input value={form.reportDate} onChange={e => handleFieldChange('reportDate', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Prepared By</label>
                  <input value={form.preparedBy} onChange={e => handleFieldChange('preparedBy', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Reviewed By</label>
                  <input value={form.reviewedBy} onChange={e => handleFieldChange('reviewedBy', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Approved By</label>
                  <input value={form.approvedBy} onChange={e => handleFieldChange('approvedBy', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Document Status</label>
                  <input value={form.documentStatus} onChange={e => handleFieldChange('documentStatus', e.target.value)} disabled={!canEdit} />
                </div>
              </div>
              <label style={{ marginTop: '8px' }}>Site Location</label>
              <input value={form.siteLocation} onChange={e => handleFieldChange('siteLocation', e.target.value)} disabled={!canEdit} />
              <label style={{ marginTop: '8px' }}>Workshop Venue</label>
              <input value={form.workshopVenue} onChange={e => handleFieldChange('workshopVenue', e.target.value)} disabled={!canEdit} />
              <div className="rb-grid-2" style={{ marginTop: '8px' }}>
                <div>
                  <label>Systems Covered</label>
                  <input value={form.systemsCovered} onChange={e => handleFieldChange('systemsCovered', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Reason for Issue</label>
                  <input value={form.reasonForIssue} onChange={e => handleFieldChange('reasonForIssue', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Software Used</label>
                  <input value={form.softwareUsed} onChange={e => handleFieldChange('softwareUsed', e.target.value)} disabled={!canEdit} />
                </div>
                <div>
                  <label>Footer Copyright</label>
                  <input value={form.copyrightText} onChange={e => handleFieldChange('copyrightText', e.target.value)} disabled={!canEdit} />
                </div>
              </div>
            </div>

            {/* Dynamic Narrative Fields */}
            <div className="rb-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <h3 style={{ margin: 0 }}>Dynamic Report Text Sections</h3>
                {canEdit && reportData && (
                  <button
                    type="button"
                    className="rb-mini-btn"
                    onClick={() => {
                      const defaults = getDefaultReportTexts({
                        ...reportData,
                        study: { ...reportData.study, clientName: form.clientName, siteLocation: form.siteLocation }
                      });
                      setForm(prev => ({ ...prev, ...defaults }));
                    }}
                    title="Reset paragraph text fields to standard defaults"
                  >
                    ↺ Reset Defaults
                  </button>
                )}
              </div>
              <label>Executive Summary</label>
              <AutoResizeTextarea value={form.executiveSummary} onChange={e => handleFieldChange('executiveSummary', e.target.value)} placeholder="Auto-generated if left blank..." disabled={!canEdit} />
              <label>1.1 About Client</label>
              <AutoResizeTextarea value={form.clientIntro} onChange={e => handleFieldChange('clientIntro', e.target.value)} placeholder="Auto-generated if left blank..." disabled={!canEdit} />
              <label>1.2 About Perpetual Solutions</label>
              <AutoResizeTextarea value={form.perpetualIntro} onChange={e => handleFieldChange('perpetualIntro', e.target.value)} placeholder="Default Perpetual Solutions profile used if blank..." disabled={!canEdit} />
              <label>1.3 Background of Study</label>
              <AutoResizeTextarea value={form.studyBackground} onChange={e => handleFieldChange('studyBackground', e.target.value)} placeholder="Default background used if blank..." disabled={!canEdit} />
              <label>1.4 Purpose of Report</label>
              <AutoResizeTextarea value={form.reportPurpose} onChange={e => handleFieldChange('reportPurpose', e.target.value)} placeholder="Default purpose used if blank..." disabled={!canEdit} />
              <label>2. Objective of Study</label>
              <AutoResizeTextarea value={form.objective} onChange={e => handleFieldChange('objective', e.target.value)} placeholder="Auto-generated if left blank..." disabled={!canEdit} />
              <label>3. Scope of Study</label>
              <AutoResizeTextarea value={form.scope} onChange={e => handleFieldChange('scope', e.target.value)} placeholder="Auto-generated if left blank..." disabled={!canEdit} />
              <label>6. Plant / Process Description</label>
              <AutoResizeTextarea value={form.processDescription} onChange={e => handleFieldChange('processDescription', e.target.value)} placeholder="Describe reaction, utilities, and systems covered..." disabled={!canEdit} />
              <label>7. Conclusions Summary</label>
              <AutoResizeTextarea value={form.conclusionsText} onChange={e => handleFieldChange('conclusionsText', e.target.value)} placeholder="Default conclusions summary used if blank..." disabled={!canEdit} />
              <label>References (one per line)</label>
              <AutoResizeTextarea value={form.referencesText} onChange={e => handleFieldChange('referencesText', e.target.value)} placeholder="One reference per line (defaults to IEC 61882, CCPS, P&IDs, Risk Matrix)..." disabled={!canEdit} />
              <label>Confidentiality &amp; Legal Disclaimer</label>
              <AutoResizeTextarea value={form.disclaimerText} onChange={e => handleFieldChange('disclaimerText', e.target.value)} placeholder="Default Perpetual Solutions disclaimer used if blank..." disabled={!canEdit} />
            </div>

            {/* Separate Attachments Generator */}
            <div className="rb-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <h3 style={{ margin: 0 }}>Separate Attachments (Individual PDFs)</h3>
              </div>
              <div className="rb-mode-pills">
                <button
                  type="button"
                  className={`rb-mode-pill ${previewMode === 'main' ? 'active' : ''}`}
                  onClick={() => setPreviewMode('main')}
                >
                  📄 Main Report
                </button>
                <button
                  type="button"
                  className={`rb-mode-pill ${previewMode === 'full' ? 'active' : ''}`}
                  onClick={() => setPreviewMode('full')}
                >
                  📚 Combined All
                </button>
              </div>
              <div className="rb-att-list">
                {ATTACHMENT_ITEMS.map(att => (
                  <div key={att.key} className={`rb-att-row ${previewMode === att.key ? 'active' : ''}`}>
                    <span className="rb-att-name" title={att.label}>{att.label}</span>
                    <div className="rb-att-btns">
                      <button
                        type="button"
                        className="rb-mini-btn"
                        onClick={() => setPreviewMode(att.key)}
                        title="Preview this attachment"
                      >
                        👁
                      </button>
                      <button
                        type="button"
                        className="rb-mini-btn primary"
                        onClick={() => handlePrintMode(att.key)}
                        title="Generate & Print/Save this attachment separately as PDF"
                      >
                        🖨️ PDF
                      </button>
                      <button
                        type="button"
                        className="rb-mini-btn docx"
                        disabled={exportingDocx}
                        onClick={() => handleDownloadDocx(att.key)}
                        title="Download this attachment separately as Word (.docx)"
                      >
                        📝 .docx
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sections & Attachments Toggles */}
            <div className="rb-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0 }}>Include Sections &amp; Attachments</h3>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button type="button" className="rb-mini-btn" onClick={() => toggleAllSections(true)}>All</button>
                  <button type="button" className="rb-mini-btn" onClick={() => toggleAllSections(false)}>None</button>
                </div>
              </div>
              <div className="rb-checklist">
                {SECTION_LABELS.map(item => (
                  <label key={item.key} className="rb-check-item">
                    <input
                      type="checkbox"
                      checked={!!sections[item.key]}
                      onChange={() => setSections(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Right Live Preview Pane */}
          <div className="report-preview-pane">
            <div className="rb-stats-strip">
              <span><strong>{stats.totalNodes || 0}</strong> Nodes</span>
              <span><strong>{stats.totalDeviations || 0}</strong> Deviations</span>
              <span><strong>{stats.totalScenarios || 0}</strong> Scenarios</span>
              <span><strong>{stats.totalRecommendations || 0}</strong> Recommendations</span>
              <span><strong>{reportData?.teamMembers?.length || 0}</strong> Team</span>
              <span><strong>{reportData?.nodeMarkedPids?.length || 0}</strong> Marked P&amp;IDs</span>
            </div>

            {loading || (previewMode === 'att10' && att10Loading) ? (
              <div className="rb-preview-loading">
                {previewMode === 'att10' ? 'Compiling full-page Node Marked P&IDs PDF...' : 'Compiling report data from study...'}
              </div>
            ) : previewMode === 'att10' && att10PdfUrl ? (
              <iframe
                title="Attachment 10 Full-Page P&IDs PDF"
                src={att10PdfUrl}
                className="rb-preview-iframe"
              />
            ) : (
              <iframe
                title="HAZOP Report Live Preview"
                srcDoc={reportHtml}
                className="rb-preview-iframe"
              />
            )}
          </div>
        </div>
      </div>
    </StudyLayout>
  );
};

export default HazopReportBuilder;
