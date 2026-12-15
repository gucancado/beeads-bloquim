import type { QueryClient } from "@tanstack/react-query";

/**
 * Refaz os blocos de aprovação/desdobramento de todas as tarefas do workspace
 * que estão em cache. Mudar prazo ou status de uma tarefa muda as ligadas a ela
 * (a original, as aprovações e o desdobramento), então invalidar só a tarefa
 * editada deixava o modal das outras velho por até 30s (staleTime global).
 */
export function invalidateLinkedQueries(queryClient: QueryClient, workspaceId: string | null | undefined) {
  if (!workspaceId) return;
  const prefix = `/api/workspaces/${workspaceId}/tasks/`;
  queryClient.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      typeof key === "string" &&
      key.startsWith(prefix) &&
      (key.endsWith("/linked") || key.endsWith("/approvals")),
  });
}
