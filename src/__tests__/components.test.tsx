import { onlineManager } from '@tanstack/react-query';
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import React from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SyncBanner } from '../components/SyncBanner';
import { TraitScale } from '../components/TraitScale';
import { useSyncStore } from '../state/syncStore';

afterEach(() => {
  onlineManager.setOnline(true);
  useSyncStore.setState({
    phase: 'idle',
    progress: null,
    meta: { lastSyncedAt: null, lastAttemptAt: null, status: null, error: null, failedPages: [] },
  });
});

describe('SyncBanner', () => {
  it('shows freshness when everything is fine', async () => {
    useSyncStore.setState({ meta: { lastSyncedAt: Date.now() - 2 * 3_600_000, lastAttemptAt: null, status: 'success', error: null, failedPages: [] } });
    await render(<SyncBanner onRetry={jest.fn()} />);
    expect(screen.getByText('Last synced 2 hours ago')).toBeTruthy();
    expect(screen.queryByTestId('sync-retry')).toBeNull();
  });

  it('shows the offline state with the last sync time', async () => {
    onlineManager.setOnline(false);
    useSyncStore.setState({ meta: { lastSyncedAt: Date.now() - 60_000, lastAttemptAt: null, status: 'success', error: null, failedPages: [] } });
    await render(<SyncBanner onRetry={jest.fn()} />);
    expect(screen.getByText(/Offline/)).toBeTruthy();
  });

  it('shows cached-data error banner with Retry on partial failure', async () => {
    const onRetry = jest.fn();
    useSyncStore.setState({ meta: { lastSyncedAt: Date.now() - 3_600_000, lastAttemptAt: null, status: 'partial', error: 'x', failedPages: [4] } });
    await render(<SyncBanner onRetry={onRetry} />);
    expect(screen.getByText(/1 page failed to load/)).toBeTruthy();
    expect(screen.getByText(/Showing cached data/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sync-retry'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('shows progress while syncing', async () => {
    useSyncStore.setState({ phase: 'syncing', progress: { done: 2, total: 6 } });
    await render(<SyncBanner onRetry={jest.fn()} />);
    expect(screen.getByText('Syncing breeds… 2/6')).toBeTruthy();
    await act(async () => undefined);
  });
});

describe('TraitScale', () => {
  it('exposes an accessible description rather than a raw table', async () => {
    await render(<TraitScale label="Energy" value={4} low="Calm" high="Energetic" />);
    expect(screen.getByLabelText('Energy: 4 out of 5, from Calm to Energetic')).toBeTruthy();
  });
  it('handles unknown scores', async () => {
    await render(<TraitScale label="Energy" value={null} low="Calm" high="Energetic" />);
    expect(screen.getByLabelText('Energy: unknown')).toBeTruthy();
  });
});

describe('ErrorBoundary', () => {
  it('contains a crash and recovers on retry', async () => {
    let shouldThrow = true;
    const Bomb = () => {
      if (shouldThrow) throw new Error('kaboom');
      return null;
    };
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(
      <ErrorBoundary feature="Breed details">
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Breed details hit a problem')).toBeTruthy();
    expect(screen.getByText('kaboom')).toBeTruthy();
    shouldThrow = false;
    await fireEvent.press(screen.getByText('Try again'));
    expect(screen.queryByText('Breed details hit a problem')).toBeNull();
    spy.mockRestore();
  });
});
