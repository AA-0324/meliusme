import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallAppPrompt } from './InstallAppPrompt';

function nativePrompt(outcome: 'accepted' | 'dismissed' = 'dismissed', fails = false) {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  const prompt = fails ? vi.fn().mockRejectedValue(new Error('Unavailable')) : vi.fn().mockResolvedValue(undefined);
  Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome }) });
  act(() => { window.dispatchEvent(event); });
  return { event, prompt };
}

describe('phone installation help', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android Chrome');
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('captures installation during onboarding but only prompts after an explicit click', async () => {
    const { rerender } = render(<InstallAppPrompt enabled={false} />);
    const { event, prompt } = nativePrompt();
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole('button', { name: 'Install MeliusMe' })).not.toBeInTheDocument();
    rerender(<InstallAppPrompt enabled />);
    expect(prompt).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Install MeliusMe' }));
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Install MeliusMe' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Install MeliusMe' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it('shows iPhone instructions without pretending to install automatically', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone Safari');
    render(<InstallAppPrompt enabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Install MeliusMe' }));
    expect(screen.getByText('Share')).toBeInTheDocument();
    expect(screen.getByText('Add to Home Screen')).toBeInTheDocument();
  });

  it('hides the suggestion when dismissed', () => {
    render(<InstallAppPrompt enabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss install suggestion' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('hides after installation completes', () => {
    render(<InstallAppPrompt enabled />);
    act(() => { window.dispatchEvent(new Event('appinstalled')); });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('never shows in an installed app', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query === '(display-mode: standalone)', addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList));
    render(<InstallAppPrompt enabled />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('never shows on desktop', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Desktop Chrome');
    render(<InstallAppPrompt enabled />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('falls back to browser instructions when the native prompt fails', async () => {
    render(<InstallAppPrompt enabled />);
    nativePrompt('dismissed', true);
    fireEvent.click(screen.getByRole('button', { name: 'Install MeliusMe' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('couldn’t open'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});