export type LinkedTaskStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "blocked"
  | "draft";

/**
 * Status das tarefas ligadas a uma tarefa original (aprovações e
 * desdobramento) em função do status da original. Regra do Gu (14/12):
 *
 *   original rascunho            → rascunho
 *   original pronta e aguardando → pronta e aguardando  (pending)
 *   original pronta para fazer   → aguardando           (pending)
 *   original concluída           → pronta para fazer    (in_progress)
 *   original cancelada           → cancelada            (blocked)
 *
 * Em aprovação sequencial, só o 1º aprovador vai para in_progress quando a
 * original conclui; os demais ficam pending (tratado nos chamadores).
 */
export function linkedChildStatus(parentStatus: string): LinkedTaskStatus {
  switch (parentStatus) {
    case "draft":
      return "draft";
    case "completed":
      return "in_progress";
    case "blocked":
      return "blocked";
    case "pending":
    case "in_progress":
    default:
      return "pending";
  }
}
