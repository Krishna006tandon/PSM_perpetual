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
export function useManualSave({ enabled = true, autoSaveDelayMs = 1800 } = {}) {
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
  const [dirtyCount, setDirtyCount] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [saveError, setSaveError] = useState(null);

  const dirtySavesRef = useRef(new Map()); // key -> async () => Response
  const dirtyVersionsRef = useRef(new Map()); // key -> monotonic edit counter
  const debounceTimersRef = useRef(new Map()); // key -> timeoutId
  const inFlightRef = useRef(new Set());   // active Promises
  const keyChainsRef = useRef(new Map());  // key -> tail Promise for per-key serialization
  const manualSaveQueueRef = useRef(Promise.resolve());
  const lastErrorRef = useRef(null);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  const clearDebounceTimer = useCallback((key) => {
    if (!key) return;
    const timer = debounceTimersRef.current.get(key);
    if (timer) {
      clearTimeout(timer);
      debounceTimersRef.current.delete(key);
    }
  }, []);

  useEffect(() => {
    const timers = debounceTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const syncCounts = useCallback((nextExplicitState = null) => {
    const count = dirtySavesRef.current.size;
    setDirtyCount(count);
    if (nextExplicitState) {
      setSaveState(nextExplicitState);
    } else if (inFlightRef.current.size > 0) {
      setSaveState('saving');
    } else if (lastErrorRef.current) {
      setSaveState('error');
    } else if (count > 0) {
      setSaveState('dirty');
    } else {
      setSaveState((prev) => (prev === 'idle' ? 'idle' : 'saved'));
    }
  }, []);

  const enqueueKeySave = useCallback((key, taskFn) => {
    if (!key) return taskFn();
    const prev = keyChainsRef.current.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(() => taskFn());
    keyChainsRef.current.set(key, next);
    next.finally(() => {
      if (keyChainsRef.current.get(key) === next) {
        keyChainsRef.current.delete(key);
      }
    }).catch(() => {});
    return next;
  }, []);

  /**
   * Wrap an autosave Promise (e.g., from onBlur) so failures keep the item dirty
   * and successes clear it only if no newer edits arrived while saving.
   * Serializes saves per key so an older request can never overwrite a newer edit on the server.
   */
  const trackAutoSave = useCallback((key, promiseOrFactory) => {
    clearDebounceTimer(key);
    const startVer = key ? (dirtyVersionsRef.current.get(key) || 0) : 0;

    const runPromise = enqueueKeySave(key, async () => {
      try {
        const res = typeof promiseOrFactory === 'function' ? await promiseOrFactory() : await promiseOrFactory;
        await assertResponsesOk(res);
        if (key) {
          const currentVer = dirtyVersionsRef.current.get(key) || 0;
          if (currentVer === startVer) {
            dirtySavesRef.current.delete(key);
          }
        }
        if (dirtySavesRef.current.size === 0) {
          lastErrorRef.current = null;
          setSaveError(null);
          setLastSavedAt(new Date());
        }
        return true;
      } catch (err) {
        if (key && !dirtySavesRef.current.has(key) && typeof promiseOrFactory === 'function') {
          dirtySavesRef.current.set(key, promiseOrFactory);
        }
        const msg = err?.message || 'Save failed';
        lastErrorRef.current = msg;
        setSaveError(msg);
        setSaveState('error');
        throw err;
      }
    });

    inFlightRef.current.add(runPromise);
    setSaveState('saving');

    runPromise
      .finally(() => {
        inFlightRef.current.delete(runPromise);
        setDirtyCount(dirtySavesRef.current.size);
        if (inFlightRef.current.size === 0) {
          if (lastErrorRef.current) {
            setSaveState('error');
          } else if (dirtySavesRef.current.size > 0) {
            setSaveState('dirty');
          } else {
            setSaveState('saved');
          }
        }
      })
      .catch(() => {});

    return runPromise;
  }, [clearDebounceTimer, enqueueKeySave]);

  /**
   * Mark an entity/field as having unsaved local edits and register a fallback saveFn.
   * Also schedules a debounced background save in case blur doesn't fire.
   */
  const markDirty = useCallback((key, saveFn) => {
    if (!enabled || !key) return;
    const nextVer = (dirtyVersionsRef.current.get(key) || 0) + 1;
    dirtyVersionsRef.current.set(key, nextVer);
    dirtySavesRef.current.set(key, saveFn);
    lastErrorRef.current = null;
    setSaveError(null);
    setDirtyCount(dirtySavesRef.current.size);
    if (inFlightRef.current.size === 0) {
      setSaveState('dirty');
    }

    clearDebounceTimer(key);
    if (typeof saveFn === 'function' && autoSaveDelayMs > 0) {
      const timer = setTimeout(() => {
        debounceTimersRef.current.delete(key);
        if (!enabledRef.current) return;
        if (!dirtySavesRef.current.has(key)) return;
        if ((dirtyVersionsRef.current.get(key) || 0) !== nextVer) return;
        const latestSaveFn = dirtySavesRef.current.get(key);
        if (typeof latestSaveFn === 'function') {
          trackAutoSave(key, latestSaveFn).catch(() => {});
        }
      }, autoSaveDelayMs);
      debounceTimersRef.current.set(key, timer);
    }
  }, [enabled, autoSaveDelayMs, clearDebounceTimer, trackAutoSave]);

  const clearDirty = useCallback((key) => {
    if (!key) return;
    clearDebounceTimer(key);
    dirtyVersionsRef.current.delete(key);
    if (dirtySavesRef.current.delete(key)) {
      setDirtyCount(dirtySavesRef.current.size);
      if (dirtySavesRef.current.size === 0 && inFlightRef.current.size === 0) {
        lastErrorRef.current = null;
        setSaveError(null);
        setSaveState((prev) => (prev === 'idle' ? 'idle' : 'saved'));
      }
    }
  }, [clearDebounceTimer]);

  /**
   * Manually flush any active input blur, await in-flight requests, and save all remaining dirty items.
   */
  const runManualSaveFlush = useCallback(async () => {
    if (!enabled) return { ok: true };

    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      const tag = document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement.isContentEditable) {
        document.activeElement.blur();
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }

    debounceTimersRef.current.forEach((t) => clearTimeout(t));
    debounceTimersRef.current.clear();

    lastErrorRef.current = null;
    setSaveState('saving');
    setSaveError(null);

    let firstError = null;
    for (let pass = 0; pass < 5; pass++) {
      if (inFlightRef.current.size > 0) {
        await Promise.allSettled(Array.from(inFlightRef.current));
      }

      const entries = Array.from(dirtySavesRef.current.entries());
      if (entries.length === 0) {
        break;
      }

      let passFailed = false;
      for (const [key, saveFn] of entries) {
        const startVer = dirtyVersionsRef.current.get(key) || 0;
        const activeFn = dirtySavesRef.current.get(key) || saveFn;
        if (typeof activeFn !== 'function') {
          if ((dirtyVersionsRef.current.get(key) || 0) === startVer) {
            dirtySavesRef.current.delete(key);
          }
          continue;
        }
        try {
          const savePromise = enqueueKeySave(key, async () => {
            const latestFn = dirtySavesRef.current.get(key) || activeFn;
            const res = await latestFn();
            await assertResponsesOk(res);
          });
          inFlightRef.current.add(savePromise);
          try {
            await savePromise;
          } finally {
            inFlightRef.current.delete(savePromise);
          }
          if ((dirtyVersionsRef.current.get(key) || 0) === startVer) {
            dirtySavesRef.current.delete(key);
          }
        } catch (err) {
          if (!firstError) firstError = err?.message || 'Save failed';
          passFailed = true;
        }
      }

      if (passFailed) {
        break;
      }
    }

    setDirtyCount(dirtySavesRef.current.size);

    const effectiveError = firstError || (dirtySavesRef.current.size > 0 ? (lastErrorRef.current || 'Some changes could not be saved.') : null);
    if (effectiveError || dirtySavesRef.current.size > 0) {
      const msg = effectiveError || 'Some changes could not be saved.';
      lastErrorRef.current = msg;
      setSaveError(msg);
      setSaveState('error');
      return { ok: false, error: msg };
    }

    lastErrorRef.current = null;
    setLastSavedAt(new Date());
    setSaveState('saved');
    return { ok: true };
  }, [enabled, enqueueKeySave]);

  const handleManualSave = useCallback(() => {
    const next = manualSaveQueueRef.current.catch(() => {}).then(() => runManualSaveFlush());
    manualSaveQueueRef.current = next;
    return next;
  }, [runManualSaveFlush]);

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
