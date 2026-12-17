import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { useManualSave } from './useManualSave';
import ManualSaveButton from '../components/ManualSaveButton';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function TestHarness({ onSaveFn }) {
  const {
    saveState,
    dirtyCount,
    lastSavedAt,
    saveError,
    markDirty,
    clearDirty,
    trackAutoSave,
    handleManualSave
  } = useManualSave({ enabled: true });

  return (
    <div>
      <ManualSaveButton
        saveState={saveState}
        dirtyCount={dirtyCount}
        lastSavedAt={lastSavedAt}
        saveError={saveError}
        onSave={handleManualSave}
      />
      <button type="button" data-testid="mark-dirty" onClick={() => markDirty('scenario:1', onSaveFn)}>
        Mark Dirty
      </button>
      <button type="button" data-testid="clear-dirty" onClick={() => clearDirty('scenario:1')}>
        Clear Dirty
      </button>
      <button
        type="button"
        data-testid="trigger-autosave"
        onClick={() => {
          trackAutoSave('scenario:1', onSaveFn).catch(() => {});
        }}
      >
        Trigger AutoSave
      </button>
    </div>
  );
}

describe('useManualSave & ManualSaveButton', () => {
  let container;
  let root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  test('recovers from failed autosave when Retry Save is clicked and surfaces error message', async () => {
    let shouldFail = true;
    const saveFn = jest.fn(async () => {
      if (shouldFail) {
        return {
          ok: false,
          status: 403,
          clone() { return this; },
          json: async () => ({ message: 'Access denied' })
        };
      }
      return { ok: true, status: 200 };
    });

    await act(async () => {
      root.render(<TestHarness onSaveFn={saveFn} />);
    });

    await act(async () => {
      container.querySelector('[data-testid="trigger-autosave"]').click();
    });

    expect(container.textContent).toContain('Retry Save (1)');
    expect(container.textContent).toContain('Not saved: Access denied');

    shouldFail = false;
    await act(async () => {
      container.querySelector('button').click();
    });

    expect(container.textContent).toContain('Saved ✓');
    expect(container.textContent).not.toContain('Not saved');
  });

  test('clearDirty removes deleted dirty item so button clears unsaved state', async () => {
    const saveFn = jest.fn(async () => ({ ok: true, status: 200 }));

    await act(async () => {
      root.render(<TestHarness onSaveFn={saveFn} />);
    });

    await act(async () => {
      container.querySelector('[data-testid="mark-dirty"]').click();
    });
    expect(container.textContent).toContain('Save (1)');

    await act(async () => {
      container.querySelector('[data-testid="clear-dirty"]').click();
    });
    expect(container.textContent).toContain('Saved ✓');
  });

  test('keeps newer edit dirty when an earlier in-flight autosave completes', async () => {
    let resolveFirstSave;
    let callCount = 0;
    const deferredSaveFn = jest.fn(() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise((resolve) => {
          resolveFirstSave = resolve;
        });
      }
      return Promise.resolve({ ok: true, status: 200 });
    });

    await act(async () => {
      root.render(<TestHarness onSaveFn={deferredSaveFn} />);
    });

    // Start in-flight autosave for field A on scenario:1
    await act(async () => {
      container.querySelector('[data-testid="trigger-autosave"]').click();
    });

    // Edit field B on scenario:1 while field A save is still in flight
    await act(async () => {
      container.querySelector('[data-testid="mark-dirty"]').click();
    });

    // Complete field A's earlier autosave
    await act(async () => {
      resolveFirstSave({ ok: true, status: 200 });
    });

    // Field B must remain dirty so clicking Save persists it
    expect(container.textContent).toContain('Save (1)');

    await act(async () => {
      container.querySelector('button').click();
    });

    expect(deferredSaveFn).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Saved ✓');
  });

  test('serializes concurrent autosaves for the same key so older saves never overwrite newer ones', async () => {
    const events = [];
    let resolveFirst;
    let resolveSecond;
    let callIdx = 0;

    const orderedSaveFn = jest.fn(() => {
      callIdx += 1;
      const myIdx = callIdx;
      events.push(`start:${myIdx}`);
      if (myIdx === 1) {
        return new Promise((resolve) => {
          resolveFirst = () => {
            events.push(`end:${myIdx}`);
            resolve({ ok: true, status: 200 });
          };
        });
      }
      return new Promise((resolve) => {
        resolveSecond = () => {
          events.push(`end:${myIdx}`);
          resolve({ ok: true, status: 200 });
        };
      });
    });

    await act(async () => {
      root.render(<TestHarness onSaveFn={orderedSaveFn} />);
    });

    await act(async () => {
      container.querySelector('[data-testid="trigger-autosave"]').click();
    });
    expect(events).toEqual(['start:1']);

    await act(async () => {
      container.querySelector('[data-testid="trigger-autosave"]').click();
    });
    // Second save must wait for first save to finish before starting
    expect(events).toEqual(['start:1']);

    await act(async () => {
      resolveFirst();
    });
    expect(events).toEqual(['start:1', 'end:1', 'start:2']);

    await act(async () => {
      resolveSecond();
    });
    expect(events).toEqual(['start:1', 'end:1', 'start:2', 'end:2']);
    expect(container.textContent).toContain('Saved ✓');
  });
});
