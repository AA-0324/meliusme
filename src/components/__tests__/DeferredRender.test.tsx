import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeferredRender } from '../DeferredRender';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('deferred chart mounting', () => {
  it('does not mount offscreen content; mounts once near the viewport and disconnects', () => {
    let callback: IntersectionObserverCallback;
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: IntersectionObserverCallback) { callback = cb; }
      observe = vi.fn();
      disconnect = disconnect;
    });
    const mount = vi.fn();
    function Chart() { mount(); return null; }
    const view = render(<DeferredRender fallback={null}><Chart /></DeferredRender>);
    expect(mount).not.toHaveBeenCalled();
    act(() => callback([{ isIntersecting: false }] as IntersectionObserverEntry[], {} as IntersectionObserver));
    expect(mount).not.toHaveBeenCalled();
    act(() => callback([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver));
    expect(mount).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalled();
    view.unmount();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
  it('mounts content when visibility observation is unavailable', () => {
    const original = window.IntersectionObserver;
    delete window.IntersectionObserver;
    const mount = vi.fn();
    function Chart() { mount(); return null; }
    render(<DeferredRender fallback={null}><Chart /></DeferredRender>);
    expect(mount).toHaveBeenCalledTimes(1);
    if (original) window.IntersectionObserver = original;
  });
});
