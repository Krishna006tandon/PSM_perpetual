/**
 * Renders a high-resolution graphical Bow-Tie Diagram onto an offscreen HTML5 Canvas
 * matching the classic Bow-Tie layout:
 *  - Top: Title + Hazard Box
 *  - Center: Top Event Circle (Red)
 *  - Left Wing: Threats (Blue) -> Preventive Barriers (Gold cards with Blue Tag/Owner header) -> Escalation Factor/Control branches
 *  - Right Wing: Mitigative Barriers (Gold cards with Teal Tag/Owner header) -> Escalation Factor/Control branches -> Consequences (Purple)
 */

function wrapText(ctx, text, maxWidth, maxLines = 4) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        // Append remaining words truncated
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (ctx.measureText(clipped + '…').width > maxWidth && clipped.length > 3) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(clipped.length < rest.length ? `${clipped}…` : clipped);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke, lineWidth = 1.5) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawCenteredLines(ctx, lines, cx, cy, lineHeight, color = '#0F172A', font = '11px Calibri, Arial, sans-serif') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const totalH = lines.length * lineHeight;
  const startY = cy - totalH / 2 + lineHeight / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, cx, startY + idx * lineHeight);
  });
}

function drawBarrierCard(ctx, x, y, w, h, barrier, isCause) {
  const headerH = 22;
  const headerBg = isCause ? '#1D4ED8' : '#0D9488';
  const bodyBg = '#FEF08A';
  const borderCol = '#CA8A04';

  // Outer card
  drawRoundedRect(ctx, x, y, w, h, 4, bodyBg, borderCol, 1.5);

  // Top header strip (Tag No | Owner)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + 4, y);
  ctx.lineTo(x + w - 4, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + 4);
  ctx.lineTo(x + w, y + headerH);
  ctx.lineTo(x, y + headerH);
  ctx.lineTo(x, y + 4);
  ctx.quadraticCurveTo(x, y, x + 4, y);
  ctx.closePath();
  ctx.fillStyle = headerBg;
  ctx.fill();
  ctx.restore();

  const headerText = [barrier.uniqueNo, barrier.tagNo, barrier.owner].filter(Boolean).join(' | ') || (isCause ? 'Preventive (PB)' : 'Mitigative (MB)');
  ctx.font = 'bold 10px Calibri, Arial, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hLines = wrapText(ctx, headerText, w - 10, 1);
  ctx.fillText(hLines[0], x + w / 2, y + headerH / 2);

  // Body description
  ctx.font = '11px Calibri, Arial, sans-serif';
  const bodyLines = wrapText(ctx, barrier.description, w - 14, 4);
  drawCenteredLines(ctx, bodyLines, x + w / 2, y + headerH + (h - headerH) / 2, 14, '#0F172A', '11px Calibri, Arial, sans-serif');

  // Escalation Factor / Control hanging below if present
  let curY = y + h;
  if (barrier.escalation_factor) {
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, curY);
    ctx.lineTo(x + w / 2, curY + 14);
    ctx.stroke();
    curY += 14;

    const efW = w - 10;
    const efH = 38;
    const efX = x + 5;
    drawRoundedRect(ctx, efX, curY, efW, efH, 4, '#FED7AA', '#EA580C', 1.2);
    ctx.font = 'bold 9px Calibri, Arial, sans-serif';
    ctx.fillStyle = '#9A3412';
    ctx.textAlign = 'center';
    ctx.fillText('Escalation Factor', efX + efW / 2, curY + 9);
    ctx.font = '10px Calibri, Arial, sans-serif';
    const efLines = wrapText(ctx, barrier.escalation_factor, efW - 10, 2);
    drawCenteredLines(ctx, efLines, efX + efW / 2, curY + 25, 11, '#431407', '10px Calibri, Arial, sans-serif');
    curY += efH;

    if (barrier.escalation_control) {
      ctx.beginPath();
      ctx.moveTo(x + w / 2, curY);
      ctx.lineTo(x + w / 2, curY + 12);
      ctx.stroke();
      curY += 12;

      const ecH = 38;
      drawRoundedRect(ctx, efX, curY, efW, ecH, 4, '#FEF9C3', '#CA8A04', 1.2);
      ctx.font = 'bold 9px Calibri, Arial, sans-serif';
      ctx.fillStyle = '#854D0E';
      ctx.fillText('Escalation Control', efX + efW / 2, curY + 9);
      ctx.font = '10px Calibri, Arial, sans-serif';
      const ecLines = wrapText(ctx, barrier.escalation_control, efW - 10, 2);
      drawCenteredLines(ctx, ecLines, efX + efW / 2, curY + 25, 11, '#0F172A', '10px Calibri, Arial, sans-serif');
    }
  }
}

export function renderBowTieDiagramPng(targetBowtie) {
  if (!targetBowtie) return null;

  const barriers = targetBowtie.barriers || [];
  const causeBarriers = barriers.filter(b => b.barrier_type === 'cause');
  const consBarriers = barriers.filter(b => b.barrier_type === 'consequence');

  const groupBranches = (list, fallbackLabel, groupPrefix, barrierPrefix, explicitBranchNames = []) => {
    const map = new Map();
    const branches = [];
    list.forEach(b => {
      const name = (b.threat_or_consequence_name || fallbackLabel).trim();
      if (!map.has(name)) {
        const br = { uniqueNo: `${groupPrefix}${branches.length + 1}`, name, barriers: [] };
        map.set(name, br);
        branches.push(br);
      }
      const targetBranch = map.get(name);
      const items = (b.pb && b.pb.length > 0) ? b.pb : [''];
      items.forEach((desc, idx) => {
        if (!desc && !(b.pb_tag_no && b.pb_tag_no[idx])) return;
        const barIdx = targetBranch.barriers.length + 1;
        targetBranch.barriers.push({
          uniqueNo: `${barrierPrefix}${targetBranch.uniqueNo.slice(1)}.${barIdx}`,
          description: desc || 'Barrier',
          tagNo: (b.pb_tag_no && b.pb_tag_no[idx]) ? b.pb_tag_no[idx] : '',
          owner: (b.barrier_owner && b.barrier_owner[idx]) ? b.barrier_owner[idx] : '',
          escalation_factor: idx === 0 ? (b.escalation_factor || '') : '',
          escalation_control: idx === 0 ? (b.escalation_control || '') : ''
        });
      });
    });

    const seenLower = new Set(branches.map(br => String(br.name || '').trim().toLowerCase()));
    (explicitBranchNames || []).forEach((rawName) => {
      const cleanName = String(rawName || '').trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (seenLower.has(key)) return;
      seenLower.add(key);
      branches.push({
        uniqueNo: `${groupPrefix}${branches.length + 1}`,
        name: cleanName,
        barriers: []
      });
    });

    if (branches.length === 0) {
      branches.push({ uniqueNo: `${groupPrefix}1`, name: fallbackLabel, barriers: [] });
    }
    return branches;
  };

  const threatDefaults = [
    ...(Array.isArray(targetBowtie.defaultThreatNames) ? targetBowtie.defaultThreatNames : []),
    targetBowtie.defaultThreatName
  ].filter(Boolean);
  const consDefaults = [
    ...(Array.isArray(targetBowtie.defaultConsequenceNames) ? targetBowtie.defaultConsequenceNames : []),
    targetBowtie.defaultConsequenceName
  ].filter(Boolean);

  const causeBranches = groupBranches(causeBarriers, 'Threat / Cause', 'T', 'PB', threatDefaults);
  const consBranches = groupBranches(consBarriers, 'Consequence / Final Effect', 'C', 'MB', consDefaults);

  const maxPB = Math.max(1, ...causeBranches.map(b => b.barriers.length));
  const maxMB = Math.max(1, ...consBranches.map(b => b.barriers.length));

  // Layout geometry
  const PAD_X = 40;
  const TOP_HEADER_H = 145;
  const BOX_W = 175;
  const BOX_H = 84;
  const GAP_X = 28;
  const SPINE_GAP = 70;
  const CENTER_CIRCLE_R = 76;

  const getBranchHeight = (branch) => {
    const hasEsc = branch.barriers.some(b => b.escalation_factor);
    const hasEscCtrl = branch.barriers.some(b => b.escalation_factor && b.escalation_control);
    if (hasEscCtrl) return BOX_H + 115;
    if (hasEsc) return BOX_H + 65;
    return BOX_H + 34;
  };

  const leftTotalH = causeBranches.reduce((sum, br) => sum + getBranchHeight(br), 0);
  const rightTotalH = consBranches.reduce((sum, br) => sum + getBranchHeight(br), 0);
  const contentH = Math.max(leftTotalH, rightTotalH, CENTER_CIRCLE_R * 2 + 60);

  const leftWingW = BOX_W + GAP_X + maxPB * (BOX_W + GAP_X);
  const rightWingW = maxMB * (BOX_W + GAP_X) + GAP_X + BOX_W;
  const canvasW = PAD_X * 2 + leftWingW + SPINE_GAP * 2 + CENTER_CIRCLE_R * 2 + rightWingW;
  const canvasH = TOP_HEADER_H + contentH + 60;

  const scale = 2; // High-DPI crispness
  const canvas = document.createElement('canvas');
  canvas.width = canvasW * scale;
  canvas.height = canvasH * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const centerX = PAD_X + leftWingW + SPINE_GAP + CENTER_CIRCLE_R;
  const centerY = TOP_HEADER_H + contentH / 2;

  // Title
  ctx.font = 'bold 18px Calibri, Arial, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`BOW-TIE DIAGRAM FOR ${(targetBowtie.eventName || 'TOP EVENT').toUpperCase()}`, centerX, 26);

  // Sub-headers
  ctx.font = 'bold 13px Calibri, Arial, sans-serif';
  ctx.fillStyle = '#1D4ED8';
  ctx.fillText('PREVENTIVE BARRIERS (PB)', PAD_X + leftWingW / 2, 56);
  ctx.fillStyle = '#0D9488';
  ctx.fillText('MITIGATIVE BARRIERS (MB)', centerX + CENTER_CIRCLE_R + SPINE_GAP + rightWingW / 2, 56);

  // Hazard Box above Top Event
  const hazW = 240;
  const hazH = 54;
  const hazX = centerX - hazW / 2;
  const hazY = 66;
  drawRoundedRect(ctx, hazX, hazY, hazW, hazH, 6, '#FED7AA', '#EA580C', 2);
  ctx.font = 'bold 10px Calibri, Arial, sans-serif';
  ctx.fillStyle = '#9A3412';
  ctx.fillText('HAZARD', centerX, hazY + 12);
  ctx.font = '11px Calibri, Arial, sans-serif';
  const hazLines = wrapText(ctx, targetBowtie.hazardDescription || targetBowtie.eventName || 'Process Hazard', hazW - 16, 2);
  drawCenteredLines(ctx, hazLines, centerX, hazY + 34, 13, '#431407', '11px Calibri, Arial, sans-serif');

  // Connector from Hazard to Top Event circle
  ctx.strokeStyle = '#9A3412';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX, hazY + hazH);
  ctx.lineTo(centerX, centerY - CENTER_CIRCLE_R);
  ctx.stroke();

  // Left Wing (Threats -> PBs -> Spine -> Top Event)
  const leftSpineX = centerX - CENTER_CIRCLE_R - SPINE_GAP / 2;
  let curLeftY = TOP_HEADER_H + (contentH - leftTotalH) / 2;
  const leftAnchors = [];

  causeBranches.forEach((br) => {
    const brH = getBranchHeight(br);
    const midY = curLeftY + BOX_H / 2;
    leftAnchors.push(midY);

    // Connector line from Threat box to Left Spine
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(PAD_X + BOX_W, midY);
    ctx.lineTo(leftSpineX, midY);
    ctx.stroke();

    // Threat Box (Blue)
    drawRoundedRect(ctx, PAD_X, curLeftY, BOX_W, BOX_H, 6, '#DBEAFE', '#1D4ED8', 2);
    ctx.font = 'bold 10px Calibri, Arial, sans-serif';
    ctx.fillStyle = '#1E3A8A';
    ctx.textAlign = 'center';
    ctx.fillText(`THREAT (${br.uniqueNo || ''})`, PAD_X + BOX_W / 2, curLeftY + 12);
    const tLines = wrapText(ctx, br.name, BOX_W - 14, 4);
    drawCenteredLines(ctx, tLines, PAD_X + BOX_W / 2, curLeftY + 48, 13, '#0F172A', '11px Calibri, Arial, sans-serif');

    // Preventive Barrier Cards
    br.barriers.forEach((bItem, bIdx) => {
      const bx = PAD_X + BOX_W + GAP_X + bIdx * (BOX_W + GAP_X);
      drawBarrierCard(ctx, bx, curLeftY, BOX_W, BOX_H, bItem, true);
    });

    curLeftY += brH;
  });

  // Left Spine vertical + horizontal into Top Event
  if (leftAnchors.length > 0) {
    ctx.strokeStyle = '#1D4ED8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftSpineX, leftAnchors[0]);
    ctx.lineTo(leftSpineX, leftAnchors[leftAnchors.length - 1]);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(leftSpineX, centerY);
    ctx.lineTo(centerX - CENTER_CIRCLE_R, centerY);
    ctx.stroke();
  }

  // Right Wing (Top Event -> Spine -> MBs -> Consequences)
  const rightSpineX = centerX + CENTER_CIRCLE_R + SPINE_GAP / 2;
  let curRightY = TOP_HEADER_H + (contentH - rightTotalH) / 2;
  const rightAnchors = [];
  const consStartX = centerX + CENTER_CIRCLE_R + SPINE_GAP;
  const consBoxX = consStartX + maxMB * (BOX_W + GAP_X);

  consBranches.forEach((br) => {
    const brH = getBranchHeight(br);
    const midY = curRightY + BOX_H / 2;
    rightAnchors.push(midY);

    // Connector line from Right Spine to Consequence box
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rightSpineX, midY);
    ctx.lineTo(consBoxX, midY);
    ctx.stroke();

    // Mitigative Barrier Cards
    br.barriers.forEach((bItem, bIdx) => {
      const bx = consStartX + bIdx * (BOX_W + GAP_X);
      drawBarrierCard(ctx, bx, curRightY, BOX_W, BOX_H, bItem, false);
    });

    // Consequence / Final Effect Box (Purple)
    drawRoundedRect(ctx, consBoxX, curRightY, BOX_W, BOX_H, 6, '#F3E8FF', '#7C3AED', 2);
    ctx.font = 'bold 10px Calibri, Arial, sans-serif';
    ctx.fillStyle = '#5B21B6';
    ctx.textAlign = 'center';
    ctx.fillText(`CONSEQUENCE (${br.uniqueNo || ''})`, consBoxX + BOX_W / 2, curRightY + 12);
    const cLines = wrapText(ctx, br.name, BOX_W - 14, 4);
    drawCenteredLines(ctx, cLines, consBoxX + BOX_W / 2, curRightY + 48, 13, '#0F172A', '11px Calibri, Arial, sans-serif');

    curRightY += brH;
  });

  // Right Spine vertical + horizontal from Top Event
  if (rightAnchors.length > 0) {
    ctx.strokeStyle = '#7C3AED';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rightSpineX, rightAnchors[0]);
    ctx.lineTo(rightSpineX, rightAnchors[rightAnchors.length - 1]);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(centerX + CENTER_CIRCLE_R, centerY);
    ctx.lineTo(rightSpineX, centerY);
    ctx.stroke();
  }

  // Central Top Event Circle (Red)
  ctx.beginPath();
  ctx.arc(centerX, centerY, CENTER_CIRCLE_R, 0, Math.PI * 2);
  ctx.fillStyle = '#FEE2E2';
  ctx.fill();
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = 'bold 10px Calibri, Arial, sans-serif';
  ctx.fillStyle = '#991B1B';
  ctx.textAlign = 'center';
  ctx.fillText('TOP EVENT', centerX, centerY - CENTER_CIRCLE_R + 20);

  const teLines = wrapText(ctx, targetBowtie.eventName || 'Top Event', CENTER_CIRCLE_R * 1.55, 5);
  drawCenteredLines(ctx, teLines, centerX, centerY + 6, 14, '#7F1D1D', 'bold 11px Calibri, Arial, sans-serif');

  return {
    base64: canvas.toDataURL('image/png'),
    width: canvasW,
    height: canvasH
  };
}
