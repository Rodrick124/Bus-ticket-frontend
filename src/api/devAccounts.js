// Dummy accounts for development. They exist only in the mock API and must go when it does.
// The mock never checks passwords, so `devPassword` is only a suggestion: any password of a valid
// length signs these accounts in.
export const devPassword = 'transpohub-dev-2026';

export const devAccounts = [
  {
    id: 'dev-traveler',
    email: 'traveler@example.com',
    name: 'Demo Traveler',
    phone: '677000001',
    role: 'passenger',
  },
  {
    id: 'dev-agency',
    email: 'agency@example.com',
    name: 'Demo Express Manager',
    phone: '677000002',
    role: 'operator',
    agencyId: 'demo-1', // An agency in catalog.js
  },
  {
    id: 'dev-agent',
    email: 'agent@example.com',
    name: 'Demo Express Counter',
    phone: '677000004',
    role: 'agent',
    agencyId: 'demo-1',
    employeeId: 'DX-014',
  },
  {
    id: 'dev-admin',
    email: 'admin@example.com',
    name: 'Demo Admin',
    phone: '677000003',
    role: 'admin',
  },
  {
    id: 'dev-super-admin',
    email: 'superadmin@example.com',
    name: 'Demo Super Admin',
    phone: '677000005',
    role: 'super_admin',
  },
].map((account) => ({ ...account, verified: true }));
