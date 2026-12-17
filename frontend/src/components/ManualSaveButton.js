import React from 'react';

/**
 * Reusable Manual Save button + status badge for worksheets and registries.
 */
const ManualSaveButton = ({
  saveState = 'idle',
  dirtyCount = 0,
  lastSavedAt = null,
  saveError = null,
  onSave,
  compact = false
}) => {
  const isSaving = saveState === 'saving';
  const isError = saveState === 'error';
  const isDirty = saveState === 'dirty' || dirtyCount > 0;
  const isSaved = saveState === 'saved';

  const bg = isError
    ? '#dc2626'
    : isDirty
      ? '#d97706'
      : isSaving
        ? '#2563eb'
        : '#059669';

  let label = 'Save';
  if (isSaving) label = 'Saving...';
  else if (isError) label = `Retry Save${dirtyCount > 0 ? ` (${dirtyCount})` : ''}`;
  else if (isDirty) label = `Save (${dirtyCount})`;
  else if (isSaved) label = 'Saved ✓';

  const timeStr = lastSavedAt
    ? lastSavedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '';

  const titleText = isError
    ? `Auto-save failed: ${saveError || 'Check connection'}. Click to save manually (Ctrl+S).`
    : isDirty
      ? `${dirtyCount} unsaved change(s). Click to save now (Ctrl+S).`
      : lastSavedAt
        ? `All changes saved at ${timeStr}. Click to force save (Ctrl+S).`
        : 'Save all worksheet changes manually (Ctrl+S)';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onSave}
        disabled={isSaving}
        title={titleText}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: compact ? '5px 10px' : '6px 12px',
          borderRadius: '6px',
          border: 'none',
          backgroundColor: bg,
          color: '#ffffff',
          fontSize: '12px',
          fontWeight: '700',
          cursor: isSaving ? 'wait' : 'pointer',
          boxShadow: isDirty || isError ? '0 0 0 2px rgba(251, 191, 36, 0.45)' : '0 1px 3px rgba(0,0,0,0.15)',
          transition: 'all 0.15s ease',
          whiteSpace: 'nowrap'
        }}
      >
        <span>{isSaving ? '⏳' : isError ? '⚠️' : '💾'}</span>
        <span>{label}</span>
      </button>
      {!compact && lastSavedAt && !isDirty && !isError && !isSaving && (
        <span style={{ fontSize: '11px', color: '#059669', fontWeight: '600', whiteSpace: 'nowrap' }}>
          Synced {timeStr}
        </span>
      )}
      {!compact && isError && (
        <span
          style={{
            fontSize: '11px',
            color: '#dc2626',
            fontWeight: '600',
            whiteSpace: 'nowrap',
            maxWidth: '220px',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
          title={saveError || 'Not saved'}
        >
          {saveError ? `Not saved: ${saveError}` : 'Not saved!'}
        </span>
      )}
    </div>
  );
};

export default ManualSaveButton;
