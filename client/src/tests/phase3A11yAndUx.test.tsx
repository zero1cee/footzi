import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { calculateEstimate } from '@/components/ui/PincodeEstimator';
import { AnnouncementBar } from '@/components/common/AnnouncementBar';
import { useSettingsStore } from '@/store/useSettingsStore';

const StackedDialogsHarness: React.FC = () => {
  const [outerOpen, setOuterOpen] = React.useState(true);
  const [innerOpen, setInnerOpen] = React.useState(true);
  const outerRef = useDialogA11y<HTMLDivElement>(outerOpen, () => setOuterOpen(false));
  const innerRef = useDialogA11y<HTMLDivElement>(innerOpen, () => setInnerOpen(false));

  return (
    <div>
      {outerOpen && (
        <div ref={outerRef} role="dialog" aria-modal="true" aria-label="Outer Dialog" tabIndex={-1}>
          <button type="button">Outer Button</button>
        </div>
      )}
      {innerOpen && (
        <div ref={innerRef} role="dialog" aria-modal="true" aria-label="Inner Dialog" tabIndex={-1}>
          <button type="button">Inner Button</button>
        </div>
      )}
    </div>
  );
};

describe('Phase 3 A11y & UX hardening', () => {
  it('closes only the topmost stacked dialog on Escape and restores body scroll after the last closes', () => {
    render(<StackedDialogsHarness />);
    expect(screen.getByRole('dialog', { name: 'Outer Dialog' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Inner Dialog' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Inner Dialog' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Outer Dialog' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Outer Dialog' })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('matches Noida 201301 pincode as NCR instead of being shadowed by 201 Western UP', () => {
    const estimate = calculateEstimate('201301');
    expect(estimate).not.toBeNull();
    expect(estimate?.city).toMatch(/Noida/i);
    expect(estimate?.zone).toBe('NCR/North');
  });

  it('handles rejected clipboard writes in AnnouncementBar cleanly', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('Permission denied'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    useSettingsStore.setState({
      settings: {
        ...useSettingsStore.getState().settings,
        announcement: {
          enabled: true,
          label: 'OFFER',
          message: 'Use {code}',
          code: 'AGRAFIRST',
        },
      },
    });

    render(
      <BrowserRouter>
        <AnnouncementBar />
      </BrowserRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Copy privilege code AGRAFIRST/i }));
    expect(writeText).toHaveBeenCalledWith('AGRAFIRST');
  });
});
