import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export const QUERY_KEYS = {
  projects: ['commiteapp', 'projects'] as const,
  appointments: ['commiteapp', 'appointments'] as const,
  committees: ['commiteapp', 'committees'] as const,
  committeeScores: ['commiteapp', 'committee_scores'] as const,
  settings: ['commiteapp', 'settings'] as const,
  portalOrgUnits: ['portal', 'org_units'] as const,
  portalPersonnel: ['portal', 'personnel'] as const,
  portalPositions: ['portal', 'positions'] as const,
};
