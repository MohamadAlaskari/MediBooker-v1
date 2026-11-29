'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useDesk } from './desk-context';
import { isPracticeQueryOf } from './setup-view';

/**
 * After a change of the team every answer of the practice may differ, the own place and the
 * invitations too: each is asked again (W15, W16).
 */
export function useAfterTeamChange(): () => Promise<void> {
  const { practiceId } = useDesk();
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      predicate: ({ queryKey }) => isPracticeQueryOf(practiceId, queryKey),
    });
}
