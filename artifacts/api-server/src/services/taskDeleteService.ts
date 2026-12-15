import { db } from "@workspace/db";
import { tasks, cards } from "@workspace/db/schema";
import { and, eq, inArray } from "drizzle-orm";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Apaga a tarefa junto com o card dela e os cards das aprovações dela.
 * `cards.task_id` é ON DELETE SET NULL: apagar só a tarefa deixa cards sem
 * tarefa (e as setas deles) no plano. As tarefas de aprovação caem pela FK; o
 * desdobramento sobrevive sem vínculo.
 */
export async function deleteTaskWithCards(tx: Tx, taskId: string): Promise<void> {
  const approvals = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.parentTaskId, taskId), eq(tasks.isApprovalTask, true)));
  await tx.delete(cards).where(inArray(cards.taskId, [taskId, ...approvals.map((a) => a.id)]));
  await tx.delete(tasks).where(eq(tasks.id, taskId));
}
