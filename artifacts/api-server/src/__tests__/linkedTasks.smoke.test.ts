import { describe, it, expect, afterAll } from "vitest";
import { registerAndLogin, deleteUser, deleteWorkspaces } from "./helpers";

/**
 * Aprovação + desdobramento ("criar demais formatos") + modalidade
 * "ativação + dias". Exige o trigger da migration 0042 aplicado no banco de
 * teste (drizzle-kit push não cria trigger):
 *   node applysql lib/db/drizzle/0042_activation_and_unfolding.sql
 *   node applysql lib/db/drizzle/0043_activation_clear_due.sql
 */

function todayBRT(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
function plusDays(ymd: string, n: number): string {
  const d = new Date(ymd + "T12:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const ymd = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

describe("aprovação + desdobramento + ativação", () => {
  const userIds: string[] = [];
  const wsIds: string[] = [];

  afterAll(async () => {
    await deleteWorkspaces(wsIds);
    for (const id of userIds) await deleteUser(id);
  });

  async function setup() {
    const { agent, user } = await registerAndLogin("Lucas");
    userIds.push(user.id);
    const { user: designer } = await registerAndLogin("Milena");
    userIds.push(designer.id);
    const ws = await agent.post("/api/workspaces").send({ name: "Linked WS", colorIndex: 0 });
    expect(ws.status).toBe(201);
    const workspaceId = ws.body.id as string;
    wsIds.push(workspaceId);
    const inv = await agent
      .post(`/api/workspaces/${workspaceId}/members`)
      .send({ email: designer.email, role: "editor" });
    expect(inv.status).toBe(201);
    return { agent, user, designer, workspaceId };
  }

  it("ciclo completo: projeção, status em cascata, ativação e reprovação", async () => {
    const { agent, user, designer, workspaceId } = await setup();
    const base = `/api/workspaces/${workspaceId}/tasks`;

    const parent = await agent.post(base).send({
      title: "Card Black Friday",
      assignedTo: designer.id,
      scheduleMode: "ate",
      dueDate: "2030-01-10",
    });
    expect(parent.status).toBe(201);
    const pid = parent.body.id as string;

    // defaults iniciais = 2
    const info0 = await agent.get(`${base}/${pid}/linked`);
    expect(info0.status).toBe(200);
    expect(info0.body.defaults).toEqual({ approvalDays: 2, unfoldingDays: 2 });
    expect(info0.body.unfolding).toBeNull();
    expect(info0.body.canUnfold).toBe(true);

    const ap = await agent.post(`${base}/${pid}/approvals`).send({ approverId: user.id, activationDays: 3 });
    expect(ap.status).toBe(201);
    const apId = ap.body.id as string;

    const un = await agent.post(`${base}/${pid}/unfolding`).send({ activationDays: 2 });
    expect(un.status).toBe(201);
    const unId = un.body.id as string;
    expect(un.body.title).toBe("fazer os outros formatos: Card Black Friday");
    expect(un.body.assignedTo).toBe(designer.id);

    const dup = await agent.post(`${base}/${pid}/unfolding`).send({});
    expect(dup.status).toBe(409);

    // nascem rascunho (original em rascunho) com prazo projetado a partir da original
    let a = await agent.get(`${base}/${apId}`);
    let u = await agent.get(`${base}/${unId}`);
    expect(a.body.status).toBe("draft");
    expect(a.body.scheduleMode).toBe("ativacao");
    expect(ymd(a.body.dueDate)).toBe("2030-01-13");
    expect(u.body.status).toBe("draft");
    expect(u.body.unfoldedFromTaskId).toBe(pid);
    expect(ymd(u.body.dueDate)).toBe("2030-01-15");
    expect(u.body.activationOffsetDays).toBe(3);

    // desdobramento em rascunho não aparece na lista
    const list = await agent.get(`${base}?status=draft,pending,in_progress`);
    expect(list.status).toBe(200);
    const ids = (list.body.tasks ?? list.body).map((t: { id: string }) => t.id);
    expect(ids).not.toContain(unId);

    // vínculo dos dois lados
    const infoU = await agent.get(`${base}/${unId}/linked`);
    expect(infoU.body.unfoldedFrom.id).toBe(pid);
    expect(infoU.body.canUnfold).toBe(false);
    const infoP = await agent.get(`${base}/${pid}/linked`);
    expect(infoP.body.unfolding.id).toBe(unId);
    expect(infoP.body.approvalDays).toBe(3);

    // pronta e aguardando → filhas pronta e aguardando
    await agent.patch(`${base}/${pid}/status`).send({ status: "pending" });
    a = await agent.get(`${base}/${apId}`);
    u = await agent.get(`${base}/${unId}`);
    expect(a.body.status).toBe("pending");
    expect(u.body.status).toBe("pending");

    // pronta para fazer → filhas aguardando (pending)
    await agent.patch(`${base}/${pid}/status`).send({ status: "in_progress" });
    a = await agent.get(`${base}/${apId}`);
    u = await agent.get(`${base}/${unId}`);
    expect(a.body.status).toBe("pending");
    expect(u.body.status).toBe("pending");

    // mudar o prazo da original reprojeta as filhas
    await agent.patch(`${base}/${pid}`).send({ scheduleMode: "ate", dueDate: "2030-02-01" });
    a = await agent.get(`${base}/${apId}`);
    u = await agent.get(`${base}/${unId}`);
    expect(ymd(a.body.dueDate)).toBe("2030-02-04");
    expect(ymd(u.body.dueDate)).toBe("2030-02-06");

    // concluída → filhas pronta para fazer, prazo = ativação + dias
    await agent.patch(`${base}/${pid}/status`).send({ status: "completed" });
    a = await agent.get(`${base}/${apId}`);
    u = await agent.get(`${base}/${unId}`);
    const today = todayBRT();
    expect(a.body.status).toBe("in_progress");
    expect(ymd(a.body.dueDate)).toBe(plusDays(today, 3));
    expect(a.body.overdue).toBe(false);
    expect(u.body.status).toBe("in_progress");
    expect(ymd(u.body.dueDate)).toBe(plusDays(today, 5));
    expect(u.body.activatedAt).toBeTruthy();

    // mudar os dias com a filha ativa recalcula a partir da mesma ativação
    const days = await agent.patch(`${base}/${pid}/linked-days`).send({ unfoldingDays: 4 });
    expect(days.status).toBe(200);
    expect(days.body.unfoldingDays).toBe(4);
    u = await agent.get(`${base}/${unId}`);
    expect(ymd(u.body.dueDate)).toBe(plusDays(today, 7));

    // reprovar → original volta a pronta para fazer → desdobramento aguardando
    const rej = await agent.post(`${base}/${apId}/reject`).send({ comment: "ajustar" });
    expect(rej.status).toBe(200);
    const p = await agent.get(`${base}/${pid}`);
    expect(p.body.status).toBe("in_progress");
    u = await agent.get(`${base}/${unId}`);
    expect(u.body.status).toBe("pending");
    expect(ymd(u.body.dueDate)).toBe("2030-02-08"); // 01/02 + 3 + 4

    // cancelada → filhas canceladas
    await agent.patch(`${base}/${pid}/status`).send({ status: "blocked" });
    a = await agent.get(`${base}/${apId}`);
    u = await agent.get(`${base}/${unId}`);
    expect(a.body.status).toBe("blocked");
    expect(u.body.status).toBe("blocked");

    // último valor usado vira o padrão do membro no workspace
    const other = await agent.post(base).send({ title: "Outra" });
    const infoOther = await agent.get(`${base}/${other.body.id}/linked`);
    expect(infoOther.body.defaults).toEqual({ approvalDays: 3, unfoldingDays: 4 });

    // remover desdobramento
    const del = await agent.delete(`${base}/${pid}/unfolding`);
    expect(del.status).toBe(200);
    const gone = await agent.get(`${base}/${unId}`);
    expect(gone.status).toBe(404);
  });

  it("aprovação sequencial: cada aprovador conta a partir do anterior; desdobramento depois da cadeia", async () => {
    const { agent, user, designer, workspaceId } = await setup();
    const base = `/api/workspaces/${workspaceId}/tasks`;
    const parent = await agent.post(base).send({ title: "Vídeo", scheduleMode: "ate", dueDate: "2030-03-01" });
    const pid = parent.body.id as string;
    const a1 = await agent.post(`${base}/${pid}/approvals`).send({ approverId: user.id, activationDays: 2 });
    const a2 = await agent.post(`${base}/${pid}/approvals`).send({ approverId: designer.id });
    expect(a2.body.activationDays).toBe(2);
    const un = await agent.post(`${base}/${pid}/unfolding`).send({ activationDays: 1 });
    expect(ymd((await agent.get(`${base}/${a1.body.id}`)).body.dueDate)).toBe("2030-03-03");
    expect(ymd((await agent.get(`${base}/${a2.body.id}`)).body.dueDate)).toBe("2030-03-05");
    const u = await agent.get(`${base}/${un.body.id}`);
    expect(ymd(u.body.dueDate)).toBe("2030-03-06");
    expect(u.body.activationOffsetDays).toBe(4);

    // concluir: 1º aprovador ativa, 2º fica aguardando, desdobramento ativa com offset
    await agent.patch(`${base}/${pid}/status`).send({ status: "completed" });
    const today = todayBRT();
    const r1 = await agent.get(`${base}/${a1.body.id}`);
    const r2 = await agent.get(`${base}/${a2.body.id}`);
    const ru = await agent.get(`${base}/${un.body.id}`);
    expect(r1.body.status).toBe("in_progress");
    expect(ymd(r1.body.dueDate)).toBe(plusDays(today, 2));
    expect(r2.body.status).toBe("pending");
    expect(ymd(r2.body.dueDate)).toBe(plusDays(today, 4));
    expect(ru.body.status).toBe("in_progress");
    expect(ymd(ru.body.dueDate)).toBe(plusDays(today, 5));
  });

  it("modalidade ativação + dias numa tarefa comum, com recálculo ao reativar", async () => {
    const { agent, workspaceId } = await setup();
    const base = `/api/workspaces/${workspaceId}/tasks`;
    const t = await agent.post(base).send({ title: "Ativa", scheduleMode: "ativacao", activationDays: 4 });
    expect(t.status).toBe(201);
    expect(t.body.scheduleMode).toBe("ativacao");
    expect(t.body.dueDate).toBeNull();
    const id = t.body.id as string;

    await agent.patch(`${base}/${id}/status`).send({ status: "in_progress" });
    let r = await agent.get(`${base}/${id}`);
    expect(ymd(r.body.dueDate)).toBe(plusDays(todayBRT(), 4));

    await agent.patch(`${base}/${id}`).send({ activationDays: 0 });
    r = await agent.get(`${base}/${id}`);
    expect(ymd(r.body.dueDate)).toBe(todayBRT());

    // voltar a aguardar limpa o prazo da ativação anterior (migration 0043)
    const waiting = await agent.patch(`${base}/${id}/status`).send({ status: "pending" });
    expect(waiting.body.dueDate).toBeNull();
    expect(waiting.body.overdue).toBe(false);
    await agent.patch(`${base}/${id}`).send({ activationDays: 1 });
    await agent.patch(`${base}/${id}/status`).send({ status: "in_progress" });
    r = await agent.get(`${base}/${id}`);
    expect(ymd(r.body.dueDate)).toBe(plusDays(todayBRT(), 1));
  });

  it("no plano: desdobramento ganha card; status pelo card cascateia", async () => {
    const { agent, workspaceId } = await setup();
    const mapRes = await agent.post(`/api/workspaces/${workspaceId}/maps`).send({ name: "Plano" });
    const mapId = mapRes.body.id as string;
    const cardRes = await agent
      .post(`/api/workspaces/${workspaceId}/maps/${mapId}/cards`)
      .send({ title: "Arte", positionX: 100, positionY: 100 });
    const pid = cardRes.body.taskId as string;
    const cardId = cardRes.body.id as string;
    const base = `/api/workspaces/${workspaceId}/tasks`;
    const un = await agent.post(`${base}/${pid}/unfolding`).send({});
    expect(un.status).toBe(201);
    expect(un.body.mapId).toBe(mapId);

    const map = await agent.get(`/api/workspaces/${workspaceId}/maps/${mapId}`);
    const unCard = (map.body.cards as { taskId: string; positionX: number }[]).find((c) => c.taskId === un.body.id);
    expect(unCard).toBeTruthy();
    expect(unCard!.positionX).toBe(100);

    const st = await agent
      .patch(`/api/workspaces/${workspaceId}/maps/${mapId}/cards/${cardId}/task/status`)
      .send({ status: "completed" });
    expect(st.status).toBe(200);
    const u = await agent.get(`${base}/${un.body.id}`);
    expect(u.body.status).toBe("in_progress");
    expect(ymd(u.body.dueDate)).toBe(plusDays(todayBRT(), 2));
  });
});
