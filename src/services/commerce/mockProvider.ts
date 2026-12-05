import { demoCatalog } from '../../data/demo-catalog';
import { DEMO_REASON } from '../checkoutClient';
import type { CommerceProvider } from './CommerceProvider';

export const mockProvider: CommerceProvider = {
  name: 'mock',
  async getCatalog() { return demoCatalog; },
  async createCheckout(_request) {
    return { ok: false, reason: DEMO_REASON };
  },
};
