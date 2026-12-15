import { tasks } from "@workspace/db/schema";
import { and, eq, isNotNull, not, or, type SQL } from "drizzle-orm";

/**
 * Esconde das listas as tarefas geradas pelo sistema (aprovação e
 * desdobramento) enquanto estão em rascunho: só aparecem quando a tarefa
 * original sai do rascunho.
 */
export function notLinkedDraft(): SQL {
  return not(
    and(
      or(eq(tasks.isApprovalTask, true), isNotNull(tasks.unfoldedFromTaskId)),
      eq(tasks.status, "draft"),
    )!,
  );
}
