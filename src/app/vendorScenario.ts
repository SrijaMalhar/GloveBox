import { COMPROMISED_VENDOR_EMAIL } from '../data/vendorScenario';
import { PAYMENT_HISTORY } from '../data/people';
import { investigatePayment, type CompromisedVendorResult } from './bec';
import { checkPayments } from './payments';
import type { Session } from './session';

/**
 * Runs the compromised-vendor email through the real payment plan, policy
 * and investigation, in a world of its own so the demo inbox is untouched.
 */
export async function runCompromisedVendor(session: Session): Promise<CompromisedVendorResult | null> {
  const world = session.worldOf([COMPROMISED_VENDOR_EMAIL]);
  const checked = await checkPayments((plan, request) => session.run(plan, request, { world }), world);
  const payment = checked[0];
  if (!payment) return null;
  return { checked: payment, investigation: investigatePayment(payment, world, PAYMENT_HISTORY), world };
}
