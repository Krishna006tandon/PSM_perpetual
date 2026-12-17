import React, { useState, useEffect, useRef } from 'react';
import StudyLayout from '../components/StudyLayout';
import BowTieTheoryView from '../components/BowTieTheoryView';
import cytoscape from 'cytoscape';
import { exportBowTieExcel } from '../utils/bowtieExcelExport';
import { buildBowTieNumberMaps } from '../utils/bowtieNumbering';
import { getApiUrl } from '../utils/apiConfig';
import './BowTieAnalysis.css';

const API_BASE = `${getApiUrl()}/api`;

const BowTieAnalysis = ({ study, onBack, onNavigate, theme, toggleTheme, canEdit }) => {
  const [bowties, setBowties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedBowtie, setSelectedBowtie] = useState(null);
  const [graphData, setGraphData] = useState(null);
  const [viewMode, setViewMode] = useState('hub'); // 'hub', 'graph', 'cause-barriers', 'consequence-barriers', 'rm-recommendations'
  
  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');

  // New BowTie Modal
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [studyScenarios, setStudyScenarios] = useState([]);
  const [newBowtieData, setNewBowtieData] = useState({
    eventName: '',
    section: '',
    hazardDescription: '',
    riskRating: 6,
    scenarioId: ''
  });

  // Edit BowTie Event Modal
  const [isEditEventModalOpen, setIsEditEventModalOpen] = useState(false);
  const [editBowtieData, setEditBowtieData] = useState({
    _id: '',
    eventName: '',
    section: '',
    hazardDescription: '',
    riskRating: 6,
    riskOwnerName: ''
  });

  // Merge BowTie States
  const [selectedMergeIds, setSelectedMergeIds] = useState([]);
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);
  const [mergeMode, setMergeMode] = useState('bowties'); // 'bowties' | 'pha'
  const [selectedMergeScenarioIds, setSelectedMergeScenarioIds] = useState([]);
  const [mergeScenarioSearch, setMergeScenarioSearch] = useState('');
  const [mergeFormData, setMergeFormData] = useState({
    eventName: '',
    section: '',
    hazardDescription: '',
    riskRating: 6
  });
  const [isMerging, setIsMerging] = useState(false);

  // Selected Node in Cytoscape for Drawer
  const [selectedNodeData, setSelectedNodeData] = useState(null);

  // Barrier form state for Add/Edit
  const [barrierForm, setBarrierForm] = useState({
    event_name: '',
    barrier_type: 'cause',
    threat_or_consequence_name: '',
    pb: [''],
    pb_tag_no: [''],
    barrier_owner: [''],
    escalation_factor: '',
    escalation_control: '',
    escalation_control_owner: '',
    available_new: 'Available',
    type: 'Engg',
    c: 3,
    p: 2,
    r: 6,
    recommendation: '',
    c_rec: 2,
    p_rec: 1,
    r_rec: 2
  });
  const [isBarrierModalOpen, setIsBarrierModalOpen] = useState(false);
  const [editingBarrierId, setEditingBarrierId] = useState(null);

  // Recommendations table state
  const [recommendationsList, setRecommendationsList] = useState([]);

  // Barrier Health Check table state
  const [healthCheckList, setHealthCheckList] = useState([]);

  // Theory & Methodology Banner state (expanded by default in Hub)
  const [isTheoryBannerExpanded, setIsTheoryBannerExpanded] = useState(true);

  // Cytoscape ref
  const cyRef = useRef(null);
  const cyInstance = useRef(null);

  // Fetch all bowties for this study
  const fetchBowties = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/study/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setBowties(data);
        const focusKey = localStorage.getItem('bowtie_focus_consequence_group');
        if (focusKey) {
          localStorage.removeItem('bowtie_focus_consequence_group');
          const matched = data.find(
            bt => bt.consequenceGroupId === focusKey ||
                  (bt.scenarioId && (bt.scenarioId._id === focusKey || bt.scenarioId === focusKey))
          );
          if (matched) {
            loadBowtieDetail(matched._id, 'graph');
          }
        }
      }
    } catch (err) {
      console.error('Error fetching bowties:', err);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  // Fetch scenarios for prefilling
  const fetchScenarios = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/scenarios/${study._id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStudyScenarios(data);
      }
    } catch (err) {
      console.error('Error fetching study scenarios:', err);
    }
  };

  useEffect(() => {
    if (study?._id) {
      fetchBowties();
      fetchScenarios();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study?._id]);

  const buildHealthCheckRows = (bowtie) => {
    if (!bowtie) return [];
    const barriers = bowtie.barriers || [];
    const ordered = [
      ...barriers.filter(b => b.barrier_type === 'cause'),
      ...barriers.filter(b => b.barrier_type === 'consequence')
    ];
    const rows = [];
    ordered.forEach(b => {
      const elements = (b.pb && b.pb.length > 0) ? b.pb : [''];
      elements.forEach((desc, idx) => {
        const tag = (b.pb_tag_no && b.pb_tag_no[idx]) ? b.pb_tag_no[idx] : '';
        const owner = (b.barrier_owner && b.barrier_owner[idx]) ? b.barrier_owner[idx] : '';
        const saved = (b.health_checks && b.health_checks[idx]) ? b.health_checks[idx] : {};
        const proc = saved.procedure_available || '';
        const acct = saved.accountability_defined || '';
        const comp = saved.competency_defined || '';
        const assr = saved.assurance_defined || '';
        const checks = [proc, acct, comp, assr];
        let health = saved.health_status || '';
        if (checks.some(v => v === 'N')) health = 'BAD';
        else if (checks.some(v => v === 'Y')) health = 'Good';

        rows.push({
          barrierId: b._id,
          elementIndex: idx,
          barrier_description: desc || 'Barrier',
          barrier_tag_no: tag,
          barrier_owner: owner,
          preventive_mitigative: b.barrier_type === 'cause' ? 'Preventive' : 'Mitigative',
          threat_or_consequence_name: b.threat_or_consequence_name || '',
          frequency: saved.frequency || '12 Months',
          procedure_available: proc,
          accountability_defined: acct,
          competency_defined: comp,
          assurance_defined: assr,
          observations: saved.observations || '',
          health_status: health,
          audit_date: saved.audit_date || '',
          audit_status: saved.audit_status || 'Pending',
          post_audit_action: saved.post_audit_action || '',
          action_by: saved.action_by || '',
          target_completion: saved.target_completion || '',
          remark: saved.remark || ''
        });
      });
    });
    return rows;
  };

  // Fetch specific bowtie detail
  const loadBowtieDetail = async (id, targetView = 'graph') => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/detail/${id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const { bowtie, graphData } = await res.json();
        setSelectedBowtie(bowtie);
        setGraphData(graphData);
        setViewMode(targetView);

        // Prep recommendations
        const recs = (bowtie.barriers || [])
          .filter(b => b.recommendation && b.recommendation.trim() !== '')
          .map(b => ({
            barrierId: b._id,
            barrier_type: b.barrier_type,
            event_name: b.event_name || bowtie.eventName,
            recommendation: b.recommendation,
            action_by: b.action_by || '',
            target_completion: b.target_completion ? b.target_completion.split('T')[0] : '',
            status: b.status || 'Open',
            remark: b.remark || ''
          }));
        setRecommendationsList(recs);
        setHealthCheckList(buildHealthCheckRows(bowtie));
      }
    } catch (err) {
      console.error('Error loading bowtie detail:', err);
    }
  };

  // Cytoscape initialization and layout rendering
  useEffect(() => {
    if (viewMode === 'graph' && graphData && cyRef.current) {
      // Clean up previous instance
      if (cyInstance.current) {
        cyInstance.current.destroy();
      }

      const design = graphData;
      const RIGHT_X = 120;
      const START_Y = 140;
      const EF_Y_DELTA = 105;
      const ROW_GAP_Y = 46;

      const estimateNodeHeight = (text, charsPerLine = 20, minH = 74, lineH = 17, padY = 24) => {
        const words = String(text || '').trim().split(/\s+/).filter(Boolean);
        if (words.length === 0) return minH;
        let lines = 1;
        let lineLen = 0;
        words.forEach((w) => {
          const add = lineLen === 0 ? w.length : w.length + 1;
          if (lineLen + add <= charsPerLine) {
            lineLen += add;
          } else {
            lines += 1;
            lineLen = w.length;
          }
        });
        return Math.max(minH, padY + lines * lineH);
      };

      const causesArr = design.causes || [];
      const consArr = design.consequences || [];

      let maxCauseBarr = 0;
      causesArr.forEach(c => {
        if (c.barriers && c.barriers.length > maxCauseBarr) maxCauseBarr = c.barriers.length;
      });

      let maxConsBarr = 0;
      consArr.forEach(c => {
        if (c.barriers && c.barriers.length > maxConsBarr) maxConsBarr = c.barriers.length;
      });

      const causeWidth = 280 + (maxCauseBarr * 235);
      const consWidth = 280 + (maxConsBarr * 235);

      const CENTER_X = RIGHT_X + causeWidth;
      const LEFT_X = CENTER_X + consWidth;

      const computeBranchMetrics = (arr, prefix) => {
        return arr.map((branch, i) => {
          const branchNo = branch.uniqueNo || `${prefix}${i + 1}`;
          const endLabel = `[${branchNo}] ${branch.name}`;
          const endHeight = estimateNodeHeight(endLabel, 21, 76, 17, 26);
          let maxNodeH = endHeight;
          let hasEf = false;
          const barrierHeights = (branch.barriers || []).map((b, j) => {
            const bNo = b.uniqueNo || `${prefix === 'T' ? 'PB' : 'MB'}${i + 1}.${j + 1}`;
            const bLabel = `[${bNo}] ${b.description}`;
            const bh = estimateNodeHeight(bLabel, 19, 74, 16, 24);
            if (bh > maxNodeH) maxNodeH = bh;
            if (b.escalation_factor && b.escalation_factor.trim() !== '') hasEf = true;
            return bh;
          });
          const rowSpanH = maxNodeH + (hasEf ? EF_Y_DELTA + 40 : 0) + ROW_GAP_Y;
          return { endLabel, endHeight, barrierHeights, rowSpanH };
        });
      };

      const consMetrics = computeBranchMetrics(consArr, 'C');
      const causeMetrics = computeBranchMetrics(causesArr, 'T');

      const totalConsH = consMetrics.reduce((s, m) => s + m.rowSpanH, 0) || 190;
      const totalCauseH = causeMetrics.reduce((s, m) => s + m.rowSpanH, 0) || 190;
      const totalContentH = Math.max(totalConsH, totalCauseH, 200);
      const centerY = START_Y + totalContentH / 2;

      const computeYPositions = (metrics, totalH) => {
        let curY = centerY - totalH / 2;
        return metrics.map((m) => {
          const y = curY + m.rowSpanH / 2;
          curY += m.rowSpanH;
          return y;
        });
      };

      const consYPositions = computeYPositions(consMetrics, totalConsH);
      const causeYPositions = computeYPositions(causeMetrics, totalCauseH);

      const elements = [];

      // 1. Central Event Node
      elements.push({
        data: {
          id: "center",
          label: design.title || "Top Event",
          type: "event",
          raw: { title: design.title, section: design.section }
        },
        position: { x: CENTER_X, y: centerY }
      });

      // 2. Consequences (Right side)
      consArr.forEach((c, i) => {
        const y = consYPositions[i];
        const cid = `cons-${i}`;
        const consNo = c.uniqueNo || `C${i + 1}`;
        const m = consMetrics[i];
        elements.push({
          data: {
            id: cid,
            uniqueNo: consNo,
            label: m.endLabel,
            nodeHeight: m.endHeight,
            type: "consequence",
            raw: c
          },
          position: { x: LEFT_X, y: y }
        });

        let prevId = "center";
        const numBarr = (c.barriers || []).length;
        const startX = CENTER_X + 140;
        const endX = LEFT_X - 140;

        (c.barriers || []).forEach((b, j) => {
          const bid = `cons-${i}-bar-${j}`;
          const bx = startX + ((endX - startX) * (j + 1)) / (numBarr + 1);
          const mbNo = b.uniqueNo || `MB${i + 1}.${j + 1}`;

          elements.push({
            data: {
              id: bid,
              uniqueNo: mbNo,
              label: `[${mbNo}] ${b.description}`,
              nodeHeight: m.barrierHeights[j] || 74,
              type: "barrier",
              severity: b.severity,
              raw: b
            },
            position: { x: bx, y: y }
          });

          elements.push({
            data: { id: `e-${prevId}-${bid}`, source: prevId, target: bid, type: "mainEdge" }
          });
          prevId = bid;

          if (b.escalation_factor && b.escalation_factor.trim() !== '') {
            const efid = `ef-${bid}`;
            const efLabel = `[EF-${mbNo}] ${b.escalation_factor}`;
            elements.push({
              data: {
                id: efid,
                uniqueNo: `EF-${mbNo}`,
                label: efLabel,
                nodeHeight: estimateNodeHeight(efLabel, 18, 60, 15, 20),
                type: "escalation",
                raw: { ...b, label: b.escalation_factor }
              },
              position: { x: bx, y: y + (m.barrierHeights[j] || 74) / 2 + EF_Y_DELTA / 2 + 12 }
            });
            elements.push({
              data: { id: `e-${bid}-${efid}`, source: bid, target: efid, type: "efEdge" }
            });
          }
        });

        elements.push({
          data: { id: `e-${prevId}-${cid}`, source: prevId, target: cid, type: "mainEdge" }
        });
      });

      // 3. Causes (Left side)
      causesArr.forEach((c, i) => {
        const y = causeYPositions[i];
        const cid = `cause-${i}`;
        const threatNo = c.uniqueNo || `T${i + 1}`;
        const m = causeMetrics[i];

        elements.push({
          data: {
            id: cid,
            uniqueNo: threatNo,
            label: m.endLabel,
            nodeHeight: m.endHeight,
            type: "cause",
            raw: c
          },
          position: { x: RIGHT_X, y: y }
        });

        let prevId = cid;
        const numBarr = (c.barriers || []).length;
        const startX = RIGHT_X + 140;
        const endX = CENTER_X - 140;

        (c.barriers || []).forEach((b, j) => {
          const bid = `cause-${i}-bar-${j}`;
          const bx = startX + ((endX - startX) * (j + 1)) / (numBarr + 1);
          const pbNo = b.uniqueNo || `PB${i + 1}.${j + 1}`;

          elements.push({
            data: {
              id: bid,
              uniqueNo: pbNo,
              label: `[${pbNo}] ${b.description}`,
              nodeHeight: m.barrierHeights[j] || 74,
              type: "barrier",
              severity: b.severity,
              raw: b
            },
            position: { x: bx, y: y }
          });

          elements.push({
            data: { id: `e-${prevId}-${bid}`, source: prevId, target: bid, type: "mainEdge" }
          });
          prevId = bid;

          if (b.escalation_factor && b.escalation_factor.trim() !== '') {
            const efid = `ef-${bid}`;
            const efLabel = `[EF-${pbNo}] ${b.escalation_factor}`;
            elements.push({
              data: {
                id: efid,
                uniqueNo: `EF-${pbNo}`,
                label: efLabel,
                nodeHeight: estimateNodeHeight(efLabel, 18, 60, 15, 20),
                type: "escalation",
                raw: { ...b, label: b.escalation_factor }
              },
              position: { x: bx, y: y + (m.barrierHeights[j] || 74) / 2 + EF_Y_DELTA / 2 + 12 }
            });
            elements.push({
              data: { id: `e-${bid}-${efid}`, source: bid, target: efid, type: "efEdge" }
            });
          }
        });

        elements.push({
          data: { id: `e-${prevId}-center`, source: prevId, target: "center", type: "mainEdge" }
        });
      });

      // Initialize Cytoscape
      const cy = cytoscape({
        container: cyRef.current,
        elements: elements,
        layout: { name: 'preset' },
        style: [
          {
            selector: 'node',
            style: {
              'font-family': 'Inter, system-ui, sans-serif',
              'text-halign': 'center',
              'text-valign': 'center',
              'font-weight': '600',
              'transition-property': 'background-color, transform, border-color',
              'transition-duration': '0.2s',
              'cursor': 'pointer'
            }
          },
          {
            selector: 'node:selected',
            style: {
              'border-width': 4,
              'border-color': '#0f172a'
            }
          },
          {
            selector: 'node[type="event"]',
            style: {
              label: 'data(label)',
              shape: 'ellipse',
              width: 175,
              height: 175,
              'background-fill': 'linear-gradient',
              'background-gradient-stop-colors': '#ef4444 #b91c1c',
              'background-gradient-direction': 'to-bottom-right',
              color: '#ffffff',
              'border-width': 4,
              'border-color': '#fca5a5',
              'font-size': 17,
              'font-weight': '700',
              'text-wrap': 'wrap',
              'text-max-width': 135
            }
          },
          {
            selector: 'node[type="cause"]',
            style: {
              label: 'data(label)',
              shape: 'round-rectangle',
              'background-fill': 'linear-gradient',
              'background-gradient-stop-colors': '#3b82f6 #1d4ed8',
              'background-gradient-direction': 'to-bottom-right',
              color: '#ffffff',
              'border-width': 2,
              'border-color': '#bfdbfe',
              width: 205,
              height: 'data(nodeHeight)',
              'font-size': 13.5,
              'text-wrap': 'wrap',
              'text-max-width': 175
            }
          },
          {
            selector: 'node[type="consequence"]',
            style: {
              label: 'data(label)',
              shape: 'round-rectangle',
              'background-fill': 'linear-gradient',
              'background-gradient-stop-colors': '#8b5cf6 #6d28d9',
              'background-gradient-direction': 'to-bottom-right',
              color: '#ffffff',
              'border-width': 2,
              'border-color': '#ddd6fe',
              width: 205,
              height: 'data(nodeHeight)',
              'font-size': 13.5,
              'text-wrap': 'wrap',
              'text-max-width': 175
            }
          },
          {
            selector: 'node[type="barrier"]',
            style: {
              label: 'data(label)',
              shape: 'round-rectangle',
              'background-color': '#ffffff',
              color: '#0f172a',
              width: 170,
              height: 'data(nodeHeight)',
              'font-size': 12.5,
              'text-wrap': 'wrap',
              'text-max-width': 148,
              'border-width': 3,
              'border-color': '#94a3b8'
            }
          },
          {
            selector: 'node[type="barrier"][severity="crit"]',
            style: { 'border-color': '#ef4444' }
          },
          {
            selector: 'node[type="barrier"][severity="high"]',
            style: { 'border-color': '#f97316' }
          },
          {
            selector: 'node[type="barrier"][severity="med"]',
            style: { 'border-color': '#f59e0b' }
          },
          {
            selector: 'node[type="barrier"][severity="low"]',
            style: { 'border-color': '#10b981' }
          },
          {
            selector: 'node[type="escalation"]',
            style: {
              label: 'data(label)',
              shape: 'round-rectangle',
              'background-fill': 'linear-gradient',
              'background-gradient-stop-colors': '#f59e0b #b45309',
              'background-gradient-direction': 'to-bottom-right',
              color: '#ffffff',
              width: 160,
              height: 'data(nodeHeight)',
              'font-size': 11.5,
              'text-wrap': 'wrap',
              'text-max-width': 140,
              'border-width': 2,
              'border-color': '#fde68a'
            }
          },
          {
            selector: 'edge[type="mainEdge"]',
            style: {
              'curve-style': 'taxi',
              'taxi-direction': 'horizontal',
              width: 4,
              'line-color': '#94a3b8',
              'target-arrow-color': '#64748b',
              'target-arrow-shape': 'triangle',
              'arrow-scale': 1.4
            }
          },
          {
            selector: 'edge[type="efEdge"]',
            style: {
              'curve-style': 'taxi',
              'taxi-direction': 'vertical',
              width: 3,
              'line-color': '#cbd5e1',
              'target-arrow-shape': 'triangle',
              'target-arrow-color': '#94a3b8',
              'line-style': 'dashed',
              'line-dash-pattern': [6, 4],
              'arrow-scale': 1.2
            }
          }
        ]
      });

      // Fit with nice padding
      cy.ready(() => {
        cy.fit(cy.elements(), 50);
      });

      // Tap on node to show drawer details
      cy.on('tap', 'node', (evt) => {
        const node = evt.target;
        setSelectedNodeData({
          id: node.id(),
          type: node.data('type'),
          label: node.data('label'),
          severity: node.data('severity'),
          raw: node.data('raw')
        });
      });

      // Tap on background to close drawer
      cy.on('tap', (evt) => {
        if (evt.target === cy) {
          setSelectedNodeData(null);
        }
      });

      cyInstance.current = cy;
    }
  }, [viewMode, graphData]);

  // Snapshot / Export PNG
  const handleSnapshot = () => {
    if (!cyInstance.current) return;
    const pngUri = cyInstance.current.png({ full: true, scale: 2, bg: '#f8fafc' });
    const link = document.createElement('a');
    link.href = pngUri;
    link.download = `bowtie-${(selectedBowtie?.eventName || 'analysis').replace(/\s+/g, '_')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Zoom Controls
  const handleZoomIn = () => {
    if (!cyInstance.current) return;
    cyInstance.current.zoom(cyInstance.current.zoom() * 1.25);
  };

  const handleZoomOut = () => {
    if (!cyInstance.current) return;
    cyInstance.current.zoom(cyInstance.current.zoom() * 0.8);
  };

  const handleFit = () => {
    if (!cyInstance.current) return;
    cyInstance.current.fit(cyInstance.current.elements(), 50);
  };

  // Excel Export (Bow-Tie Overview, Color-coded Risk Mapping, Barrier Health Check, Recommendations & Actions)
  const handleExportExcel = (targetBowtie = selectedBowtie) => {
    exportBowTieExcel(targetBowtie, study);
  };

  // Create new BowTie
  const handleCreateBowtie = async (e) => {
    e.preventDefault();
    if (!newBowtieData.eventName.trim()) {
      alert('Please enter an Event Name');
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/study/${study._id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(newBowtieData)
      });

      if (res.ok) {
        const created = await res.json();
        setIsNewModalOpen(false);
        setNewBowtieData({
          eventName: '',
          section: '',
          hazardDescription: '',
          riskRating: 6,
          scenarioId: ''
        });
        setBowties(prev => [created, ...prev]);
        loadBowtieDetail(created._id, 'graph');
      } else {
        const err = await res.json();
        alert(`Error creating BowTie: ${err.message}`);
      }
    } catch (err) {
      console.error('Error creating bowtie:', err);
      alert('Failed to create BowTie.');
    }
  };

  // Handle Scenario prefill selection
  const handleScenarioSelect = (scenarioId) => {
    if (!scenarioId) {
      setNewBowtieData(prev => ({ ...prev, scenarioId: '' }));
      return;
    }
    const sc = studyScenarios.find(s => s._id === scenarioId);
    if (sc) {
      const devName = sc.deviationId?.deviationAuto || 'Deviation Event';
      const causeText = sc.causeId?.description || '';
      setNewBowtieData({
        eventName: (sc.consequencesImmediate || '').trim() || (sc.consequencesUltimate || '').trim() || `${devName}${causeText ? ' - ' + causeText : ''}`,
        section: sc.nodeId?.nodeNumber ? `Node ${sc.nodeId.nodeNumber}` : '',
        hazardDescription: [devName ? `Deviation: ${devName}` : '', causeText ? `Cause: ${causeText}` : '', sc.consequencesUltimate ? `Ultimate Consequence: ${sc.consequencesUltimate}` : ''].filter(Boolean).join(' | '),
        riskRating: Number(sc.inherentRiskRR) || 6,
        scenarioId: sc._id
      });
    }
  };

  // Open Barrier Form Modal (Add or Edit)
  const openBarrierModal = (type = 'cause', barrierToEdit = null, prefillBranchName = '') => {
    if (barrierToEdit) {
      setEditingBarrierId(barrierToEdit._id);
      setBarrierForm({
        event_name: barrierToEdit.event_name || selectedBowtie.eventName,
        barrier_type: barrierToEdit.barrier_type,
        threat_or_consequence_name: barrierToEdit.threat_or_consequence_name || '',
        pb: barrierToEdit.pb?.length ? [...barrierToEdit.pb] : [''],
        pb_tag_no: barrierToEdit.pb_tag_no?.length ? [...barrierToEdit.pb_tag_no] : [''],
        barrier_owner: barrierToEdit.barrier_owner?.length ? [...barrierToEdit.barrier_owner] : [''],
        escalation_factor: barrierToEdit.escalation_factor || '',
        escalation_control: barrierToEdit.escalation_control || '',
        escalation_control_owner: barrierToEdit.escalation_control_owner || '',
        available_new: barrierToEdit.available_new || 'Available',
        type: barrierToEdit.type || 'Engg',
        c: barrierToEdit.c || 3,
        p: barrierToEdit.p || 2,
        r: barrierToEdit.r || 6,
        recommendation: barrierToEdit.recommendation || '',
        c_rec: barrierToEdit.c_rec || 2,
        p_rec: barrierToEdit.p_rec || 1,
        r_rec: barrierToEdit.r_rec || 2
      });
    } else {
      setEditingBarrierId(null);
      setBarrierForm({
        event_name: selectedBowtie.eventName,
        barrier_type: type,
        threat_or_consequence_name: prefillBranchName || '',
        pb: [''],
        pb_tag_no: [''],
        barrier_owner: [''],
        escalation_factor: '',
        escalation_control: '',
        escalation_control_owner: '',
        available_new: 'Available',
        type: 'Engg',
        c: 3,
        p: 2,
        r: 6,
        recommendation: '',
        c_rec: 2,
        p_rec: 1,
        r_rec: 2
      });
    }
    setIsBarrierModalOpen(true);
  };

  // Dynamic PB rows in barrier modal
  const addPbRow = () => {
    setBarrierForm(prev => ({
      ...prev,
      pb: [...prev.pb, ''],
      pb_tag_no: [...prev.pb_tag_no, ''],
      barrier_owner: [...prev.barrier_owner, '']
    }));
  };

  const removePbRow = (index) => {
    setBarrierForm(prev => ({
      ...prev,
      pb: prev.pb.filter((_, i) => i !== index),
      pb_tag_no: prev.pb_tag_no.filter((_, i) => i !== index),
      barrier_owner: prev.barrier_owner.filter((_, i) => i !== index)
    }));
  };

  const updatePbField = (index, field, value) => {
    setBarrierForm(prev => {
      const arr = [...prev[field]];
      arr[index] = value;
      return { ...prev, [field]: arr };
    });
  };

  // Save barrier (Add or Edit)
  const handleSaveBarrier = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const payload = {
        ...barrierForm,
        r: Number(barrierForm.c) * Number(barrierForm.p),
        r_rec: Number(barrierForm.c_rec) * Number(barrierForm.p_rec)
      };

      const url = editingBarrierId
        ? `${API_BASE}/bowtie/detail/${selectedBowtie._id}/barrier/${editingBarrierId}`
        : `${API_BASE}/bowtie/detail/${selectedBowtie._id}/barrier`;

      const method = editingBarrierId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        setIsBarrierModalOpen(false);
        await loadBowtieDetail(selectedBowtie._id, viewMode);
      } else {
        const err = await res.json();
        alert(`Error saving barrier: ${err.message}`);
      }
    } catch (err) {
      console.error('Error saving barrier:', err);
      alert('Failed to save barrier.');
    }
  };

  // Delete a barrier
  const handleDeleteBarrier = async (barrierId) => {
    if (!window.confirm('Are you sure you want to delete this barrier?')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/detail/${selectedBowtie._id}/barrier/${barrierId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        await loadBowtieDetail(selectedBowtie._id, viewMode);
      }
    } catch (err) {
      console.error('Error deleting barrier:', err);
    }
  };

  // Delete entire BowTie
  const handleDeleteBowtie = async (id, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this entire BowTie analysis?')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/detail/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        if (selectedBowtie?._id === id) {
          setSelectedBowtie(null);
          setViewMode('hub');
        }
        setBowties(prev => prev.filter(b => b._id !== id));
      }
    } catch (err) {
      console.error('Error deleting bowtie:', err);
    }
  };

  // Open Edit BowTie Event Modal
  const openEditEventModal = (bt) => {
    if (!bt) return;
    setEditBowtieData({
      _id: bt._id,
      eventName: bt.eventName || '',
      section: bt.section || '',
      hazardDescription: bt.hazardDescription || '',
      riskRating: bt.riskRating ?? 6,
      riskOwnerName: bt.riskOwnerName || ''
    });
    setIsEditEventModalOpen(true);
  };

  // Save BowTie Event updates
  const handleUpdateBowtieEvent = async (e) => {
    e.preventDefault();
    if (!editBowtieData.eventName.trim()) {
      alert('Top Event Name is required');
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/detail/${editBowtieData._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          eventName: editBowtieData.eventName.trim(),
          section: editBowtieData.section,
          hazardDescription: editBowtieData.hazardDescription,
          riskRating: Number(editBowtieData.riskRating) || 0,
          riskOwnerName: editBowtieData.riskOwnerName
        })
      });
      if (res.ok) {
        const { bowtie, graphData: updatedGraph } = await res.json();
        setIsEditEventModalOpen(false);
        setBowties(prev => prev.map(b => (b._id === bowtie._id ? { ...b, ...bowtie } : b)));
        if (selectedBowtie?._id === bowtie._id) {
          setSelectedBowtie(bowtie);
          setGraphData(updatedGraph);
        }
      } else {
        const err = await res.json();
        alert(`Error updating BowTie: ${err.message}`);
      }
    } catch (err) {
      console.error('Error updating bowtie event:', err);
      alert('Failed to update BowTie event.');
    }
  };

  // Save Barrier Health Check updates
  const handleSaveHealthChecks = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/detail/${selectedBowtie._id}/health-check`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ updates: healthCheckList })
      });
      if (res.ok) {
        alert('Barrier Health Check saved successfully!');
        await loadBowtieDetail(selectedBowtie._id, 'health-check');
      } else {
        const err = await res.json();
        alert(`Error saving Health Check: ${err.message}`);
      }
    } catch (err) {
      console.error('Error updating Barrier Health Check:', err);
      alert('Failed to save Barrier Health Check.');
    }
  };

  // Save RM Recommendations updates
  const handleSaveRecommendations = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/detail/${selectedBowtie._id}/rm-recommendations`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ updates: recommendationsList })
      });
      if (res.ok) {
        alert('Recommendations updated successfully!');
        await loadBowtieDetail(selectedBowtie._id, 'rm-recommendations');
      }
    } catch (err) {
      console.error('Error updating recommendations:', err);
      alert('Failed to update recommendations.');
    }
  };

  const handleReturnToPha = (bt = selectedBowtie) => {
    if (bt) {
      const nodeIdVal = bt.nodeId?._id || bt.nodeId;
      const scenarioIdVal = bt.scenarioId?._id || bt.scenarioId;
      if (nodeIdVal) {
        localStorage.setItem('targetNodeId', nodeIdVal);
        if (study?._id) localStorage.setItem(`pha_last_node_${study._id}`, nodeIdVal);
      }
      if (scenarioIdVal) {
        localStorage.setItem('targetScenarioId', scenarioIdVal);
      }
    }
    onNavigate('pha-worksheets');
  };

  const toggleMergeSelection = (bowtieId) => {
    setSelectedMergeIds(prev =>
      prev.includes(bowtieId) ? prev.filter(id => id !== bowtieId) : [...prev, bowtieId]
    );
  };

  const toggleMergeScenarioSelection = (scenarioId) => {
    setSelectedMergeScenarioIds(prev =>
      prev.includes(scenarioId) ? prev.filter(id => id !== scenarioId) : [...prev, scenarioId]
    );
  };

  const openMergeModal = (mode = 'bowties') => {
    setMergeMode(mode);
    setMergeScenarioSearch('');
    if (mode === 'bowties') {
      const selectedList = bowties.filter(b => selectedMergeIds.includes(b._id));
      const first = selectedList[0];
      const maxRisk = selectedList.reduce((m, b) => Math.max(m, Number(b.riskRating) || 0), 6);
      const uniqueSections = [...new Set(selectedList.map(b => b.section).filter(Boolean))];
      setMergeFormData({
        eventName: first?.eventName || '',
        section: uniqueSections.slice(0, 2).join(' | '),
        hazardDescription: selectedList.map(b => b.eventName).filter(Boolean).join(' + '),
        riskRating: maxRisk
      });
    } else {
      setMergeFormData({
        eventName: '',
        section: '',
        hazardDescription: '',
        riskRating: 6
      });
    }
    setIsMergeModalOpen(true);
  };

  const handleCreateMergedBowtie = async (e) => {
    e.preventDefault();
    if (!mergeFormData.eventName.trim()) {
      alert('Please enter a Top Event Name for the merged BowTie.');
      return;
    }

    if (mergeMode === 'bowties' && selectedMergeIds.length < 2) {
      alert('Please select at least 2 BowTies to merge.');
      return;
    }
    if (mergeMode === 'pha' && selectedMergeScenarioIds.length < 2) {
      alert('Please select at least 2 PHA Scenarios to merge.');
      return;
    }

    setIsMerging(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/bowtie/study/${study._id}/merge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          sourceBowtieIds: mergeMode === 'bowties' ? selectedMergeIds : [],
          scenarioIds: mergeMode === 'pha' ? selectedMergeScenarioIds : [],
          eventName: mergeFormData.eventName.trim(),
          section: mergeFormData.section,
          hazardDescription: mergeFormData.hazardDescription,
          riskRating: mergeFormData.riskRating
        })
      });

      const data = await res.json();
      if (!res.ok) {
        alert(data.message || 'Failed to merge BowTies.');
        return;
      }

      setBowties(prev => [data, ...prev]);
      setSelectedMergeIds([]);
      setSelectedMergeScenarioIds([]);
      setIsMergeModalOpen(false);
      loadBowtieDetail(data._id, 'graph');
    } catch (err) {
      console.error('Error merging BowTies:', err);
      alert('Failed to create merged BowTie.');
    } finally {
      setIsMerging(false);
    }
  };

  // Filtered bowties for Hub
  const filteredBowties = bowties.filter(b => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (b.eventName && b.eventName.toLowerCase().includes(q)) ||
      (b.section && b.section.toLowerCase().includes(q)) ||
      (b.hazardDescription && b.hazardDescription.toLowerCase().includes(q))
    );
  });

  // Calculate quick stats across all study bowties
  const stats = {
    totalBowties: bowties.length,
    totalThreats: bowties.reduce((acc, b) => acc + (b.barriers || []).filter(item => item.barrier_type === 'cause').length, 0),
    totalMitigations: bowties.reduce((acc, b) => acc + (b.barriers || []).filter(item => item.barrier_type === 'consequence').length, 0),
    totalBarriers: bowties.reduce((acc, b) => acc + (b.barriers || []).length, 0),
    highRiskCount: bowties.reduce((acc, b) => acc + (b.barriers || []).filter(item => item.r >= 10).length, 0)
  };

  return (
    <StudyLayout 
      activeTab="bowtie" 
      onBack={onBack} 
      onNavigate={onNavigate} 
      theme={theme} 
      toggleTheme={toggleTheme}
    >
      <div className="bowtie-container">
        
        {/* Top Header */}
        <div className="bowtie-header">
          <div className="bowtie-header-left">
            <h2>
              <span>🎀</span> BowTie Analysis
            </h2>
            <span className="bowtie-badge">HAZARD VISUALIZATION</span>
            {selectedBowtie && viewMode !== 'hub' && viewMode !== 'theory' && (
              <span style={{ fontSize: '14px', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                &gt; <strong style={{ color: '#0f172a' }}>{selectedBowtie.eventName}</strong>
                {canEdit && (
                  <button
                    type="button"
                    className="btn-icon-action"
                    style={{ padding: '3px 8px', fontSize: '12px' }}
                    title="Edit Top Event Name & Details"
                    onClick={() => openEditEventModal(selectedBowtie)}
                  >
                    ✏️ Edit Event
                  </button>
                )}
              </span>
            )}
          </div>
          <div className="bowtie-header-right">
            <button
              type="button"
              className={viewMode === 'theory' ? 'btn-bowtie-primary' : 'btn-bowtie-secondary'}
              onClick={() => setViewMode(viewMode === 'theory' ? 'hub' : 'theory')}
              title="Open full-page Bow-Tie Analysis theory, core elements, and worksheet structure"
            >
              📖 Bow-Tie Theory
            </button>
            {viewMode !== 'hub' && (
              <button 
                className="btn-bowtie-secondary" 
                onClick={() => setViewMode('hub')}
              >
                &larr; All BowTies
              </button>
            )}
            {canEdit && (
              <button 
                className="btn-bowtie-primary" 
                onClick={() => setIsNewModalOpen(true)}
              >
                + New BowTie
              </button>
            )}
          </div>
        </div>

        {/* ---------------- HUB VIEW (DEFAULT) ---------------- */}
        {viewMode === 'hub' && (
          <div>
            {/* Quick Stats Grid */}
            <div className="bowtie-stats-grid">
              <div className="bowtie-stat-card">
                <div className="bowtie-stat-icon blue">🎀</div>
                <div className="bowtie-stat-info">
                  <div className="num">{stats.totalBowties}</div>
                  <div className="label">Total BowTies</div>
                </div>
              </div>

              <div className="bowtie-stat-card">
                <div className="bowtie-stat-icon red">⚡</div>
                <div className="bowtie-stat-info">
                  <div className="num">{stats.totalThreats}</div>
                  <div className="label">Cause Barriers</div>
                </div>
              </div>

              <div className="bowtie-stat-card">
                <div className="bowtie-stat-icon purple">🛡️</div>
                <div className="bowtie-stat-info">
                  <div className="num">{stats.totalMitigations}</div>
                  <div className="label">Mitigative Barriers</div>
                </div>
              </div>

              <div className="bowtie-stat-card">
                <div className="bowtie-stat-icon amber">⚠️</div>
                <div className="bowtie-stat-info">
                  <div className="num">{stats.highRiskCount}</div>
                  <div className="label">High Risk Barriers</div>
                </div>
              </div>
            </div>

            {/* Collapsible Methodology & Theory Banner */}
            <div className="bowtie-theory-banner">
              <div
                className="bowtie-theory-banner-head"
                onClick={() => setIsTheoryBannerExpanded(prev => !prev)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsTheoryBannerExpanded(prev => !prev);
                  }
                }}
              >
                <div className="bowtie-theory-banner-title">
                  <span>📖</span>
                  <span>Bow-Tie Methodology &amp; Framework</span>
                  <span className="bowtie-theory-banner-sub">
                    — Combines Fault Tree &amp; Event Tree analysis to visualize proactive and reactive safeguards
                  </span>
                </div>
                <div className="bowtie-theory-banner-actions">
                  <button
                    type="button"
                    className="btn-bowtie-secondary"
                    style={{ padding: '5px 12px', fontSize: '12px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setViewMode('theory');
                    }}
                  >
                    Open Full-Page Theory →
                  </button>
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>
                    {isTheoryBannerExpanded ? '▲ Hide' : '▼ Read'}
                  </span>
                </div>
              </div>

              {isTheoryBannerExpanded && (
                <div className="bowtie-theory-banner-body">
                  <p>
                    Bow-Tie Analysis is a visual risk assessment method that unites{' '}
                    <strong>Fault Tree Analysis (FTA)</strong> and{' '}
                    <strong>Event Tree Analysis (ETA)</strong> around a central{' '}
                    <strong>Top Event</strong> (loss of hazard control). The left wing maps{' '}
                    <strong>Threats</strong> and <strong>Preventive Barriers</strong> (proactive
                    controls), while the right wing maps <strong>Mitigative Barriers</strong>{' '}
                    (reactive controls) and potential <strong>Consequences</strong>.
                  </p>
                  <p>
                    It is especially valuable for managing <strong>Major Accident Hazards (MAHs)</strong>,
                    identifying <strong>Safety Critical Equipment (SCE)</strong> and{' '}
                    <strong>Safety Critical Tasks (SCT)</strong>, tracking{' '}
                    <strong>Barrier Degradation Factors</strong>, and linking barrier assurance
                    directly to PHA, LOPA, Mechanical Integrity, Emergency Response, and MOC.
                  </p>
                  <div className="bowtie-theory-quick-pills">
                    <span className="bowtie-theory-quick-pill">1. Hazard (Source of Harm)</span>
                    <span className="bowtie-theory-quick-pill">2. Top Event (Knot / Loss of Control)</span>
                    <span className="bowtie-theory-quick-pill">3. Threats (Left Wing)</span>
                    <span className="bowtie-theory-quick-pill">4. Preventive Barriers (Proactive)</span>
                    <span className="bowtie-theory-quick-pill">5. Mitigative Barriers (Reactive)</span>
                    <span className="bowtie-theory-quick-pill">6. Consequences (Right Wing)</span>
                  </div>
                </div>
              )}
            </div>

            {/* Hub Search & Action Bar */}
            <div className="bowtie-hub-toolbar">
              <input 
                type="text" 
                className="bowtie-search-input"
                placeholder="Search BowTie by event or section..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {canEdit && selectedMergeIds.length >= 2 && (
                  <button
                    type="button"
                    className="btn-bowtie-primary"
                    onClick={() => openMergeModal('bowties')}
                    title="Combine selected BowTies into one merged BowTie (originals remain in Hub)"
                  >
                    🔗 Merge Selected ({selectedMergeIds.length})
                  </button>
                )}
                {canEdit && studyScenarios.length >= 2 && (
                  <button
                    type="button"
                    className="btn-bowtie-secondary"
                    onClick={() => openMergeModal('pha')}
                    title="Build one merged BowTie from multiple PHA Scenarios"
                  >
                    🔗 Merge from PHA
                  </button>
                )}
                {bowties.length > 0 && (
                  <button 
                    className="btn-bowtie-secondary"
                    onClick={() => handleExportExcel(bowties[0])}
                  >
                    📊 Export Full Excel Report
                  </button>
                )}
              </div>
            </div>

            {/* BowTies Table */}
            <div className="bowtie-table-card">
              {loading ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                  Loading BowTie analyses...
                </div>
              ) : filteredBowties.length === 0 ? (
                <div style={{ padding: '60px 20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '48px', marginBottom: '14px' }}>🎀</div>
                  <h3 style={{ margin: '0 0 8px 0', color: '#1e293b' }}>No BowTie Analyses Found</h3>
                  <p style={{ margin: '0 0 20px 0', color: '#64748b' }}>
                    Create your first BowTie diagram or generate one automatically from a PHA Scenario.
                  </p>
                  <button 
                    className="btn-bowtie-primary" 
                    style={{ margin: '0 auto' }}
                    onClick={() => setIsNewModalOpen(true)}
                  >
                    + Create BowTie
                  </button>
                </div>
              ) : (
                <table className="bowtie-table">
                  <thead>
                    <tr>
                      {canEdit && <th style={{ width: '36px', textAlign: 'center' }} title="Select BowTies to Merge">Merge</th>}
                      <th style={{ width: '40px' }}>#</th>
                      <th>Top Event / Scenario</th>
                      <th>Section / Node</th>
                      <th>Threats</th>
                      <th>Barriers</th>
                      <th>Consequences</th>
                      <th>Created</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBowties.map((bt, index) => {
                      const btMaps = buildBowTieNumberMaps(bt.barriers || [], bt);
                      const causesCount = btMaps.threatBranches.length;
                      const consCount = btMaps.consBranches.length;
                      const totalBarriers = (bt.barriers || []).length;

                      return (
                        <tr key={bt._id}>
                          {canEdit && (
                            <td style={{ textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={selectedMergeIds.includes(bt._id)}
                                onChange={() => toggleMergeSelection(bt._id)}
                                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                title="Select to merge into a combined BowTie"
                              />
                            </td>
                          )}
                          <td>{index + 1}</td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <div className="bowtie-event-title">{bt.eventName}</div>
                              {bt.isMerged && (
                                <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', background: '#e0e7ff', color: '#3730a3', border: '1px solid #a5b4fc' }}>
                                  🔗 MERGED
                                </span>
                              )}
                              {bt.isFromPha && (
                                <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', background: '#fce7f3', color: '#be185d', border: '1px solid #f9a8d4' }}>
                                  🔗 PHA
                                </span>
                              )}
                              {bt.unclassifiedSafeguardCount > 0 && (
                                <span
                                  style={{ fontSize: '10px', fontWeight: 600, padding: '2px 7px', borderRadius: '999px', background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}
                                  title="Mark safeguards as P (Preventive) or M (Mitigative) in PHA Worksheet"
                                >
                                  ⚠️ {bt.unclassifiedSafeguardCount} unclassified
                                </span>
                              )}
                            </div>
                            {bt.hazardDescription && (
                              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                                {bt.hazardDescription.slice(0, 70)}...
                              </div>
                            )}
                          </td>
                          <td>
                            <span style={{ fontWeight: 500 }}>
                              {bt.section || (bt.nodeId ? `Node ${bt.nodeId.nodeNumber}` : 'General')}
                            </span>
                          </td>
                          <td>
                            <span className="bowtie-count-chip threat">{causesCount} Threats</span>
                          </td>
                          <td>
                            <span className="bowtie-count-chip barrier">{totalBarriers} Barriers</span>
                          </td>
                          <td>
                            <span className="bowtie-count-chip cons">{consCount} Consequences</span>
                          </td>
                          <td style={{ color: '#64748b', fontSize: '13px' }}>
                            {bt.createdAt ? new Date(bt.createdAt).toLocaleDateString() : 'N/A'}
                          </td>
                          <td>
                            <div className="bowtie-actions-cell" style={{ justifyContent: 'flex-end' }}>
                              <button 
                                className="btn-icon-action primary"
                                title="View BowTie Visual Graph"
                                onClick={() => loadBowtieDetail(bt._id, 'graph')}
                              >
                                📈 View Graph
                              </button>
                              <button 
                                className="btn-icon-action"
                                title="Manage Barriers"
                                onClick={() => loadBowtieDetail(bt._id, 'cause-barriers')}
                              >
                                🛡️ Barriers
                              </button>
                              <button 
                                className="btn-icon-action"
                                title="Export Excel"
                                onClick={() => handleExportExcel(bt)}
                              >
                                📥 Excel
                              </button>
                              {canEdit && (
                                <button
                                  className="btn-icon-action"
                                  title="Edit Top Event Name & Details"
                                  onClick={() => openEditEventModal(bt)}
                                >
                                  ✏️
                                </button>
                              )}
                              {canEdit && (
                                <button 
                                  className="btn-icon-action danger"
                                  title="Delete BowTie"
                                  onClick={(e) => handleDeleteBowtie(bt._id, e)}
                                >
                                  🗑️
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* ---------------- GRAPH VIEW ---------------- */}
        {viewMode === 'graph' && selectedBowtie && (
          <div className="bowtie-graph-wrapper">
            {/* Graph Navigation & Controls Bar */}
            <div className="bowtie-graph-toolbar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div className="bowtie-graph-nav-tabs">
                  <button 
                    className={`bowtie-nav-tab ${viewMode === 'graph' ? 'active' : ''}`}
                    onClick={() => setViewMode('graph')}
                  >
                    📈 Visual Graph
                  </button>
                  <button 
                    className={`bowtie-nav-tab ${viewMode === 'cause-barriers' ? 'active' : ''}`}
                    onClick={() => setViewMode('cause-barriers')}
                  >
                    ⚡ Cause Barriers
                  </button>
                  <button 
                    className={`bowtie-nav-tab ${viewMode === 'consequence-barriers' ? 'active' : ''}`}
                    onClick={() => setViewMode('consequence-barriers')}
                  >
                    🛡️ Consequence Barriers
                  </button>
                  <button 
                    className={`bowtie-nav-tab ${viewMode === 'health-check' ? 'active' : ''}`}
                    onClick={() => setViewMode('health-check')}
                  >
                    🩺 Barrier Health Check
                  </button>
                  <button 
                    className={`bowtie-nav-tab ${viewMode === 'rm-recommendations' ? 'active' : ''}`}
                    onClick={() => setViewMode('rm-recommendations')}
                  >
                    📋 RM Recommendations
                  </button>
                </div>
              </div>

              <div className="bowtie-graph-controls">
                <button 
                  className="btn-bowtie-secondary" 
                  title="Zoom In" 
                  onClick={handleZoomIn}
                >
                  ➕
                </button>
                <button 
                  className="btn-bowtie-secondary" 
                  title="Zoom Out" 
                  onClick={handleZoomOut}
                >
                  ➖
                </button>
                <button 
                  className="btn-bowtie-secondary" 
                  title="Fit to Screen" 
                  onClick={handleFit}
                >
                  ⊡ Fit
                </button>
                <button 
                  className="btn-bowtie-success" 
                  onClick={handleSnapshot}
                  title="Save high-resolution PNG snapshot"
                >
                  📸 Snapshot
                </button>
                {(selectedBowtie?.isFromPha || selectedBowtie?.nodeId || selectedBowtie?.scenarioId) && (
                  <button
                    type="button"
                    className="btn-bowtie-secondary"
                    onClick={() => handleReturnToPha(selectedBowtie)}
                    title="Return to this scenario row in PHA Worksheet"
                  >
                    📋 Open in PHA
                  </button>
                )}
                <button 
                  className="btn-bowtie-primary" 
                  onClick={() => handleExportExcel(selectedBowtie)}
                  title="Download complete multi-sheet Excel report"
                >
                  📊 Export Excel
                </button>
              </div>
            </div>

            {/* Cytoscape Canvas Container */}
            {selectedBowtie.unclassifiedSafeguardCount > 0 && (
              <div style={{
                margin: '0 0 12px 0',
                padding: '10px 14px',
                borderRadius: '8px',
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                fontSize: '13px'
              }}>
                <span>
                  ⚠️ <strong>{selectedBowtie.unclassifiedSafeguardCount}</strong> safeguard(s) from PHA are not yet classified as <strong>P (Preventive)</strong> or <strong>M (Mitigative)</strong> and are not placed on the diagram yet.
                </span>
                <button
                  type="button"
                  className="btn-bowtie-secondary"
                  style={{ padding: '5px 10px', fontSize: '12px', whiteSpace: 'nowrap' }}
                  onClick={() => handleReturnToPha(selectedBowtie)}
                >
                  Open PHA Worksheet
                </button>
              </div>
            )}
            <div id="cy-container" ref={cyRef}></div>

            {/* Graph Legend */}
            <div className="bowtie-legend">
              <div className="bowtie-legend-title">Legend</div>
              <div className="bowtie-legend-item">
                <div className="bowtie-legend-dot event"></div>
                <span>Top Event</span>
              </div>
              <div className="bowtie-legend-item">
                <div className="bowtie-legend-dot threat"></div>
                <span>Threat / Cause</span>
              </div>
              <div className="bowtie-legend-item">
                <div className="bowtie-legend-dot barrier"></div>
                <span>Preventive / Mitigative Barrier</span>
              </div>
              <div className="bowtie-legend-item">
                <div className="bowtie-legend-dot escalation"></div>
                <span>Escalation Factor</span>
              </div>
              <div className="bowtie-legend-item">
                <div className="bowtie-legend-dot cons"></div>
                <span>Consequence</span>
              </div>
            </div>

            {/* Node Detail Side Drawer */}
            {selectedNodeData && (
              <div className="bowtie-detail-drawer">
                <div className="bowtie-drawer-header">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                      <span className="bowtie-badge">
                        {selectedNodeData.type.toUpperCase()}
                      </span>
                      {selectedNodeData.uniqueNo && (
                        <span className="bowtie-count-chip barrier" style={{ fontWeight: 800 }}>
                          {selectedNodeData.uniqueNo}
                        </span>
                      )}
                    </div>
                    <h3>{selectedNodeData.label}</h3>
                  </div>
                  <button 
                    className="bowtie-close-btn"
                    onClick={() => setSelectedNodeData(null)}
                  >
                    &times;
                  </button>
                </div>

                {selectedNodeData.raw?.tagNo && (
                  <div className="bowtie-drawer-field">
                    <div className="label">Tag Number</div>
                    <div className="val">{selectedNodeData.raw.tagNo}</div>
                  </div>
                )}

                {selectedNodeData.raw?.owner && (
                  <div className="bowtie-drawer-field">
                    <div className="label">Barrier Owner</div>
                    <div className="val">{selectedNodeData.raw.owner}</div>
                  </div>
                )}

                {selectedNodeData.raw?.escalation_factor && (
                  <div className="bowtie-drawer-field">
                    <div className="label">Escalation Factor</div>
                    <div className="val">{selectedNodeData.raw.escalation_factor}</div>
                  </div>
                )}

                {selectedNodeData.raw?.escalation_control && (
                  <div className="bowtie-drawer-field">
                    <div className="label">Escalation Control</div>
                    <div className="val">{selectedNodeData.raw.escalation_control}</div>
                  </div>
                )}

                {selectedNodeData.raw?.r !== undefined && (
                  <div className="bowtie-drawer-field">
                    <div className="label">Initial Risk Rating (C × P = R)</div>
                    <div className="val">
                      C: {selectedNodeData.raw.c} | P: {selectedNodeData.raw.p} | <strong>R: {selectedNodeData.raw.r}</strong>
                    </div>
                  </div>
                )}

                {selectedNodeData.raw?.recommendation && (
                  <div className="bowtie-drawer-field">
                    <div className="label">Recommendation</div>
                    <div className="val">{selectedNodeData.raw.recommendation}</div>
                  </div>
                )}

                {selectedNodeData.raw?.r_rec !== undefined && (
                  <div className="bowtie-drawer-field">
                    <div className="label">Residual Risk Rating (C × P = R)</div>
                    <div className="val">
                      C: {selectedNodeData.raw.c_rec} | P: {selectedNodeData.raw.p_rec} | <strong>R: {selectedNodeData.raw.r_rec}</strong>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ---------------- CAUSE BARRIER MANAGEMENT ---------------- */}
        {viewMode === 'cause-barriers' && selectedBowtie && (
          <div className="bowtie-barrier-container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div className="bowtie-graph-nav-tabs">
                <button className="bowtie-nav-tab" onClick={() => setViewMode('graph')}>📈 Visual Graph</button>
                <button className="bowtie-nav-tab active">⚡ Cause Barriers</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('consequence-barriers')}>🛡️ Consequence Barriers</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('health-check')}>🩺 Barrier Health Check</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('rm-recommendations')}>📋 RM Recommendations</button>
              </div>
              {canEdit && (
                <button className="btn-bowtie-primary" onClick={() => openBarrierModal('cause')}>
                  + Add Cause Barrier
                </button>
              )}
            </div>

            {(() => {
              const branchMaps = buildBowTieNumberMaps(selectedBowtie.barriers || [], selectedBowtie);
              const unbarrieredThreats = (branchMaps.threatBranches || []).filter(br => !br.items || br.items.length === 0);
              if (unbarrieredThreats.length === 0) return null;
              return (
                <div style={{
                  marginBottom: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  fontSize: '12.5px',
                  color: '#1e3a8a',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <strong>Threats without Preventive Barriers:</strong>
                  {unbarrieredThreats.map(br => (
                    <span
                      key={br.branchNo}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: '#ffffff',
                        border: '1px solid #93c5fd'
                      }}
                    >
                      <span><strong>[{br.branchNo}]</strong> {br.name}</span>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn-icon-action"
                          style={{ padding: '1px 6px', fontSize: '11px' }}
                          onClick={() => openBarrierModal('cause', null, br.name)}
                        >
                          + Add PB
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              );
            })()}

            <div className="bowtie-table-card" style={{ margin: 0 }}>
              <table className="bowtie-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Threat / Cause</th>
                    <th>Preventive Barrier (PB)</th>
                    <th>PB Tag No</th>
                    <th>Owner</th>
                    <th>C</th>
                    <th>P</th>
                    <th>R</th>
                    <th>Recommendation</th>
                    {canEdit && <th style={{ textAlign: 'right' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {(selectedBowtie.barriers || []).filter(b => b.barrier_type === 'cause').length === 0 ? (
                    <tr>
                      <td colSpan={canEdit ? '10' : '9'} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                        No cause barriers added yet.
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const numMap = buildBowTieNumberMaps(selectedBowtie.barriers || [], selectedBowtie).byBarrierId;
                      return (selectedBowtie.barriers || []).filter(b => b.barrier_type === 'cause').map((b, idx) => {
                        const nums = numMap.get(String(b._id));
                        return (
                          <tr key={b._id}>
                            <td>
                              <span className="bowtie-count-chip threat" style={{ fontWeight: 800 }}>
                                {nums?.barrierNo || `PB${idx + 1}`}
                              </span>
                            </td>
                            <td style={{ fontWeight: 600, color: '#1d4ed8' }}>
                              {nums?.branchNo && (
                                <span className="bowtie-count-chip threat" style={{ marginRight: '6px', fontSize: '11px' }}>
                                  {nums.branchNo}
                                </span>
                              )}
                              {b.threat_or_consequence_name || 'Threat'}
                            </td>
                            <td>{(b.pb || []).join(', ') || 'N/A'}</td>
                            <td>{(b.pb_tag_no || []).join(', ') || '-'}</td>
                            <td>{(b.barrier_owner || []).join(', ') || '-'}</td>
                            <td>{b.c}</td>
                            <td>{b.p}</td>
                            <td><span className="bowtie-count-chip barrier">{b.r}</span></td>
                            <td>{b.recommendation || '-'}</td>
                            {canEdit && (
                              <td>
                                <div className="bowtie-actions-cell" style={{ justifyContent: 'flex-end' }}>
                                  <button className="btn-icon-action" onClick={() => openBarrierModal('cause', b)}>
                                    ✏️ Edit
                                  </button>
                                  <button className="btn-icon-action danger" onClick={() => handleDeleteBarrier(b._id)}>
                                    🗑️
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      });
                    })()
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- CONSEQUENCE BARRIER MANAGEMENT ---------------- */}
        {viewMode === 'consequence-barriers' && selectedBowtie && (
          <div className="bowtie-barrier-container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div className="bowtie-graph-nav-tabs">
                <button className="bowtie-nav-tab" onClick={() => setViewMode('graph')}>📈 Visual Graph</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('cause-barriers')}>⚡ Cause Barriers</button>
                <button className="bowtie-nav-tab active">🛡️ Consequence Barriers</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('health-check')}>🩺 Barrier Health Check</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('rm-recommendations')}>📋 RM Recommendations</button>
              </div>
              {canEdit && (
                <button className="btn-bowtie-primary" onClick={() => openBarrierModal('consequence')}>
                  + Add Consequence Barrier
                </button>
              )}
            </div>

            {(() => {
              const branchMaps = buildBowTieNumberMaps(selectedBowtie.barriers || [], selectedBowtie);
              const unbarrieredCons = (branchMaps.consBranches || []).filter(br => !br.items || br.items.length === 0);
              if (unbarrieredCons.length === 0) return null;
              return (
                <div style={{
                  marginBottom: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: '#f5f3ff',
                  border: '1px solid #ddd6fe',
                  fontSize: '12.5px',
                  color: '#5b21b6',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <strong>Ultimate Consequences without Mitigative Barriers:</strong>
                  {unbarrieredCons.map(br => (
                    <span
                      key={br.branchNo}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: '#ffffff',
                        border: '1px solid #c4b5fd'
                      }}
                    >
                      <span><strong>[{br.branchNo}]</strong> {br.name}</span>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn-icon-action"
                          style={{ padding: '1px 6px', fontSize: '11px' }}
                          onClick={() => openBarrierModal('consequence', null, br.name)}
                        >
                          + Add MB
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              );
            })()}

            <div className="bowtie-table-card" style={{ margin: 0 }}>
              <table className="bowtie-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Consequence</th>
                    <th>Mitigative Barrier (MB)</th>
                    <th>MB Tag No</th>
                    <th>Owner</th>
                    <th>C</th>
                    <th>P</th>
                    <th>R</th>
                    <th>Recommendation</th>
                    {canEdit && <th style={{ textAlign: 'right' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {(selectedBowtie.barriers || []).filter(b => b.barrier_type === 'consequence').length === 0 ? (
                    <tr>
                      <td colSpan={canEdit ? '10' : '9'} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                        No consequence barriers added yet.
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const numMap = buildBowTieNumberMaps(selectedBowtie.barriers || [], selectedBowtie).byBarrierId;
                      return (selectedBowtie.barriers || []).filter(b => b.barrier_type === 'consequence').map((b, idx) => {
                        const nums = numMap.get(String(b._id));
                        return (
                          <tr key={b._id}>
                            <td>
                              <span className="bowtie-count-chip cons" style={{ fontWeight: 800 }}>
                                {nums?.barrierNo || `MB${idx + 1}`}
                              </span>
                            </td>
                            <td style={{ fontWeight: 600, color: '#7c3aed' }}>
                              {nums?.branchNo && (
                                <span className="bowtie-count-chip cons" style={{ marginRight: '6px', fontSize: '11px' }}>
                                  {nums.branchNo}
                                </span>
                              )}
                              {b.threat_or_consequence_name || 'Consequence'}
                            </td>
                            <td>{(b.pb || []).join(', ') || 'N/A'}</td>
                            <td>{(b.pb_tag_no || []).join(', ') || '-'}</td>
                            <td>{(b.barrier_owner || []).join(', ') || '-'}</td>
                            <td>{b.c}</td>
                            <td>{b.p}</td>
                            <td><span className="bowtie-count-chip barrier">{b.r}</span></td>
                            <td>{b.recommendation || '-'}</td>
                            {canEdit && (
                              <td>
                                <div className="bowtie-actions-cell" style={{ justifyContent: 'flex-end' }}>
                                  <button className="btn-icon-action" onClick={() => openBarrierModal('consequence', b)}>
                                    ✏️ Edit
                                  </button>
                                  <button className="btn-icon-action danger" onClick={() => handleDeleteBarrier(b._id)}>
                                    🗑️
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      });
                    })()
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- BARRIER HEALTH CHECK VIEW ---------------- */}
        {viewMode === 'health-check' && selectedBowtie && (
          <div className="bowtie-barrier-container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
              <div className="bowtie-graph-nav-tabs">
                <button className="bowtie-nav-tab" onClick={() => setViewMode('graph')}>📈 Visual Graph</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('cause-barriers')}>⚡ Cause Barriers</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('consequence-barriers')}>🛡️ Consequence Barriers</button>
                <button className="bowtie-nav-tab active">🩺 Barrier Health Check</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('rm-recommendations')}>📋 RM Recommendations</button>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-bowtie-secondary"
                  onClick={() => handleExportExcel(selectedBowtie)}
                  title="Export Excel including Barrier Health Check sheet"
                >
                  📊 Export Excel
                </button>
                {canEdit && (
                  <button className="btn-bowtie-success" onClick={handleSaveHealthChecks}>
                    💾 Save Health Check
                  </button>
                )}
              </div>
            </div>

            <div style={{
              marginBottom: '12px',
              padding: '10px 14px',
              borderRadius: '8px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              fontSize: '12.5px',
              color: '#475569',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px'
            }}>
              <span>
                <strong>Auto-populated Barriers:</strong> All Preventive (PB) &amp; Mitigative (MB) barriers from this Bow-Tie are listed automatically.
              </span>
              <span>
                <strong>PACA Health Rule:</strong> <span style={{ color: '#dc2626', fontWeight: 700 }}>BAD</span> if any of Procedure / Accountability / Competency / Assurance is <strong>N</strong>, else <span style={{ color: '#16a34a', fontWeight: 700 }}>Good</span>.
              </span>
            </div>

            <div className="bowtie-table-card" style={{ margin: 0, overflowX: 'auto' }}>
              <table className="bowtie-table" style={{ minWidth: '1400px' }}>
                <thead>
                  <tr>
                    <th>SN</th>
                    <th>Barrier Description</th>
                    <th>Barrier Tag No</th>
                    <th>Barrier Owner</th>
                    <th>Preventive / Mitigative</th>
                    <th>Frequency</th>
                    <th>Procedure Available (Y/N)</th>
                    <th>Accountability Defined (Y/N)</th>
                    <th>Competency Defined (Y/N)</th>
                    <th>Assurance Process Defined (Y/N)</th>
                    <th>Observations / Findings / Gaps</th>
                    <th>Health (Good/BAD)</th>
                    <th>Audit Date</th>
                    <th>Status</th>
                    <th>Action Identified Post Audit (If BAD)</th>
                  </tr>
                </thead>
                <tbody>
                  {healthCheckList.length === 0 ? (
                    <tr>
                      <td colSpan="15" style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                        No barriers added yet. Add Preventive (Cause) or Mitigative (Consequence) barriers to populate the Health Check sheet automatically.
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const numMap = buildBowTieNumberMaps(selectedBowtie.barriers || [], selectedBowtie).byBarrierId;
                      return healthCheckList.map((hc, idx) => {
                      const nums = numMap.get(String(hc.barrierId));
                      const updateHcField = (field, val) => {
                        setHealthCheckList(prev => {
                          const arr = [...prev];
                          const updated = { ...arr[idx], [field]: val };
                          const checks = [
                            updated.procedure_available,
                            updated.accountability_defined,
                            updated.competency_defined,
                            updated.assurance_defined
                          ];
                          if (checks.some(v => v === 'N')) updated.health_status = 'BAD';
                          else if (checks.some(v => v === 'Y')) updated.health_status = 'Good';
                          else updated.health_status = '';
                          arr[idx] = updated;
                          return arr;
                        });
                      };

                      return (
                        <tr key={`${hc.barrierId}-${hc.elementIndex}`}>
                          <td>
                            <span className={`bowtie-count-chip ${hc.preventive_mitigative === 'Preventive' ? 'threat' : 'cons'}`} style={{ fontWeight: 700 }}>
                              {nums?.barrierNo ? (hc.elementIndex > 0 ? `${nums.barrierNo}.${hc.elementIndex + 1}` : nums.barrierNo) : idx + 1}
                            </span>
                          </td>
                          <td style={{ minWidth: '200px', fontWeight: 500 }}>{hc.barrier_description}</td>
                          <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{hc.barrier_tag_no || '-'}</td>
                          <td style={{ minWidth: '110px' }}>{hc.barrier_owner || '-'}</td>
                          <td>
                            <span className={`bowtie-count-chip ${hc.preventive_mitigative === 'Preventive' ? 'threat' : 'cons'}`}>
                              {hc.preventive_mitigative}
                            </span>
                          </td>
                          <td>
                            <input
                              type="text"
                              className="form-input-styled"
                              style={{ margin: 0, padding: '5px 8px', width: '105px' }}
                              value={hc.frequency}
                              disabled={!canEdit}
                              placeholder="12 Months"
                              onChange={(e) => updateHcField('frequency', e.target.value)}
                            />
                          </td>
                          {['procedure_available', 'accountability_defined', 'competency_defined', 'assurance_defined'].map(field => (
                            <td key={field}>
                              <select
                                className="form-select-styled"
                                style={{ margin: 0, padding: '5px 8px', width: '72px' }}
                                value={hc[field]}
                                disabled={!canEdit}
                                onChange={(e) => updateHcField(field, e.target.value)}
                              >
                                <option value="">-</option>
                                <option value="Y">Y</option>
                                <option value="N">N</option>
                              </select>
                            </td>
                          ))}
                          <td>
                            <input
                              type="text"
                              className="form-input-styled"
                              style={{ margin: 0, padding: '5px 8px', minWidth: '170px' }}
                              value={hc.observations}
                              disabled={!canEdit}
                              placeholder="Observations / gaps..."
                              onChange={(e) => updateHcField('observations', e.target.value)}
                            />
                          </td>
                          <td>
                            {hc.health_status === 'BAD' ? (
                              <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: '999px', background: '#fee2e2', color: '#dc2626', fontWeight: 700, fontSize: '12px' }}>
                                BAD
                              </span>
                            ) : hc.health_status === 'Good' ? (
                              <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: '999px', background: '#dcfce7', color: '#16a34a', fontWeight: 700, fontSize: '12px' }}>
                                Good
                              </span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>-</span>
                            )}
                          </td>
                          <td>
                            <input
                              type="date"
                              className="form-input-styled"
                              style={{ margin: 0, padding: '5px 8px', width: '135px' }}
                              value={hc.audit_date}
                              disabled={!canEdit}
                              onChange={(e) => updateHcField('audit_date', e.target.value)}
                            />
                          </td>
                          <td>
                            <select
                              className="form-select-styled"
                              style={{ margin: 0, padding: '5px 8px', width: '115px' }}
                              value={hc.audit_status}
                              disabled={!canEdit}
                              onChange={(e) => updateHcField('audit_status', e.target.value)}
                            >
                              <option value="Pending">Pending</option>
                              <option value="Ongoing">Ongoing</option>
                              <option value="Completed">Completed</option>
                            </select>
                          </td>
                          <td>
                            <input
                              type="text"
                              className="form-input-styled"
                              style={{ margin: 0, padding: '5px 8px', minWidth: '200px' }}
                              value={hc.post_audit_action}
                              disabled={!canEdit}
                              placeholder="Post-audit action..."
                              onChange={(e) => updateHcField('post_audit_action', e.target.value)}
                            />
                          </td>
                        </tr>
                      );
                    });
                    })()
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- RM RECOMMENDATIONS VIEW ---------------- */}
        {viewMode === 'rm-recommendations' && selectedBowtie && (
          <div className="bowtie-barrier-container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div className="bowtie-graph-nav-tabs">
                <button className="bowtie-nav-tab" onClick={() => setViewMode('graph')}>📈 Visual Graph</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('cause-barriers')}>⚡ Cause Barriers</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('consequence-barriers')}>🛡️ Consequence Barriers</button>
                <button className="bowtie-nav-tab" onClick={() => setViewMode('health-check')}>🩺 Barrier Health Check</button>
                <button className="bowtie-nav-tab active">📋 RM Recommendations</button>
              </div>
              {canEdit && (
                <button className="btn-bowtie-success" onClick={handleSaveRecommendations}>
                  💾 Save Recommendations
                </button>
              )}
            </div>

            <div className="bowtie-table-card" style={{ margin: 0 }}>
              <table className="bowtie-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Event Name</th>
                    <th>Recommendation</th>
                    <th>Action By</th>
                    <th>Target Date</th>
                    <th>Status</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {recommendationsList.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                        No recommendations recorded for this BowTie yet. Add recommendations in the Cause or Consequence barrier forms.
                      </td>
                    </tr>
                  ) : (
                    recommendationsList.map((rec, idx) => (
                      <tr key={idx}>
                        <td>
                          <span className={`bowtie-count-chip ${rec.barrier_type === 'cause' ? 'threat' : 'cons'}`}>
                            {rec.barrier_type === 'cause' ? 'Cause Barrier' : 'Consequence Barrier'}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{rec.event_name}</td>
                        <td style={{ maxWidth: '280px' }}>{rec.recommendation}</td>
                        <td>
                          <input 
                            type="text" 
                            className="form-input-styled" 
                            style={{ margin: 0, padding: '6px 10px' }}
                            value={rec.action_by}
                            disabled={!canEdit}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRecommendationsList(prev => {
                                const arr = [...prev];
                                arr[idx].action_by = val;
                                return arr;
                              });
                            }}
                          />
                        </td>
                        <td>
                          <input 
                            type="date" 
                            className="form-input-styled" 
                            style={{ margin: 0, padding: '6px 10px' }}
                            value={rec.target_completion}
                            disabled={!canEdit}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRecommendationsList(prev => {
                                const arr = [...prev];
                                arr[idx].target_completion = val;
                                return arr;
                              });
                            }}
                          />
                        </td>
                        <td>
                          <select 
                            className="form-select-styled"
                            style={{ margin: 0, padding: '6px 10px' }}
                            value={rec.status}
                            disabled={!canEdit}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRecommendationsList(prev => {
                                const arr = [...prev];
                                arr[idx].status = val;
                                return arr;
                              });
                            }}
                          >
                            <option value="Open">Open</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Closed">Closed</option>
                          </select>
                        </td>
                        <td>
                          <input 
                            type="text" 
                            className="form-input-styled" 
                            style={{ margin: 0, padding: '6px 10px' }}
                            value={rec.remark}
                            disabled={!canEdit}
                            placeholder="Add remark..."
                            onChange={(e) => {
                              const val = e.target.value;
                              setRecommendationsList(prev => {
                                const arr = [...prev];
                                arr[idx].remark = val;
                                return arr;
                              });
                            }}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- MERGE BOWTIE MODAL ---------------- */}
        {isMergeModalOpen && (
          <div className="bowtie-modal-overlay" onClick={() => setIsMergeModalOpen(false)}>
            <div className="bowtie-modal-content" style={{ width: '680px', maxHeight: '88vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: '0 0 8px 0', color: '#1e3a8a', fontSize: '20px' }}>
                🔗 Create Merged BowTie
              </h3>
              <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: '#64748b' }}>
                Combines multiple Threats (left) and Consequences (right) under one Top Event. Original single BowTies remain intact in the Hub.
              </p>

              <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
                <button
                  type="button"
                  className={mergeMode === 'bowties' ? 'btn-bowtie-primary' : 'btn-bowtie-secondary'}
                  onClick={() => setMergeMode('bowties')}
                >
                  Merge Selected BowTies ({selectedMergeIds.length})
                </button>
                <button
                  type="button"
                  className={mergeMode === 'pha' ? 'btn-bowtie-primary' : 'btn-bowtie-secondary'}
                  onClick={() => setMergeMode('pha')}
                >
                  Merge PHA Scenarios ({selectedMergeScenarioIds.length})
                </button>
              </div>

              {mergeMode === 'bowties' ? (
                <div style={{ marginBottom: '14px', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', maxHeight: '160px', overflowY: 'auto' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '6px' }}>
                    Selected Source BowTies ({selectedMergeIds.length}):
                  </div>
                  {bowties.map(b => (
                    <label key={b._id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', padding: '3px 0', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={selectedMergeIds.includes(b._id)}
                        onChange={() => toggleMergeSelection(b._id)}
                      />
                      <span><strong>{b.eventName}</strong> {b.section ? `(${b.section})` : ''}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <div style={{ marginBottom: '14px', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <input
                    type="text"
                    className="form-input-styled"
                    placeholder="Filter PHA scenarios by node, deviation, cause, or consequence..."
                    value={mergeScenarioSearch}
                    onChange={(e) => setMergeScenarioSearch(e.target.value)}
                    style={{ marginBottom: '8px' }}
                  />
                  <div style={{ maxHeight: '180px', overflowY: 'auto' }}>
                    {studyScenarios
                      .filter(sc => {
                        if (!mergeScenarioSearch.trim()) return true;
                        const q = mergeScenarioSearch.toLowerCase();
                        return (
                          (sc.nodeId?.description || '').toLowerCase().includes(q) ||
                          (sc.deviationId?.deviationAuto || '').toLowerCase().includes(q) ||
                          (sc.causeId?.description || '').toLowerCase().includes(q) ||
                          (sc.consequencesImmediate || '').toLowerCase().includes(q) ||
                          (sc.consequencesUltimate || '').toLowerCase().includes(q)
                        );
                      })
                      .map(sc => (
                        <label key={sc._id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '12.5px', padding: '4px 0', cursor: 'pointer', borderBottom: '1px solid #edf2f7' }}>
                          <input
                            type="checkbox"
                            checked={selectedMergeScenarioIds.includes(sc._id)}
                            onChange={() => toggleMergeScenarioSelection(sc._id)}
                            style={{ marginTop: '3px' }}
                          />
                          <span>
                            <strong>{sc.deviationId?.deviationAuto || 'Deviation'}</strong>
                            {' | Cause: '}{sc.causeId?.description || 'N/A'}
                            {sc.consequencesImmediate ? ` | Top Event: ${sc.consequencesImmediate}` : ''}
                            {sc.consequencesUltimate ? ` | Consequence: ${sc.consequencesUltimate}` : ''}
                          </span>
                        </label>
                      ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateMergedBowtie}>
                <label className="form-label-styled">Merged Top Event Name *</label>
                <input
                  type="text"
                  className="form-input-styled"
                  placeholder="e.g. Loss of Containment / Vessel Overpressure"
                  value={mergeFormData.eventName}
                  onChange={(e) => setMergeFormData(prev => ({ ...prev, eventName: e.target.value }))}
                  required
                />

                <div className="form-row-2">
                  <div>
                    <label className="form-label-styled">Section / Unit</label>
                    <input
                      type="text"
                      className="form-input-styled"
                      value={mergeFormData.section}
                      onChange={(e) => setMergeFormData(prev => ({ ...prev, section: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">Initial Risk Rating</label>
                    <input
                      type="number"
                      className="form-input-styled"
                      value={mergeFormData.riskRating}
                      onChange={(e) => setMergeFormData(prev => ({ ...prev, riskRating: e.target.value }))}
                    />
                  </div>
                </div>

                <label className="form-label-styled">Hazard Description</label>
                <textarea
                  className="form-textarea-styled"
                  rows="2"
                  value={mergeFormData.hazardDescription}
                  onChange={(e) => setMergeFormData(prev => ({ ...prev, hazardDescription: e.target.value }))}
                />

                <div className="bowtie-modal-footer">
                  <button
                    type="button"
                    className="btn-bowtie-secondary"
                    onClick={() => setIsMergeModalOpen(false)}
                    disabled={isMerging}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-bowtie-primary"
                    disabled={isMerging}
                  >
                    {isMerging ? 'Merging...' : 'Create Merged BowTie'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ---------------- NEW BOWTIE MODAL ---------------- */}
        {isNewModalOpen && (
          <div className="bowtie-modal-overlay" onClick={() => setIsNewModalOpen(false)}>
            <div className="bowtie-modal-content" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: '0 0 16px 0', color: '#1e3a8a', fontSize: '20px' }}>
                Create New BowTie Analysis
              </h3>

              {/* Prefill from PHA Scenario Option */}
              {studyScenarios.length > 0 && (
                <div style={{ marginBottom: '18px', padding: '12px 14px', background: '#eff6ff', borderRadius: '8px', border: '1px solid #bfdbfe' }}>
                  <label className="form-label-styled" style={{ color: '#1d4ed8' }}>
                    🔗 Auto-populate from Study Scenario (Optional)
                  </label>
                  <select 
                    className="form-select-styled" 
                    style={{ marginBottom: 0 }}
                    value={newBowtieData.scenarioId}
                    onChange={(e) => handleScenarioSelect(e.target.value)}
                  >
                    <option value="">-- Select a PHA Scenario or enter manually below --</option>
                    {studyScenarios.map(sc => (
                      <option key={sc._id} value={sc._id}>
                        {sc.deviationId?.deviationAuto || 'Deviation'} | Cause: {sc.causeId?.description?.slice(0, 40) || 'N/A'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <form onSubmit={handleCreateBowtie}>
                <label className="form-label-styled">Top Event Name *</label>
                <input 
                  type="text" 
                  className="form-input-styled" 
                  placeholder="e.g. Loss of Containment / Reactor Overpressure"
                  value={newBowtieData.eventName}
                  onChange={(e) => setNewBowtieData(prev => ({ ...prev, eventName: e.target.value }))}
                  required 
                />

                <div className="form-row-2">
                  <div>
                    <label className="form-label-styled">Section / Unit</label>
                    <input 
                      type="text" 
                      className="form-input-styled" 
                      placeholder="e.g. Section 1, Reactor Area"
                      value={newBowtieData.section}
                      onChange={(e) => setNewBowtieData(prev => ({ ...prev, section: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">Initial Risk Rating</label>
                    <input 
                      type="number" 
                      className="form-input-styled" 
                      value={newBowtieData.riskRating}
                      onChange={(e) => setNewBowtieData(prev => ({ ...prev, riskRating: e.target.value }))}
                    />
                  </div>
                </div>

                <label className="form-label-styled">Hazard Description</label>
                <textarea 
                  className="form-textarea-styled" 
                  rows="3"
                  placeholder="Describe the major hazard scenario..."
                  value={newBowtieData.hazardDescription}
                  onChange={(e) => setNewBowtieData(prev => ({ ...prev, hazardDescription: e.target.value }))}
                ></textarea>

                <div className="bowtie-modal-footer">
                  <button 
                    type="button" 
                    className="btn-bowtie-secondary" 
                    onClick={() => setIsNewModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit" 
                    className="btn-bowtie-primary"
                  >
                    Create & View Graph
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ---------------- EDIT BOWTIE EVENT MODAL ---------------- */}
        {isEditEventModalOpen && (
          <div className="bowtie-modal-overlay" onClick={() => setIsEditEventModalOpen(false)}>
            <div className="bowtie-modal-content" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: '0 0 16px 0', color: '#1e3a8a', fontSize: '20px' }}>
                ✏️ Edit BowTie Event Details
              </h3>

              <form onSubmit={handleUpdateBowtieEvent}>
                <label className="form-label-styled">Top Event Name *</label>
                <input
                  type="text"
                  className="form-input-styled"
                  placeholder="e.g. Run-away reaction in R-202"
                  value={editBowtieData.eventName}
                  onChange={(e) => setEditBowtieData(prev => ({ ...prev, eventName: e.target.value }))}
                  required
                />

                <div className="form-row-2">
                  <div>
                    <label className="form-label-styled">Section / Unit</label>
                    <input
                      type="text"
                      className="form-input-styled"
                      placeholder="e.g. Node 1 / Unit 200"
                      value={editBowtieData.section}
                      onChange={(e) => setEditBowtieData(prev => ({ ...prev, section: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">Initial Risk Rating</label>
                    <input
                      type="number"
                      className="form-input-styled"
                      value={editBowtieData.riskRating}
                      onChange={(e) => setEditBowtieData(prev => ({ ...prev, riskRating: e.target.value }))}
                    />
                  </div>
                </div>

                <label className="form-label-styled">Risk Owner Name</label>
                <input
                  type="text"
                  className="form-input-styled"
                  placeholder="e.g. Mr. Ranjeet Kumar"
                  value={editBowtieData.riskOwnerName}
                  onChange={(e) => setEditBowtieData(prev => ({ ...prev, riskOwnerName: e.target.value }))}
                />

                <label className="form-label-styled">Hazard Description</label>
                <textarea
                  className="form-textarea-styled"
                  rows="3"
                  placeholder="Describe the hazard or deviation..."
                  value={editBowtieData.hazardDescription}
                  onChange={(e) => setEditBowtieData(prev => ({ ...prev, hazardDescription: e.target.value }))}
                />

                <div className="bowtie-modal-footer">
                  <button
                    type="button"
                    className="btn-bowtie-secondary"
                    onClick={() => setIsEditEventModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-bowtie-primary">
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ---------------- BARRIER ADD/EDIT MODAL ---------------- */}
        {isBarrierModalOpen && (
          <div className="bowtie-modal-overlay" onClick={() => setIsBarrierModalOpen(false)}>
            <div className="bowtie-modal-content" style={{ width: '700px' }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: '0 0 16px 0', color: '#ea580c', fontSize: '20px' }}>
                {editingBarrierId ? 'Edit Barrier' : `Add ${barrierForm.barrier_type === 'cause' ? 'Cause' : 'Consequence'} Barrier`}
              </h3>

              <form onSubmit={handleSaveBarrier}>
                <div className="form-row-2">
                  <div>
                    <label className="form-label-styled">Barrier Type</label>
                    <select 
                      className="form-select-styled"
                      value={barrierForm.barrier_type}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, barrier_type: e.target.value }))}
                    >
                      <option value="cause">Cause Barrier (Threat)</option>
                      <option value="consequence">Consequence Barrier (Mitigation)</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label-styled">
                      {barrierForm.barrier_type === 'cause' ? 'Threat / Cause Name' : 'Consequence Name'}
                    </label>
                    <input 
                      type="text" 
                      list="bowtie-branch-suggestions"
                      className="form-input-styled" 
                      placeholder={barrierForm.barrier_type === 'cause' ? "e.g. Pump Failure, Corrosion" : "e.g. Environmental Release, Toxic Cloud"}
                      value={barrierForm.threat_or_consequence_name}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, threat_or_consequence_name: e.target.value }))}
                    />
                    <datalist id="bowtie-branch-suggestions">
                      {(() => {
                        const maps = buildBowTieNumberMaps(selectedBowtie?.barriers || [], selectedBowtie || {});
                        const branches = barrierForm.barrier_type === 'cause' ? maps.threatBranches : maps.consBranches;
                        return branches.map(br => (
                          <option key={br.branchNo} value={br.name} />
                        ));
                      })()}
                    </datalist>
                  </div>
                </div>

                {/* Dynamic PB Sub-table */}
                <div className="barrier-subtable-box">
                  <div className="barrier-subtable-header">
                    <span>🛡️ Barrier Elements</span>
                    <button type="button" className="btn-add-pb-row" onClick={addPbRow}>
                      + Add Row
                    </button>
                  </div>
                  <table className="barrier-subtable">
                    <thead>
                      <tr>
                        <th>{barrierForm.barrier_type === 'cause' ? 'Preventive Barrier (PB)' : 'Mitigative Barrier (MB)'}</th>
                        <th>{barrierForm.barrier_type === 'cause' ? 'PB Tag No' : 'MB Tag No'}</th>
                        <th>Barrier Owner</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {barrierForm.pb.map((_, i) => (
                        <tr key={i}>
                          <td>
                            <input 
                              type="text" 
                              className="form-input-styled" 
                              style={{ margin: 0, padding: '6px 8px' }}
                              placeholder={barrierForm.barrier_type === 'cause' ? 'Preventive Barrier Name...' : 'Mitigative Barrier Name...'}
                              value={barrierForm.pb[i] || ''}
                              onChange={(e) => updatePbField(i, 'pb', e.target.value)}
                            />
                          </td>
                          <td>
                            <input 
                              type="text" 
                              className="form-input-styled" 
                              style={{ margin: 0, padding: '6px 8px' }}
                              placeholder={barrierForm.barrier_type === 'cause' ? 'PB Tag No' : 'MB Tag No'} data-spellcheck="false"
                              value={barrierForm.pb_tag_no[i] || ''}
                              onChange={(e) => updatePbField(i, 'pb_tag_no', e.target.value)}
                            />
                          </td>
                          <td>
                            <input 
                              type="text" 
                              className="form-input-styled" 
                              style={{ margin: 0, padding: '6px 8px' }}
                              placeholder="Owner" data-spellcheck="false"
                              value={barrierForm.barrier_owner[i] || ''}
                              onChange={(e) => updatePbField(i, 'barrier_owner', e.target.value)}
                            />
                          </td>
                          <td>
                            {barrierForm.pb.length > 1 && (
                              <button 
                                type="button" 
                                className="btn-icon-action danger"
                                onClick={() => removePbRow(i)}
                              >
                                ✕
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Escalation Control Fields */}
                <div className="form-row-2">
                  <div>
                    <label className="form-label-styled">Escalation Factor</label>
                    <input 
                      type="text" 
                      className="form-input-styled" 
                      placeholder="e.g. Power Outage, Operator Error"
                      value={barrierForm.escalation_factor}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, escalation_factor: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">Escalation Control</label>
                    <input 
                      type="text" 
                      className="form-input-styled" 
                      placeholder="e.g. UPS System, Interlocks"
                      value={barrierForm.escalation_control}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, escalation_control: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="form-row-2">
                  <div>
                    <label className="form-label-styled">Available / New</label>
                    <select 
                      className="form-select-styled"
                      value={barrierForm.available_new}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, available_new: e.target.value }))}
                    >
                      <option value="Available">Available</option>
                      <option value="New">New</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label-styled">Type</label>
                    <select 
                      className="form-select-styled"
                      value={barrierForm.type}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, type: e.target.value }))}
                    >
                      <option value="Engg">Engineering (Engg)</option>
                      <option value="Adm">Administrative (Adm)</option>
                    </select>
                  </div>
                </div>

                {/* Risk Ratings */}
                <div className="form-row-3">
                  <div>
                    <label className="form-label-styled">C (Consequence)</label>
                    <input 
                      type="number" 
                      className="form-input-styled" 
                      value={barrierForm.c}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, c: e.target.value, r: Number(e.target.value) * Number(prev.p) }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">P (Probability)</label>
                    <input 
                      type="number" 
                      className="form-input-styled" 
                      value={barrierForm.p}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, p: e.target.value, r: Number(prev.c) * Number(e.target.value) }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">R (Risk Rating)</label>
                    <input 
                      type="number" 
                      className="form-input-styled" 
                      style={{ background: '#f1f5f9', cursor: 'not-allowed' }}
                      value={Number(barrierForm.c) * Number(barrierForm.p)}
                      readOnly 
                    />
                  </div>
                </div>

                {/* Recommendation */}
                <label className="form-label-styled">Recommendation for new barrier</label>
                <textarea 
                  className="form-textarea-styled" 
                  rows="2"
                  placeholder="Enter recommendation..."
                  value={barrierForm.recommendation}
                  onChange={(e) => setBarrierForm(prev => ({ ...prev, recommendation: e.target.value }))}
                ></textarea>

                <div className="form-row-3">
                  <div>
                    <label className="form-label-styled">C (Rec)</label>
                    <input 
                      type="number" 
                      className="form-input-styled" 
                      value={barrierForm.c_rec}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, c_rec: e.target.value, r_rec: Number(e.target.value) * Number(prev.p_rec) }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">P (Rec)</label>
                    <input 
                      type="number" 
                      className="form-input-styled" 
                      value={barrierForm.p_rec}
                      onChange={(e) => setBarrierForm(prev => ({ ...prev, p_rec: e.target.value, r_rec: Number(prev.c_rec) * Number(e.target.value) }))}
                    />
                  </div>
                  <div>
                    <label className="form-label-styled">R (Rec)</label>
                    <input 
                      type="number" 
                      className="form-input-styled" 
                      style={{ background: '#f1f5f9', cursor: 'not-allowed' }}
                      value={Number(barrierForm.c_rec) * Number(barrierForm.p_rec)}
                      readOnly 
                    />
                  </div>
                </div>

                <div className="bowtie-modal-footer">
                  <button 
                    type="button" 
                    className="btn-bowtie-secondary" 
                    onClick={() => setIsBarrierModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit" 
                    className="btn-bowtie-primary"
                  >
                    {editingBarrierId ? 'Update Barrier' : 'Save Barrier'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ---------------- FULL-PAGE THEORY VIEW ---------------- */}
        {viewMode === 'theory' && (
          <BowTieTheoryView onBackToHub={() => setViewMode('hub')} />
        )}

      </div>
    </StudyLayout>
  );
};

export default BowTieAnalysis;
