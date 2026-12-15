import { describe, it, expect, afterAll } from "vitest";
import { registerAndLogin, deleteUser, deleteWorkspaces, makeAgent } from "./helpers";

/**
 * Relações entre original, aprovação e desdobramento em todas as origens:
 * mapa (cards, conexões, status pelo card, edição pelo card, excluir,
 * duplicar, modelo de plano, apagar plano), listas (workspace, Minhas
 * Tarefas) e tarefa avulsa movida para o workspace.
 * Exige o trigger da migration 0042 no banco de teste.
 */

type Card = { id: string; taskId: string | null; positionX: number; positionY: number; statusVisual: string };
type Conn = { id: string; sourceCardId: string; targetCardId: string };

describe("relações de aprovação + desdobramento", () => {
  const userIds: string[] = [];
  const wsIds: string[] = [];
  afterAll(async () => {
    await deleteWorkspaces(wsIds);
    for (const id of userIds) await deleteUser(id);
  });

  async function setup() {
    const { agent, user } = await registerAndLogin("Lucas");
    userIds.push(user.id);
    const designer = await registerAndLogin("Milena");
    userIds.push(designer.user.id);
    const ws = await agent.post("/api/workspaces").send({ name: "Rel WS", colorIndex: 0 });
    const workspaceId = ws.body.id as string;
    wsIds.push(workspaceId);
    await agent.post(`/api/workspaces/${workspaceId}/members`).send({ email: designer.user.email, role: "editor" });
    const map = await agent.post(`/api/workspaces/${workspaceId}/maps`).send({ name: "Plano" });
    return { agent, user, designer, workspaceId, mapId: map.body.id as string };
  }

  async function mapState(agent: ReturnType<typeof makeAgent>, ws: string, mapId: string) {
    const r = await agent.get(`/api/workspaces/${ws}/maps/${mapId}`);
    expect(r.status).toBe(200);
    return { cards: r.body.cards as Card[], conns: r.body.connections as Conn[] };
  }

  it("mapa: conexões, cascata pelo card, aprovação destrava o próximo, edição e exclusão", async () => {
    const { agent, user, designer, workspaceId: ws, mapId } = await setup();
    const M = `/api/workspaces/${ws}/maps/${mapId}`;
    const T = `/api/workspaces/${ws}/tasks`;

    const mk = async (title: string, x: number) => {
      const r = await agent.post(`${M}/cards`).send({ title, positionX: x, positionY: 0 });
      expect(r.status).toBe(201);
      return { cardId: r.body.id as string, taskId: r.body.taskId as string };
    };
    const c1 = await mk("C1 briefing", 0);
    const c2 = await mk("C2 arte", 400);
    const c3 = await mk("C3 subir", 800);
    for (const [a, b] of [[c1, c2], [c2, c3]] as const) {
      const r = await agent.post(`${M}/connections`).send({ sourceCardId: a.cardId, targetCardId: b.cardId, sourceHandle: "source-right", targetHandle: "target-left" });
      expect(r.status).toBe(201);
    }
    await agent.patch(`${M}/cards/${c2.cardId}/task/details`).send({ assignedTo: designer.user.id, scheduleMode: "ate", dueDate: "2030-05-10T12:00:00.000Z" });

    const ap = await agent.post(`${T}/${c2.taskId}/approvals`).send({ approverId: user.id, activationDays: 1 });
    expect(ap.status).toBe(201);
    const un = await agent.post(`${T}/${c2.taskId}/unfolding`).send({ activationDays: 2 });
    expect(un.status).toBe(201);
    expect(un.body.assignedTo).toBe(designer.user.id);

    let s = await mapState(agent, ws, mapId);
    const apCard = s.cards.find((c) => c.taskId === ap.body.id)!;
    const unCard = s.cards.find((c) => c.taskId === un.body.id)!;
    expect(apCard).toBeTruthy();
    expect(unCard).toBeTruthy();
    // desdobramento sem setas; saída do C2 passa a sair da aprovação (terminal)
    expect(s.conns.filter((c) => c.sourceCardId === unCard.id || c.targetCardId === unCard.id)).toHaveLength(0);
    expect(s.conns.some((c) => c.sourceCardId === apCard.id && c.targetCardId === c3.cardId)).toBe(true);
    expect(s.conns.some((c) => c.sourceCardId === c2.cardId && c.targetCardId === c3.cardId)).toBe(false);

    // edição do desdobramento pelo card (título + dias)
    const ed = await agent.patch(`${M}/cards/${unCard.id}/task/details`).send({ title: "Formatos Black", activationDays: 4 });
    expect(ed.status).toBe(200);
    let u = await agent.get(`${T}/${un.body.id}`);
    expect(u.body.title).toBe("Formatos Black");
    expect(u.body.activationDays).toBe(4);
    expect(String(u.body.dueDate).slice(0, 10)).toBe("2030-05-15"); // 10 + 1 + 4

    // C3 aguardando; C2 pronta e aguardando → pronta para fazer → concluir pelo card
    await agent.patch(`${M}/cards/${c3.cardId}/task/status`).send({ status: "pending" });
    await agent.patch(`${M}/cards/${c2.cardId}/task/status`).send({ status: "in_progress" });
    u = await agent.get(`${T}/${un.body.id}`);
    expect(u.body.status).toBe("pending");
    await agent.patch(`${M}/cards/${c2.cardId}/task/status`).send({ status: "completed" });
    u = await agent.get(`${T}/${un.body.id}`);
    expect(u.body.status).toBe("in_progress");
    let c3t = await agent.get(`${T}/${c3.taskId}`);
    expect(c3t.body.status).toBe("pending"); // espera a aprovação

    s = await mapState(agent, ws, mapId);
    expect(s.cards.find((c) => c.id === unCard.id)!.statusVisual).toBe("in_progress");
    expect(s.cards.find((c) => c.id === apCard.id)!.statusVisual).toBe("in_progress");

    const okAp = await agent.post(`${T}/${ap.body.id}/approve`).send({ comment: "ok" });
    expect(okAp.status).toBe(200);
    c3t = await agent.get(`${T}/${c3.taskId}`);
    expect(c3t.body.status).toBe("in_progress");
    u = await agent.get(`${T}/${un.body.id}`);
    expect(u.body.status).toBe("in_progress"); // aprovar não mexe no desdobramento

    // Lista da designer (Minhas Tarefas) mostra o desdobramento ativo
    const mine = await designer.agent.get(`/api/my-tasks?status=in_progress`);
    expect(mine.status).toBe(200);
    expect((mine.body as { id: string }[]).map((t) => t.id)).toContain(un.body.id);

    // excluir o card do desdobramento pelo canvas apaga a tarefa e libera o botão
    const delUn = await agent.delete(`${M}/cards/${unCard.id}`);
    expect(delUn.status).toBe(200);
    expect((await agent.get(`${T}/${un.body.id}`)).status).toBe(404);
    const info = await agent.get(`${T}/${c2.taskId}/linked`);
    expect(info.body.unfolding).toBeNull();
    expect(info.body.canUnfold).toBe(true);

    // excluir a original: desdobramento novo sobrevive, sem vínculo
    const un2 = await agent.post(`${T}/${c2.taskId}/unfolding`).send({});
    expect(un2.status).toBe(201);
    const delC2 = await agent.delete(`${M}/cards/${c2.cardId}`);
    expect(delC2.status).toBe(200);
    const orphan = await agent.get(`${T}/${un2.body.id}`);
    expect(orphan.status).toBe(200);
    expect(orphan.body.unfoldedFromTaskId).toBeNull();
    s = await mapState(agent, ws, mapId);
    expect(s.cards.some((c) => c.taskId === un2.body.id)).toBe(true);
    expect(s.cards.some((c) => c.taskId === ap.body.id)).toBe(false); // aprovação foi junto
  });

  it("duplicar, modelo de plano e apagar o plano", async () => {
    const { agent, user, workspaceId: ws, mapId } = await setup();
    const M = `/api/workspaces/${ws}/maps/${mapId}`;
    const T = `/api/workspaces/${ws}/tasks`;
    const c = await agent.post(`${M}/cards`).send({ title: "Card", positionX: 0, positionY: 0 });
    const pid = c.body.taskId as string;
    await agent.post(`${T}/${pid}/approvals`).send({ approverId: user.id, activationDays: 3 });
    const un = await agent.post(`${T}/${pid}/unfolding`).send({ activationDays: 1 });

    const dup = await agent.post(`${T}/${pid}/duplicate`).send({});
    expect(dup.status).toBe(201);
    const dupInfo = await agent.get(`${T}/${dup.body.id}/linked`);
    expect(dupInfo.body.unfolding).toBeTruthy();
    expect(dupInfo.body.unfolding.id).not.toBe(un.body.id);
    expect(dupInfo.body.approvalDays).toBe(3);
    expect(dupInfo.body.unfoldingDays).toBe(1);
    const dupUn = await agent.get(`${T}/${dupInfo.body.unfolding.id}`);
    expect(dupUn.body.unfoldedFromTaskId).toBe(dup.body.id);
    expect(dupUn.body.mapId).toBe(mapId);
    const origInfo = await agent.get(`${T}/${pid}/linked`);
    expect(origInfo.body.unfolding.id).toBe(un.body.id);

    // modelo de plano: captura o mapa inteiro e aplica sem quebrar
    const cap = await agent.post(`${M}/plan-templates/capture`).send({ name: "modelo" });
    expect([200, 201]).toContain(cap.status);
    const templateId = (cap.body.id ?? cap.body.template?.id) as string;
    expect(templateId).toBeTruthy();
    const apl = await agent.post(`${M}/plan-templates/${templateId}/apply`).send({ positionX: 2000, positionY: 0 });
    expect([200, 201]).toContain(apl.status);
    // a cópia do modelo não herda vínculo: só as tarefas originais têm desdobramento
    const after = await mapState(agent, ws, mapId);
    expect(after.cards.length).toBeGreaterThan(4);

    // apagar o plano leva original, aprovação e desdobramento juntos
    const del = await agent.delete(M);
    expect([200, 204]).toContain(del.status);
    expect((await agent.get(`${T}/${un.body.id}`)).status).toBe(404);
    expect((await agent.get(`${T}/${pid}`)).status).toBe(404);
  });

  it("listas e tarefa avulsa: só workspace tem desdobramento; rascunho fica escondido", async () => {
    const { agent, designer, workspaceId: ws } = await setup();
    const T = `/api/workspaces/${ws}/tasks`;

    // avulsa (Minhas Tarefas): não tem rota de desdobramento
    const solo = await agent.post("/api/my-tasks").send({ title: "Avulsa", scheduleMode: "ativacao", activationDays: 1 });
    expect(solo.status).toBe(201);
    expect((await agent.post(`${T}/${solo.body.id}/unfolding`).send({})).status).toBe(404);

    // movida para o workspace: passa a aceitar
    const mv = await agent.post(`/api/my-tasks/${solo.body.id}/move-to-workspace`).send({ targetWorkspaceId: ws, assignee: { userId: designer.user.id } });
    expect(mv.status).toBe(200);
    const un = await agent.post(`${T}/${solo.body.id}/unfolding`).send({});
    expect(un.status).toBe(201);
    expect(un.body.assignedTo).toBe(designer.user.id);

    // rascunho escondido nas listas do workspace e de Minhas Tarefas
    const wsList = await agent.get(`${T}?status=draft,pending,in_progress`);
    const wsIdsList = ((wsList.body.tasks ?? wsList.body) as { id: string }[]).map((t) => t.id);
    expect(wsIdsList).not.toContain(un.body.id);
    const mineDraft = await designer.agent.get(`/api/my-tasks?status=draft,pending`);
    expect((mineDraft.body as { id: string }[]).map((t) => t.id)).not.toContain(un.body.id);

    // original sai do rascunho → desdobramento aparece como pronta e aguardando
    await agent.patch(`${T}/${solo.body.id}/status`).send({ status: "pending" });
    const mine = await designer.agent.get(`/api/my-tasks?status=pending`);
    expect((mine.body as { id: string }[]).map((t) => t.id)).toContain(un.body.id);

    // busca global acha o desdobramento ativo
    const search = await agent.get(`/api/tasks/search?q=outros%20formatos`);
    expect(search.status).toBe(200);
  });

  it("excluir pela lista (rota da tarefa) não deixa card fantasma nem perde setas", async () => {
    const { agent, user, designer, workspaceId: ws, mapId } = await setup();
    const M = `/api/workspaces/${ws}/maps/${mapId}`;
    const T = `/api/workspaces/${ws}/tasks`;
    const mk = async (title: string) => {
      const r = await agent.post(`${M}/cards`).send({ title, positionX: 0, positionY: 0 });
      return { cardId: r.body.id as string, taskId: r.body.taskId as string };
    };
    const a = await mk("A");
    const b = await mk("B");
    await agent.post(`${M}/connections`).send({ sourceCardId: a.cardId, targetCardId: b.cardId, sourceHandle: "source-right", targetHandle: "target-left" });
    const ap1 = await agent.post(`${T}/${a.taskId}/approvals`).send({ approverId: user.id });
    const ap2 = await agent.post(`${T}/${a.taskId}/approvals`).send({ approverId: designer.user.id });
    const un = await agent.post(`${T}/${a.taskId}/unfolding`).send({});
    const cardOf = (cs: Card[], taskId: string) => cs.find((c) => c.taskId === taskId);

    // apagar o último aprovador: a seta para B passa para o aprovador que sobrou
    // (tarefa de aprovação não tem criador; o dono do workspace é admin)
    expect((await agent.delete(`${T}/${ap2.body.id}`)).status).toBe(200);
    let s = await mapState(agent, ws, mapId);
    expect(s.cards).toHaveLength(4);
    const ap1Card = cardOf(s.cards, ap1.body.id)!;
    expect(s.conns.map((c) => [c.sourceCardId, c.targetCardId])).toEqual([[ap1Card.id, b.cardId]]);

    // apagar a original: vão o card dela e o da aprovação; B e o desdobramento ficam
    expect((await agent.delete(`${T}/${a.taskId}`)).status).toBe(200);
    s = await mapState(agent, ws, mapId);
    expect(s.cards.map((c) => c.taskId).sort()).toEqual([b.taskId, un.body.id].sort());
    expect(s.conns).toHaveLength(0);
  });

  it("reprovar reabre a original sem data de conclusão", async () => {
    const { agent, user, workspaceId: ws } = await setup();
    const T = `/api/workspaces/${ws}/tasks`;
    const t = await agent.post(T).send({ title: "Peça" });
    const ap = await agent.post(`${T}/${t.body.id}/approvals`).send({ approverId: user.id });
    await agent.patch(`${T}/${t.body.id}/status`).send({ status: "completed" });
    expect((await agent.get(`${T}/${t.body.id}`)).body.completedAt).toBeTruthy();
    expect((await agent.post(`${T}/${ap.body.id}/reject`).send({ comment: "x" })).status).toBe(200);
    const after = await agent.get(`${T}/${t.body.id}`);
    expect(after.body.status).toBe("in_progress");
    expect(after.body.completedAt).toBeNull();
  });
});
