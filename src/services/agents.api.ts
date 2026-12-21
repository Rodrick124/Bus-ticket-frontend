// /agents: ticket agents at stations.
import type { AgentInput, AgentQuery, AgentView } from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string) => `/agents/${encodeURIComponent(id)}`;

export const agentsApi = {
  /** The signed-in agent's own record and station. */
  getMine: (signal?: AbortSignal) => request<AgentView>('GET', '/agents/me', { signal }),

  list: (query: AgentQuery = {}, signal?: AbortSignal) =>
    requestPage<AgentView>('/agents', { query, signal }),

  /** The new agent gets an email to set a password. */
  create: (input: AgentInput) => request<AgentView>('POST', '/agents', { body: input }),

  get: (id: string, signal?: AbortSignal) => request<AgentView>('GET', at(id), { signal }),

  update: (
    id: string,
    // A null station unassigns the agent.
    // An empty employee ID clears it.
    input: { stationId?: string | null; employeeId?: string; status?: 'active' | 'inactive' },
  ) => request<AgentView>('PATCH', at(id), { body: input }),
};
