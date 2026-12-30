import { describe, it, expect, afterAll } from "vitest";
import { db } from "@workspace/db";
import { users } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { makeAgent, registerAndLogin, deleteUser } from "./helpers";

const ROUTE = "/api/auth/me/password";
// Valores de teste, gerados aqui; nunca são senhas reais.
const NEW_PASSWORD = "Nova-Senha-de-Teste-1";

describe("troca de senha (POST /api/auth/me/password)", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) await deleteUser(id);
  });

  async function freshUser() {
    const ctx = await registerAndLogin();
    createdUserIds.push(ctx.user.id);
    return ctx;
  }

  async function loginStatus(email: string, password: string): Promise<number> {
    const res = await makeAgent().post("/api/auth/login").send({ email, password });
    return res.status;
  }

  it("troca a senha: a antiga para de valer, a nova entra e a sessão atual continua", async () => {
    const { agent, user } = await freshUser();

    const res = await agent
      .post(ROUTE)
      .send({ currentPassword: user.password, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    // A sessão de quem trocou continua válida.
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);

    expect(await loginStatus(user.email, NEW_PASSWORD)).toBe(200);
    expect(await loginStatus(user.email, user.password)).toBe(401);
  });

  it("recusa quando a senha atual está errada e mantém a senha", async () => {
    const { agent, user } = await freshUser();

    const res = await agent
      .post(ROUTE)
      .send({ currentPassword: "senha-atual-errada", newPassword: NEW_PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("invalid_current_password");

    expect(await loginStatus(user.email, user.password)).toBe(200);
  });

  it("recusa senha nova curta, longa demais ou igual à atual", async () => {
    const { agent, user } = await freshUser();

    const short = await agent
      .post(ROUTE)
      .send({ currentPassword: user.password, newPassword: "curta12" });
    expect(short.status).toBe(400);
    expect(short.body.error).toBe("password_too_short");

    // bcrypt só considera os primeiros 72 bytes: acima disso a senha seria cortada.
    const long = await agent
      .post(ROUTE)
      .send({ currentPassword: user.password, newPassword: "a".repeat(73) });
    expect(long.status).toBe(400);
    expect(long.body.error).toBe("password_too_long");

    const same = await agent
      .post(ROUTE)
      .send({ currentPassword: user.password, newPassword: user.password });
    expect(same.status).toBe(400);
    expect(same.body.error).toBe("same_password");

    const missing = await agent.post(ROUTE).send({ newPassword: NEW_PASSWORD });
    expect(missing.status).toBe(400);

    expect(await loginStatus(user.email, user.password)).toBe(200);
  });

  it("não devolve a senha nem o hash em nenhuma resposta", async () => {
    const { agent, user } = await freshUser();

    const bad = await agent
      .post(ROUTE)
      .send({ currentPassword: "senha-atual-errada", newPassword: "curta12" });
    const ok = await agent
      .post(ROUTE)
      .send({ currentPassword: user.password, newPassword: NEW_PASSWORD });

    const [row] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    for (const res of [bad, ok]) {
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(NEW_PASSWORD);
      expect(text).not.toContain("curta12");
      expect(text).not.toContain(user.password);
      expect(text).not.toContain(row.passwordHash);
    }
    // O banco guarda só o hash.
    expect(row.passwordHash).not.toContain(NEW_PASSWORD);
    expect(row.passwordHash.startsWith("$2")).toBe(true);
  });

  it("exige sessão", async () => {
    const res = await makeAgent()
      .post(ROUTE)
      .send({ currentPassword: "qualquer-uma", newPassword: NEW_PASSWORD });
    expect(res.status).toBe(401);
  });

  it("bloqueia depois de 5 tentativas com a senha atual errada", async () => {
    const { agent, user } = await freshUser();

    for (let i = 0; i < 5; i++) {
      const res = await agent
        .post(ROUTE)
        .send({ currentPassword: "senha-atual-errada", newPassword: NEW_PASSWORD });
      expect(res.status).toBe(403);
    }
    const blocked = await agent
      .post(ROUTE)
      .send({ currentPassword: user.password, newPassword: NEW_PASSWORD });
    expect(blocked.status).toBe(429);

    // O bloqueio é por usuário: outra pessoa troca a senha normalmente.
    const other = await freshUser();
    const otherRes = await other.agent
      .post(ROUTE)
      .send({ currentPassword: other.user.password, newPassword: NEW_PASSWORD });
    expect(otherRes.status).toBe(200);
  });
});
