/**
 * saveCoordinator.js
 * Coordinates unsaved changes across the active worksheet/registry so that:
 * - Browser close/refresh warns when unsaved edits exist
 * - Logout and tab navigation flush and save pending/failed edits first
 */

let activeHandler = null;
let unloadListenerAttached = false;

const handleBeforeUnload = (e) => {
  if (activeHandler && typeof activeHandler.hasUnsavedChanges === 'function' && activeHandler.hasUnsavedChanges()) {
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
  return undefined;
};

export const registerActiveSaveHandler = (handler) => {
  activeHandler = handler;
  if (!unloadListenerAttached && typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload);
    unloadListenerAttached = true;
  }
  return () => {
    if (activeHandler === handler) {
      activeHandler = null;
    }
  };
};

export const hasActiveUnsavedChanges = () => {
  if (!activeHandler || typeof activeHandler.hasUnsavedChanges !== 'function') return false;
  return Boolean(activeHandler.hasUnsavedChanges());
};

/**
 * Blurs any active editable input, flushes pending/dirty saves via the active handler,
 * and asks for confirmation only if saving fails.
 * Returns true if safe to proceed with logout/navigation, false if user chooses to stay.
 */
export const flushBeforeAction = async (actionLabel = 'leave') => {
  if (!activeHandler) return true;

  try {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      const tag = document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement.isContentEditable) {
        document.activeElement.blur();
        await new Promise((resolve) => setTimeout(resolve, 35));
      }
    }

    if (typeof activeHandler.flushAndSave === 'function') {
      const result = await activeHandler.flushAndSave();
      if (result && result.ok === false) {
        const msg = result.error ? `\n\nReason: ${result.error}` : '';
        return window.confirm(
          `⚠️ Some changes could not be saved to the server.${msg}\n\nClick "OK" to ${actionLabel} anyway (unsaved edits may be lost), or "Cancel" to stay and click Save.`
        );
      }
    }
  } catch (err) {
    console.error('Error flushing unsaved changes:', err);
    return window.confirm(
      `⚠️ Unable to verify that all changes are saved.\n\nClick "OK" to ${actionLabel} anyway, or "Cancel" to stay.`
    );
  }

  return true;
};
