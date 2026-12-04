import { useState, useRef, useEffect, useCallback } from 'react';
import { registerActiveSaveHandler } from './saveCoordinator';

/**
 * Helper to verify fetch Response (or array of Responses) succeeded.
 */
export const assertResponsesOk = async (result) => {
  const list = Array.isArray(result) ? result : [result];
  for (const item of list) {
    if (item && typeof item.ok === 'boolean' && !item.ok) {
      let msg = `Server returned HTTP ${item.status}`;
      try {
        const cloned = typeof item.clone === 'function' ? item.clone() : item;
        const body = await cloned.json();
        if (body?.message || body?.error) msg = body.message || body.error;
      } catch (_) {}
      throw new Error(msg);
    }
  }
  return result;
};

/**
 * Reusable manual save + autosave tracking hook for editable worksheets and registries.
 */
export function useManualSave({ enabled = true } = {}) {
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
  const [dirtyCount, setDirtyCount] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [saveError, setSaveError] = useState(null);

  const dirtySavesRef = useRef(new Map()); // key -> async () => boolean
  const inFlightRef = useRef(new Set());   // active Promises

  const syncCounts = useCallback((nextExplicitState = null) => {
    const count = dirtySavesRef.current.size;
    setDirtyCount(count);
    if (nextExplicitState) {
      setSaveState(nextExplicitState);
    } else if (inFlightRef.current.size > 0) {
      setSaveState('saving');
    } else if (count > 0) {
      setSaveState((prev) => (prev === 'error' ? 'error' : 'dirty'));
    } else {
      setSaveState((prev) => (prev === 'idle' ? 'idle' : 'saved'));
    }
  }, []);

  /**
   * Mark an entity/field as having unsaved local edits and register a fallback saveFn.
   */
  const markDirty = useCallback((key, saveFn) => {
    if (!enabled || !key) return;
    dirtySavesRef.current.set(key, saveFn);
    setSaveError(null);
    setDirtyCount(dirtySavesRef.current.size);
    if (inFlightRef.current.size === 0) {
      setSaveState('dirty');
    }
  }, [enabled]);

  const clearDirty = useCallback((key) => {
    if (!key) return;
    if (dirtySavesRef.current.delete(key)) {
      setDirtyCount(dirtySavesRef.current.size);
      if (dirtySavesRef.current.size === 0 && inFlightRef.current.size === 0) {
        setSaveError(null);
        setSaveState((prev) => (prev === 'idle' ? 'idle' : 'saved'));
      }
    }
  }, []);

  /**
   * Wrap an autosave Promise (e.g., from onBlur) so failures keep the item dirty
   * and successes clear it and update the "Saved" status.
   */
  const trackAutoSave = useCallback((key, promiseOrFactory) => {
    const runPromise = (async () => {
      try {
        const res = typeof promiseOrFactory === 'function' ? await promiseOrFactory() : await promiseOrFactory;
        await assertResponsesOk(res);
        if (key) {
          dirtySavesRef.current.delete(key);
        }
        setSaveError(null);
        if (dirtySavesRef.current.size === 0) {
          setLastSavedAt(new Date());
        }
        return true;
      } catch (err) {
        if (key && !dirtySavesRef.current.has(key) && typeof promiseOrFactory === 'function') {
          dirtySavesRef.current.set(key, promiseOrFactory);
        }
        const msg = err?.message || 'Save failed';
        setSaveError(msg);
        setSaveState('error');
        throw err;
      }
    })();

    inFlightRef.current.add(runPromise);
    setSaveState('saving');

    runPromise
      .finally(() => {
        inFlightRef.current.delete(runPromise);
        setDirtyCount(dirtySavesRef.current.size);
        if (inFlightRef.current.size === 0) {
          if (dirtySavesRef.current.size > 0) {
            setSaveState((prev) => (prev === 'error' ? 'error' : 'dirty'));
          } else {
            setSaveState((prev) => (prev === 'error' ? 'error' : 'saved'));
          }
        }
      })
      .catch(() => {});

    return runPromise;
  }, []);

  /**
   * Manually flush any active input blur, await in-flight requests, and save all remaining dirty items.
   */
  const handleManualSave = useCallback(async () => {
    if (!enabled) return { ok: true };

    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      const tag = document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement.isContentEditable) {
        document.activeElement.blur();
        await new Promise((resolve) => setTimeout(resolve, 35));
      }
    }

    setSaveState('saving');
    setSaveError(null);

    if (inFlightRef.current.size > 0) {
      await Promise.allSettled(Array.from(inFlightRef.current));
    }

    const entries = Array.from(dirtySavesRef.current.entries());
    let firstError = null;

    for (const [key, saveFn] of entries) {
      if (typeof saveFn !== 'function') {
        dirtySavesRef.current.delete(key);
        continue;
      }
      try {
        const res = await saveFn();
        await assertResponsesOk(res);
        dirtySavesRef.current.delete(key);
      } catch (err) {
        if (!firstError) firstError = err?.message || 'Save failed';
      }
    }

    setDirtyCount(dirtySavesRef.current.size);

    if (firstError || dirtySavesRef.current.size > 0) {
      setSaveError(firstError || 'Some changes could not be saved.');
      setSaveState('error');
      return { ok: false, error: firstError || 'Some changes could not be saved.' };
    }

    setLastSavedAt(new Date());
    setSaveState('saved');
    return { ok: true };
  }, [enabled]);

  // Ctrl+S / Cmd+S shortcut for Manual Save
  useEffect(() => {
    if (!enabled) return undefined;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleManualSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, handleManualSave]);

  // Register with global saveCoordinator for Logout / Navigation protection
  useEffect(() => {
    if (!enabled) return undefined;
    return registerActiveSaveHandler({
      flushAndSave: handleManualSave,
      hasUnsavedChanges: () => dirtySavesRef.current.size > 0 || inFlightRef.current.size > 0
    });
  }, [enabled, handleManualSave]);

  return {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    clearDirty,
    trackAutoSave,
    handleManualSave,
    syncCounts
  };
}
