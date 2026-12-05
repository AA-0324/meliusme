import { afterEach, describe, expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({ loaded: vi.fn(), configure: vi.fn(), purchase: vi.fn() }));
vi.mock('@revenuecat/purchases-js', () => {
  sdk.loaded();
  return {
    Purchases: { generateRevenueCatAnonymousAppUserId: () => '$RCAnonymousID:test', configure: sdk.configure },
    ErrorCode: { UserCancelledError: 1 },
  };
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); vi.resetModules(); });
describe('deferred checkout SDK', () => {
  it('does not load checkout for an unconfigured basic app', async () => {
    vi.stubEnv('VITE_REVENUECAT_PUBLIC_KEY', '');
    const rc = await import('../revenuecat');
    expect(await rc.initRevenueCat()).toBeNull();
    expect(sdk.loaded).not.toHaveBeenCalled();
    expect(sdk.configure).not.toHaveBeenCalled();
  });
  it('loads and configures checkout on demand, preserving verified purchase results', async () => {
    vi.stubEnv('VITE_REVENUECAT_PUBLIC_KEY', 'public-test');
    const { PRO_ENTITLEMENT_ID } = await import('../entitlement');
    sdk.configure.mockReturnValue({ purchase: sdk.purchase });
    sdk.purchase.mockResolvedValue({ customerInfo: { entitlements: { active: { [PRO_ENTITLEMENT_ID]: {} } } } });
    const rc = await import('../revenuecat');
    const result = await rc.purchasePackage({} as Parameters<typeof rc.purchasePackage>[0]);
    expect(result.success).toBe(true);
    expect(sdk.configure).toHaveBeenCalledOnce();
    expect(sdk.purchase).toHaveBeenCalledOnce();
  });
  it('keeps a cancelled purchase distinct from success', async () => {
    vi.stubEnv('VITE_REVENUECAT_PUBLIC_KEY', 'public-test');
    sdk.configure.mockReturnValue({ purchase: sdk.purchase });
    sdk.purchase.mockRejectedValue({ errorCode: 1 });
    const rc = await import('../revenuecat');
    expect(await rc.purchasePackage({} as Parameters<typeof rc.purchasePackage>[0])).toEqual({ success: false, cancelled: true });
  });
});
