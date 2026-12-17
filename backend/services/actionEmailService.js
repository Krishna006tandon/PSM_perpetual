const nodemailer = require('nodemailer');
const TeamMember = require('../models/TeamMember');
const Study = require('../models/Study');
const User = require('../models/User');
const ColumnSetting = require('../models/ColumnSetting');

const DEFAULT_FRONTEND_URL = 'https://psm.perpetualsolutions.co.in';

const getFrontendUrl = () =>
  (process.env.FRONTEND_URL || DEFAULT_FRONTEND_URL).trim().replace(/\/+$/, '');

const escapeRegex = (str) => String(str || '').replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getMapOrObjEntries = (mapOrObj) => {
  if (!mapOrObj) return {};
  if (typeof mapOrObj.entries === 'function') return Object.fromEntries(mapOrObj.entries());
  return { ...mapOrObj };
};

const createMailTransporter = () => {
  const user = process.env.EMAIL_USER || process.env.SMTP_USER;
  const pass = process.env.EMAIL_PASS || process.env.SMTP_PASS;
  if (!user || !pass) return null;

  return nodemailer.createTransport({
    service: 'gmail',
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    auth: { user, pass }
  });
};

/**
 * Resolve email address for a responsible person assigned to an action item.
 */
async function resolveResponsibleRecipient({ studyId, companyCode, assigneeName }) {
  const cleanName = String(assigneeName || '').trim();
  if (!cleanName || cleanName.toLowerCase() === 'unassigned') {
    return { email: '', name: cleanName };
  }

  const nameRegex = new RegExp(`^${escapeRegex(cleanName)}$`, 'i');

  if (studyId) {
    const member = await TeamMember.findOne({
      studyId,
      fullName: { $regex: nameRegex }
    })
      .select('fullName email designation department')
      .lean();
    if (member && String(member.email || '').trim()) {
      return {
        email: String(member.email).trim(),
        name: member.fullName || cleanName
      };
    }
  }

  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanName)) {
    return { email: cleanName, name: cleanName };
  }

  if (companyCode) {
    const user = await User.findOne({
      companyCode,
      name: { $regex: nameRegex }
    })
      .select('name email')
      .lean();
    if (user && String(user.email || '').trim()) {
      return {
        email: String(user.email).trim(),
        name: user.name || cleanName
      };
    }

    const companyMember = await TeamMember.findOne({
      companyCode,
      fullName: { $regex: nameRegex }
    })
      .select('fullName email')
      .lean();
    if (companyMember && String(companyMember.email || '').trim()) {
      return {
        email: String(companyMember.email).trim(),
        name: companyMember.fullName || cleanName
      };
    }
  }

  return { email: '', name: cleanName };
}

/**
 * Build subject, HTML, and text content for an Action Tracking assignment or reminder email.
 */
function buildActionEmailContent({
  scenario,
  study,
  actionColumns = [],
  recipientName,
  assignedBy,
  mode = 'assigned',
  customMessage = '',
  frontendUrl = getFrontendUrl()
}) {
  const actionData = getMapOrObjEntries(scenario?.actionTrackingData);
  const dueDate = String(actionData.dueDate || '').trim() || 'Not set';
  const status = String(scenario?.status || '').trim() || 'Open';
  const recommendation = String(scenario?.additionalProtection || '').trim() || 'N/A';
  const recNo = String(scenario?.recommendationNo || '').trim();
  const remarks = String(scenario?.remarks || '').trim();
  const nodeDesc = String(scenario?.nodeId?.description || '').trim();
  const devAuto = String(scenario?.deviationId?.deviationAuto || '').trim();
  const devCombo = [scenario?.deviationId?.guidewords, scenario?.deviationId?.parameter]
    .filter(Boolean)
    .join(' ')
    .trim();
  const deviationText = devAuto || devCombo;
  const causeText = String(scenario?.causeId?.description || '').trim();
  const consImmediate = String(scenario?.consequencesImmediate || '').trim();
  const consUltimate = String(scenario?.consequencesUltimate || '').trim();
  const consequencesText = [consImmediate, consUltimate].filter(Boolean).join(' → ');
  const safeguardsText = String(scenario?.presentProtection || '').trim();

  const studyName = String(study?.studyName || study?.projectName || 'PHA Study').trim();
  const facilityLine = [study?.facility, study?.plantUnit].filter(Boolean).join(' / ');
  const actorName = String(assignedBy?.name || assignedBy?.email || 'Project Team').trim();
  const actorEmail = String(assignedBy?.email || '').trim();
  const actorDisplay = actorEmail && actorEmail !== actorName
    ? `${actorName} (${actorEmail})`
    : actorName;

  const isReminder = mode === 'reminder';
  const badgeLabel = isReminder ? 'DUE DATE REMINDER' : 'NEW ACTION ASSIGNED';
  const accentColor = isReminder ? '#d97706' : '#028090';
  const recLabel = recNo ? `[${recNo}] ${recommendation}` : recommendation;
  const shortRec = recommendation.length > 65 ? `${recommendation.slice(0, 62)}...` : recommendation;

  const subject = isReminder
    ? `⏰ Action Reminder: ${recNo ? `[${recNo}] ` : ''}${shortRec} (${studyName})`
    : `📌 Action Assigned to You: ${recNo ? `[${recNo}] ` : ''}${shortRec} (${studyName})`;

  const colLabelMap = new Map();
  (actionColumns || []).forEach((col) => {
    if (col?.id && col?.label) colLabelMap.set(col.id, col.label);
  });

  const extraFields = Object.entries(actionData)
    .filter(([key, val]) => (
      key !== 'assignAction' &&
      key !== 'dueDate' &&
      val !== undefined &&
      val !== null &&
      String(val).trim() !== ''
    ))
    .map(([key, val]) => ({
      label: colLabelMap.get(key) || key,
      value: String(val).trim()
    }));

  const detailRows = [
    { label: 'Study / Project', value: studyName },
    study?.phaType ? { label: 'Study Type', value: study.phaType } : null,
    facilityLine ? { label: 'Facility / Unit', value: facilityLine } : null,
    nodeDesc ? { label: 'Node', value: nodeDesc } : null,
    deviationText ? { label: 'Deviation', value: deviationText } : null,
    causeText ? { label: 'Cause', value: causeText } : null,
    consequencesText ? { label: 'Consequences', value: consequencesText } : null,
    safeguardsText ? { label: 'Existing Safeguards', value: safeguardsText } : null,
    { label: 'Responsible Person', value: recipientName || actionData.assignAction || 'Assigned Owner' },
    { label: 'Due Date', value: dueDate },
    { label: 'Current Status', value: status },
    remarks ? { label: 'Remarks', value: remarks } : null,
    ...extraFields,
    { label: isReminder ? 'Reminder Sent By' : 'Assigned By', value: actorDisplay }
  ].filter(Boolean);

  const htmlRows = detailRows
    .map(
      (row) => `
      <tr>
        <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; width: 170px; vertical-align: top;"><strong>${escapeHtml(row.label)}</strong></td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #0f172a; vertical-align: top;">${escapeHtml(row.value)}</td>
      </tr>`
    )
    .join('');

  const introSentence = isReminder
    ? `This is a reminder regarding an action item assigned to you in <strong>${escapeHtml(studyName)}</strong>.`
    : `You have been assigned as the <strong>Responsible Person</strong> for the following action item in <strong>${escapeHtml(studyName)}</strong>.`;

  const customNoteBlock = customMessage && String(customMessage).trim()
    ? `
      <div style="background: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #d97706; border-radius: 6px; padding: 12px 14px; margin: 16px 0; color: #92400e;">
        <strong>Message from ${escapeHtml(actorName)}:</strong><br />
        ${escapeHtml(String(customMessage).trim())}
      </div>`
    : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 660px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #ffffff; color: #1e293b;">
      <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); color: #ffffff; padding: 20px 24px;">
        <div style="display: inline-block; background: ${accentColor}; color: #ffffff; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 0.5px;">
          ${badgeLabel}
        </div>
        <h2 style="margin: 10px 0 4px 0; font-size: 1.25rem; color: #ffffff;">PS-MagnaShield Action Tracking</h2>
        <p style="margin: 0; color: #cbd5e1; font-size: 0.9rem;">${escapeHtml(studyName)}</p>
      </div>

      <div style="padding: 24px; line-height: 1.55;">
        <p style="margin-top: 0;">Hello <strong>${escapeHtml(recipientName || 'Team Member')}</strong>,</p>
        <p>${introSentence}</p>

        <div style="background: #f0fdfa; border: 1px solid #99f6e4; border-left: 4px solid #028090; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
          <div style="font-size: 11px; font-weight: 700; color: #0f766e; text-transform: uppercase; margin-bottom: 4px;">
            Action Item / Recommendation${recNo ? ` (${escapeHtml(recNo)})` : ''}
          </div>
          <div style="font-size: 0.98rem; font-weight: 600; color: #0f172a; white-space: pre-wrap;">${escapeHtml(recommendation)}</div>
        </div>

        ${customNoteBlock}

        <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          ${htmlRows}
        </table>

        <div style="text-align: center; margin-top: 24px;">
          <a href="${escapeHtml(frontendUrl)}" style="display: inline-block; padding: 12px 26px; background: linear-gradient(135deg, #028090 0%, #00a896 100%); color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 0.95rem;">
            Open Action Tracking Portal →
          </a>
        </div>
      </div>

      <div style="background: #f1f5f9; padding: 12px 24px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0;">
        Sent automatically by Perpetual PSM • Please log in to update status or remarks
      </div>
    </div>
  `;

  const textLines = [
    `Hello ${recipientName || 'Team Member'},`,
    '',
    isReminder
      ? `Reminder for an action item assigned to you in ${studyName}:`
      : `You have been assigned as the Responsible Person for an action item in ${studyName}:`,
    '',
    `Recommendation: ${recLabel}`,
    ...detailRows.map((r) => `${r.label}: ${r.value}`),
    customMessage ? `Note: ${String(customMessage).trim()}` : '',
    '',
    `Open Portal: ${frontendUrl}`
  ].filter((line) => line !== undefined);

  return {
    subject,
    html,
    text: textLines.join('\n')
  };
}

/**
 * Send email notification to the assigned Responsible Person with full action item details.
 */
async function sendActionNotificationEmail({
  scenario,
  assigneeName,
  assignedBy,
  mode = 'assigned',
  customMessage = ''
}) {
  const cleanAssignee = String(assigneeName || '').trim();
  if (!scenario || !cleanAssignee || cleanAssignee.toLowerCase() === 'unassigned') {
    return { sent: false, skipped: true, reason: 'No responsible person assigned', recipientEmail: '', recipientName: cleanAssignee };
  }

  try {
    const [recipient, study, colSetting] = await Promise.all([
      resolveResponsibleRecipient({
        studyId: scenario.studyId,
        companyCode: scenario.companyCode,
        assigneeName: cleanAssignee
      }),
      scenario.studyId
        ? Study.findById(scenario.studyId).select('studyName projectName facility plantUnit phaType').lean()
        : Promise.resolve(null),
      scenario.studyId
        ? ColumnSetting.findOne({ studyId: scenario.studyId, registryType: 'actions' }).select('columns').lean()
        : Promise.resolve(null)
    ]);

    if (!recipient.email) {
      return {
        sent: false,
        reason: `No email address found for "${cleanAssignee}" in Team Members`,
        recipientEmail: '',
        recipientName: recipient.name || cleanAssignee
      };
    }

    const transporter = createMailTransporter();
    if (!transporter) {
      return {
        sent: false,
        reason: 'Email server credentials (EMAIL_USER / EMAIL_PASS) are not configured',
        recipientEmail: recipient.email,
        recipientName: recipient.name
      };
    }

    const sender = process.env.EMAIL_USER || process.env.SMTP_USER;
    const { subject, html, text } = buildActionEmailContent({
      scenario,
      study,
      actionColumns: colSetting?.columns || [],
      recipientName: recipient.name,
      assignedBy,
      mode,
      customMessage
    });

    await transporter.sendMail({
      from: `"PS-MagnaShield Action Tracking" <${sender}>`,
      to: recipient.email,
      subject,
      text,
      html
    });

    console.log(`✅ [ActionEmail] ${mode} notification sent to ${recipient.email} for scenario ${scenario._id}`);
    return {
      sent: true,
      recipientEmail: recipient.email,
      recipientName: recipient.name
    };
  } catch (err) {
    console.error(`❌ [ActionEmail] Failed sending ${mode} email for scenario ${scenario._id}:`, err.message);
    return {
      sent: false,
      reason: err.message || 'Email delivery failed',
      recipientEmail: '',
      recipientName: cleanAssignee
    };
  }
}

module.exports = {
  resolveResponsibleRecipient,
  buildActionEmailContent,
  sendActionNotificationEmail
};
