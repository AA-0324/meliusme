import { getEncryptedJSON, setEncryptedJSON } from './encryptedStorage';

// Launch policy, not a purchase entitlement. Keep claimed passes when sales resume.
export const EARLY_ACCESS_ENABLED = true;
const PASS_KEY = 'melius-early-access-pass';

export interface EarlyAccessPass {
  version: 1;
  claimedAt: number;
}

export async function readEarlyAccessPass(): Promise<EarlyAccessPass | null> {
  const pass = await getEncryptedJSON<EarlyAccessPass | null>(PASS_KEY, null);
  return pass?.version === 1 && Number.isFinite(pass.claimedAt) && pass.claimedAt > 0 ? pass : null;
}

export async function claimEarlyAccessPass(): Promise<EarlyAccessPass> {
  const existing = await readEarlyAccessPass();
  if (existing) return existing;
  if (!EARLY_ACCESS_ENABLED) throw new Error('Early access is no longer available.');
  const pass: EarlyAccessPass = { version: 1, claimedAt: Date.now() };
  await setEncryptedJSON(PASS_KEY, pass);
  return pass;
}