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
});
