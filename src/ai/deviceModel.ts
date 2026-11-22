/**
 * On-device model status in Chrome (Prompt API). Firebase AI Logic routes to
 * it automatically; this module only reports availability so the UI can show
 * the right fallback badge and ask for consent before any cloud reading.
 */
export type DeviceModelStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported';

interface LanguageModelStatic {
  availability(options?: unknown): Promise<string>;
}

export async function deviceModelStatus(): Promise<DeviceModelStatus> {
  const lm = (globalThis as { LanguageModel?: LanguageModelStatic }).LanguageModel;
  if (!lm?.availability) return 'unsupported';
  try {
    const s = await lm.availability({ expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] });
    return s === 'available' || s === 'downloadable' || s === 'downloading' ? s : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export const DEVICE_STATUS_TEXT: Record<DeviceModelStatus, string> = {
  available: 'Gemini Nano is ready on this device.',
  downloadable: 'Gemini Nano can be downloaded to this device.',
  downloading: 'Gemini Nano is downloading.',
  unavailable: 'This device cannot run Gemini Nano.',
  unsupported: 'This browser has no on-device model. Use Chrome 139+ on desktop.',
};
