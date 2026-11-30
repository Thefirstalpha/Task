import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query'
import {
  WORKSPACE_QUERIES,
  type WorkspaceInput,
  type WorkspaceMethod,
  type WorkspaceOutput,
} from '@shared/workspace/api'
import type { WorkspaceError, WorkspaceResult } from '@shared/workspace/model'
import { getApi } from './api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
})

export class WorkspaceRequestError extends Error {
  constructor(readonly code: WorkspaceError) {
    super(code)
    this.name = 'WorkspaceRequestError'
  }
}

export async function callWorkspace<M extends WorkspaceMethod>(
  method: M,
  input: WorkspaceInput<M>,
): Promise<WorkspaceOutput<M>> {
  const call = getApi().workspace[method] as unknown as (
    input: WorkspaceInput<M>,
  ) => Promise<WorkspaceResult<WorkspaceOutput<M>>>
  const result = await call(input)
  if (!result.ok) throw new WorkspaceRequestError(result.error)
  return result.value
}

export function workspaceErrorCode(error: unknown): WorkspaceError {
  return error instanceof WorkspaceRequestError ? error.code : 'generic'
}

export const workspaceKey = <M extends WorkspaceMethod>(method: M, input?: WorkspaceInput<M>) =>
  input === undefined ? ['workspace', method] : ['workspace', method, input]

export function useWorkspaceQuery<M extends WorkspaceMethod>(
  method: M,
  input: WorkspaceInput<M>,
  options: Omit<UseQueryOptions<WorkspaceOutput<M>>, 'queryKey' | 'queryFn'> = {},
) {
  return useQuery<WorkspaceOutput<M>>({
    queryKey: workspaceKey(method, input),
    queryFn: () => callWorkspace(method, input),
    ...options,
  })
}

export function useWorkspaceMutation<M extends WorkspaceMethod>(method: M) {
  const client = useQueryClient()
  return useMutation<WorkspaceOutput<M>, unknown, WorkspaceInput<M>>({
    mutationFn: (input) => callWorkspace(method, input),
    onSuccess: async () => {
      if (!WORKSPACE_QUERIES.has(method)) {
        await client.invalidateQueries({ queryKey: ['workspace'] })
      }
    },
  })
}
