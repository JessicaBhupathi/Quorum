import { mockAdmin, mockApi, mockConfig, resetMockDb } from '../api/mockApi';
import { runDealerApiContract } from './contract';

runDealerApiContract('browser mock', () => ({
  api: mockApi,
  admin: {
    setRegistrationEnabled: (enabled) => mockAdmin.setRegistrationEnabled(enabled),
    verifyDealer: (id) => mockAdmin.verifyDealer(id),
  },
  reset: async () => {
    mockConfig.requireSession = true; // behave like the real server
    localStorage.clear();
    resetMockDb();
  },
}));
