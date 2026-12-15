import { db } from "@workspace/db";
import { tasks, cards, users, workspaceMembers } from "@workspace/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { computeOverdue } from "../lib/overdue";
import { linkedChildStatus } from "../lib/linkedStatus";
import { logger } from "../lib/logger";
import { syncCardVisual, toVisualStatus } from "./taskVisualSyncService";
import { recordTaskActivity } from "./taskActivitiesService";

/**
 * Tarefas ligadas a uma tarefa original: aprovações (`parentTaskId` +
 * `isApprovalTask`) e desdobramento ("criar demais formatos",
 * `unfoldedFromTaskId`). O vínculo não depende de plano de ação.
 *
 * Prazos (modalidade "ativação + dias"):
 *   - em in_progress, o trigger `tasks_activation_due` calcula
 *     dueDate = dia da ativação + activationDays + activationOffsetDays;
 *   - antes de ativar (draft/pending), este serviço PROJETA o prazo a partir
 *     do prazo da original: aprovação = original + dias de aprovação (em
 *     sequência, cada aprovador conta a partir do anterior); desdobramento =
 *     fim da cadeia de aprovações (ou original, sem aprovação) + dias de
 *     desdobramento;
 *   - o desdobramento, quando há aprovação, guarda em activationOffsetDays o
 *     comprimento da cadeia (dias de aprovação × nº de aprovadores em
 *     sequência, ou × 1 em paralelo): ao ativar junto com o 1º aprovador, o
 *     prazo dele cai no fim das aprovações + os dias dele.
 */

const log = logger.child({ module: "linkedTasks" });

export const DEFAULT_LINK_DAYS = 2;
export const UNFOLDING_TITLE_PREFIX = "fazer os outros formatos: ";
/** Modelo copiado das tarefas que o Lucas manda para a Milena. */
export const UNFOLDING_DESCRIPTION =
  "<p>Fazer os outros formatos (olhar na tarefa principal quais foram solicitados).</p>";

const DAY_MS = 24 * 60 * 60 * 1000;

function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

function sameTime(a: Date | null, b: Date | null): boolean {
  if (!a || !b) return a === b;
  return a.getTime() === b.getTime();
}

function maxDate(dates: (Date | null)[]): Date | null {
  let best: Date | null = null;
  for (const d of dates) {
    if (!d) return null;
    if (!best || d.getTime() > best.getTime()) best = d;
  }
  return best;
}

interface ServiceResponse<T = unknown> {
  status: number;
  body: T;
}

/** Devolve o desdobramento de uma tarefa original (no máximo um). */
async function findUnfolding(parentId: string) {
  const [row] = await db
    .select()
    .from(tasks)
    .where(eq(tasks.unfoldedFromTaskId, parentId))
    .orderBy(asc(tasks.createdAt))
    .limit(1);
  return row ?? null;
}

async function setProjectedDue(
  row: { id: string; status: string; dueDate: Date | null },
  due: Date | null,
): Promise<void> {
  if (sameTime(row.dueDate, due)) return;
  const overdue = computeOverdue(due, row.status);
  await db
    .update(tasks)
    .set({ dueDate: due, startAt: null, overdue, updatedAt: new Date() })
    .where(eq(tasks.id, row.id));
  await syncCardVisual(row.id, row.status, overdue);
}

/**
 * Recalcula prazos projetados (draft/pending) e o offset do desdobramento das
 * tarefas ligadas a `parentId`. Aprovações antigas (sem a modalidade
 * "ativacao") não são tocadas: entram na cadeia com o prazo que já têm.
 * Best-effort: nunca derruba a requisição que a chamou.
 */
export async function syncLinkedDeadlines(parentId: string): Promise<void> {
  try {
    await doSync(parentId);
  } catch (err) {
    log.error({ parentId, err: err instanceof Error ? { message: err.message, cause: err.cause } : String(err) }, "syncLinkedDeadlines failed (swallowed)");
  }
}

async function doSync(parentId: string): Promise<void> {
  await projectDeadlines(parentId);
  // Quem acabou de ativar teve o prazo (e o overdue) recalculado pelo trigger,
  // mas o chamador pintou o card com o overdue antigo: realinha os cards.
  const linked = await db
    .select({ id: tasks.id, status: tasks.status, overdue: tasks.overdue })
    .from(tasks)
    .where(and(eq(tasks.parentTaskId, parentId), eq(tasks.isApprovalTask, true)));
  const unfolding = await findUnfolding(parentId);
  for (const t of unfolding ? [...linked, unfolding] : linked) {
    await syncCardVisual(t.id, t.status, !!t.overdue);
  }
}

async function projectDeadlines(parentId: string): Promise<void> {
  const [parent] = await db
    .select({ id: tasks.id, dueDate: tasks.dueDate, approvalMode: tasks.approvalMode })
    .from(tasks)
    .where(eq(tasks.id, parentId))
    .limit(1);
  if (!parent) return;

  const approvals = await db
    .select({
      id: tasks.id,
      status: tasks.status,
      dueDate: tasks.dueDate,
      scheduleMode: tasks.scheduleMode,
      activationDays: tasks.activationDays,
    })
    .from(tasks)
    .where(and(eq(tasks.parentTaskId, parentId), eq(tasks.isApprovalTask, true)))
    .orderBy(asc(tasks.approvalOrder));
  const unfolding = await findUnfolding(parentId);
  if (approvals.length === 0 && !unfolding) return;

  const sequential = (parent.approvalMode ?? "sequential") === "sequential";
  const isProjectable = (r: { status: string; scheduleMode: string | null }) =>
    r.scheduleMode === "ativacao" && (r.status === "draft" || r.status === "pending");

  // Cadeia de aprovações.
  let chainEnd: Date | null = parent.dueDate;
  if (approvals.length > 0) {
    if (sequential) {
      let base: Date | null = parent.dueDate;
      for (const a of approvals) {
        let due = a.dueDate;
        if (isProjectable(a)) {
          due = base ? addDays(base, a.activationDays ?? DEFAULT_LINK_DAYS) : null;
          await setProjectedDue(a, due);
        }
        base = due;
      }
      chainEnd = base;
    } else {
      const dues: (Date | null)[] = [];
      for (const a of approvals) {
        let due = a.dueDate;
        if (isProjectable(a)) {
          due = parent.dueDate ? addDays(parent.dueDate, a.activationDays ?? DEFAULT_LINK_DAYS) : null;
          await setProjectedDue(a, due);
        }
        dues.push(due);
      }
      chainEnd = maxDate(dues);
    }
  }

  if (!unfolding) return;

  // Offset usado pelo trigger quando o desdobramento ativa junto com o 1º aprovador.
  const approvalDays = approvals.find((a) => a.scheduleMode === "ativacao")?.activationDays ?? DEFAULT_LINK_DAYS;
  const offset = approvals.length === 0 ? 0 : approvalDays * (sequential ? approvals.length : 1);
  if ((unfolding.activationOffsetDays ?? 0) !== offset) {
    // Em in_progress o trigger recalcula o prazo nesta mesma escrita.
    const [u] = await db
      .update(tasks)
      .set({ activationOffsetDays: offset, updatedAt: new Date() })
      .where(eq(tasks.id, unfolding.id))
      .returning({ status: tasks.status, overdue: tasks.overdue, dueDate: tasks.dueDate });
    if (u) {
      unfolding.dueDate = u.dueDate;
      await syncCardVisual(unfolding.id, u.status, !!u.overdue);
    }
  }

  if (isProjectable(unfolding)) {
    const due = chainEnd ? addDays(chainEnd, unfolding.activationDays ?? DEFAULT_LINK_DAYS) : null;
    await setProjectedDue(unfolding, due);
  }
}

/**
 * Propaga o status da tarefa original para o desdobramento (mesma regra das
 * aprovações). Grava activity `status_changed` quando muda.
 */
export async function cascadeUnfoldingStatus(
  parentId: string,
  parentStatus: string,
  actorId: string | null,
  source: string | null = null,
): Promise<void> {
  const unfolding = await findUnfolding(parentId);
  if (!unfolding) return;
  const next = linkedChildStatus(parentStatus);
  if (unfolding.status === next) return;

  const [updated] = await db
    .update(tasks)
    .set({
      status: next,
      previousStatus: unfolding.status,
      completedAt: null,
      cancelledAt: next === "blocked" ? new Date() : null,
      overdue: computeOverdue(unfolding.dueDate, next),
      updatedAt: new Date(),
    })
    .where(eq(tasks.id, unfolding.id))
    .returning();
  if (!updated) return;
  await syncCardVisual(updated.id, updated.status, !!updated.overdue);

  let actorName: string | null = null;
  if (actorId) {
    const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, actorId)).limit(1);
    actorName = u?.name ?? null;
  }
  await recordTaskActivity({
    taskId: updated.id,
    actorId,
    type: "status_changed",
    metadata: { actorName, oldStatus: unfolding.status, newStatus: next },
    source,
  });
}

/** Lê os últimos dias usados pelo membro no workspace (default 2). */
export async function getMemberLinkDefaults(
  workspaceId: string,
  userId: string,
): Promise<{ approvalDays: number; unfoldingDays: number }> {
  const [m] = await db
    .select({ a: workspaceMembers.lastApprovalDays, u: workspaceMembers.lastUnfoldingDays })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);
  return {
    approvalDays: m?.a ?? DEFAULT_LINK_DAYS,
    unfoldingDays: m?.u ?? DEFAULT_LINK_DAYS,
  };
}

/** Guarda o último valor usado pelo membro naquele workspace. */
export async function rememberLinkDays(
  workspaceId: string,
  userId: string,
  days: { approvalDays?: number; unfoldingDays?: number },
): Promise<void> {
  const set: Record<string, number> = {};
  if (days.approvalDays !== undefined) set.lastApprovalDays = days.approvalDays;
  if (days.unfoldingDays !== undefined) set.lastUnfoldingDays = days.unfoldingDays;
  if (Object.keys(set).length === 0) return;
  await db
    .update(workspaceMembers)
    .set(set)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
}

async function unfoldingSummary(row: typeof tasks.$inferSelect | null) {
  if (!row) return null;
  let assigneeName: string | null = null;
  let assigneeAvatarUrl: string | null = null;
  if (row.assignedTo) {
    const [u] = await db
      .select({ name: users.name, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, row.assignedTo))
      .limit(1);
    assigneeName = u?.name ?? null;
    assigneeAvatarUrl = u?.avatarUrl ?? null;
  }
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    mapId: row.mapId,
    dueDate: row.dueDate,
    activationDays: row.activationDays,
    assignedTo: row.assignedTo,
    assigneeName,
    assigneeAvatarUrl,
  };
}

/**
 * Estado do bloco "aprovação e desdobramento" do modal: dias efetivos de
 * aprovação/desdobramento (da tarefa, ou o último valor do membro), o
 * desdobramento (se houver) e, quando a própria tarefa é um desdobramento, a
 * tarefa original.
 */
export async function getLinkedInfo(
  workspaceId: string,
  taskId: string,
  actorId: string,
): Promise<ServiceResponse> {
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .limit(1);
  if (!task) return { status: 404, body: { error: "Not found" } };

  const defaults = await getMemberLinkDefaults(workspaceId, actorId);
  const [firstApproval] = await db
    .select({ activationDays: tasks.activationDays, scheduleMode: tasks.scheduleMode })
    .from(tasks)
    .where(and(eq(tasks.parentTaskId, taskId), eq(tasks.isApprovalTask, true), eq(tasks.scheduleMode, "ativacao")))
    .orderBy(asc(tasks.approvalOrder))
    .limit(1);
  const unfolding = await findUnfolding(taskId);

  let unfoldedFrom: { id: string; title: string; status: string; mapId: string | null } | null = null;
  if (task.unfoldedFromTaskId) {
    const [o] = await db
      .select({ id: tasks.id, title: tasks.title, status: tasks.status, mapId: tasks.mapId })
      .from(tasks)
      .where(eq(tasks.id, task.unfoldedFromTaskId))
      .limit(1);
    unfoldedFrom = o ?? null;
  }

  return {
    status: 200,
    body: {
      approvalDays: firstApproval?.activationDays ?? defaults.approvalDays,
      unfoldingDays: unfolding?.activationDays ?? defaults.unfoldingDays,
      defaults,
      canUnfold: !task.isApprovalTask && !task.unfoldedFromTaskId,
      unfolding: await unfoldingSummary(unfolding),
      unfoldedFrom,
    },
  };
}

/**
 * Cria o desdobramento ("criar demais formatos") da tarefa original: nova
 * tarefa no mesmo workspace (e no mesmo plano, se houver, com card ao lado),
 * mesmo responsável da original, modalidade "ativação + dias", status pela
 * regra das tarefas ligadas.
 */
export async function createUnfolding(
  workspaceId: string,
  parentId: string,
  actorId: string,
  input: { activationDays?: number },
  source: string | null = null,
): Promise<ServiceResponse> {
  const [parent] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, parentId), eq(tasks.workspaceId, workspaceId)))
    .limit(1);
  if (!parent) return { status: 404, body: { error: "Not found" } };
  if (parent.isApprovalTask || parent.unfoldedFromTaskId) {
    return { status: 400, body: { error: "Esta tarefa não pode ter desdobramento" } };
  }
  const existing = await findUnfolding(parentId);
  if (existing) {
    return { status: 409, body: { error: "A tarefa já tem desdobramento", unfolding: await unfoldingSummary(existing) } };
  }

  const defaults = await getMemberLinkDefaults(workspaceId, actorId);
  const days = input.activationDays ?? defaults.unfoldingDays;
  const status = linkedChildStatus(parent.status);

  const [created] = await db
    .insert(tasks)
    .values({
      workspaceId,
      mapId: parent.mapId,
      title: `${UNFOLDING_TITLE_PREFIX}${parent.title}`,
      description: UNFOLDING_DESCRIPTION,
      assignedTo: parent.assignedTo,
      priority: "medium",
      status,
      scheduleMode: "ativacao",
      activationDays: days,
      unfoldedFromTaskId: parent.id,
      createdBy: actorId,
      ownerId: actorId,
    })
    .returning();

  if (parent.mapId) {
    const [parentCard] = await db
      .select({ positionX: cards.positionX, positionY: cards.positionY })
      .from(cards)
      .where(eq(cards.taskId, parent.id))
      .limit(1);
    await db.insert(cards).values({
      mapId: parent.mapId,
      title: created.title,
      // Abaixo da original: à direita ficam o próximo passo do plano e os
      // cards de aprovação (+350, +150), e o desdobramento não tem seta.
      positionX: parentCard?.positionX ?? 0,
      positionY: (parentCard?.positionY ?? 0) + 300,
      taskId: created.id,
      statusVisual: toVisualStatus(created.status, !!created.overdue),
    });
  }

  const [actor] = await db.select({ name: users.name }).from(users).where(eq(users.id, actorId)).limit(1);
  await recordTaskActivity({
    taskId: created.id,
    actorId,
    type: "task_created",
    metadata: { actorName: actor?.name ?? null, unfoldedFromTaskId: parent.id },
    source,
  });

  await rememberLinkDays(workspaceId, actorId, { unfoldingDays: days });
  await syncLinkedDeadlines(parent.id);

  const [fresh] = await db.select().from(tasks).where(eq(tasks.id, created.id)).limit(1);
  return { status: 201, body: await unfoldingSummary(fresh ?? created) };
}

/** Remove o desdobramento (tarefa + card). */
export async function deleteUnfolding(
  workspaceId: string,
  parentId: string,
): Promise<ServiceResponse> {
  const [parent] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, parentId), eq(tasks.workspaceId, workspaceId)))
    .limit(1);
  if (!parent) return { status: 404, body: { error: "Not found" } };
  const unfolding = await findUnfolding(parentId);
  if (!unfolding) return { status: 404, body: { error: "Desdobramento não encontrado" } };
  await db.delete(cards).where(eq(cards.taskId, unfolding.id));
  await db.delete(tasks).where(eq(tasks.id, unfolding.id));
  return { status: 200, body: { success: true } };
}

/**
 * Atualiza os dias de aprovação e/ou de desdobramento da tarefa original,
 * guarda como último valor do membro no workspace e recalcula os prazos.
 */
export async function setLinkedDays(
  workspaceId: string,
  parentId: string,
  actorId: string,
  input: { approvalDays?: number; unfoldingDays?: number },
): Promise<ServiceResponse> {
  const [parent] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, parentId), eq(tasks.workspaceId, workspaceId)))
    .limit(1);
  if (!parent) return { status: 404, body: { error: "Not found" } };

  if (input.approvalDays !== undefined) {
    await db
      .update(tasks)
      .set({ scheduleMode: "ativacao", activationDays: input.approvalDays, updatedAt: new Date() })
      .where(and(eq(tasks.parentTaskId, parentId), eq(tasks.isApprovalTask, true)));
  }
  if (input.unfoldingDays !== undefined) {
    await db
      .update(tasks)
      .set({ activationDays: input.unfoldingDays, updatedAt: new Date() })
      .where(eq(tasks.unfoldedFromTaskId, parentId));
  }
  await rememberLinkDays(workspaceId, actorId, input);
  await syncLinkedDeadlines(parentId);
  return getLinkedInfo(workspaceId, parentId, actorId);
}

/**
 * Depois de editar a agenda de uma tarefa qualquer: recalcula as ligadas a ela
 * (como original) e as irmãs (se ela própria for aprovação/desdobramento).
 */
export async function syncLinkedDeadlinesAround(task: {
  id: string;
  parentTaskId: string | null;
  isApprovalTask: boolean;
  unfoldedFromTaskId: string | null;
}): Promise<void> {
  await syncLinkedDeadlines(task.id);
  if (task.isApprovalTask && task.parentTaskId) await syncLinkedDeadlines(task.parentTaskId);
  if (task.unfoldedFromTaskId) await syncLinkedDeadlines(task.unfoldedFromTaskId);
}
