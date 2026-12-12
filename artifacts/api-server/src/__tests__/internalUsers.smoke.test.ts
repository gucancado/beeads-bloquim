import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { makeAgent, registerAndLogin, deleteUser } from "./helpers";

const ENDPOINT = "/api/internal/users";
const VALID_TOKEN = "test-internal-api-secret-users";

describe("GET /api/internal/users", () => {
  const createdUserIds: string[] = [];
  let userId: string;
  let savedServiceToken: string | undefined;

  beforeAll(async () => {
    savedServiceToken = process.env.INTERNAL_API_SECRET;
    process.env.INTERNAL_API_SECRET = VALID_TOKEN;
    const { agent, user } = await registerAndLogin();
    userId = user.id;
    createdUserIds.push(user.id);
    const p = await agent.patch("/api/auth/me").send({ whatsapp: "+55 31 99999-0000" });
    if (p.status !== 200) throw new Error(`profile update failed: ${p.status}`);
  });

  afterAll(async () => {
    if (savedServiceToken !== undefined) process.env.INTERNAL_API_SECRET = savedServiceToken;
    else delete process.env.INTERNAL_API_SECRET;
    for (const id of createdUserIds) await deleteUser(id);
  });

  it("valid token → 200 com o whatsapp do perfil", async () => {
    const res = await makeAgent().get(`${ENDPOINT}?ids=${userId}`).set("x-internal-secret", VALID_TOKEN);
    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(1);
    expect(res.body.users[0]).toMatchObject({ id: userId, whatsapp: "+55 31 99999-0000" });
  });

  it("ignora id malformado e id inexistente", async () => {
    const res = await makeAgent()
      .get(`${ENDPOINT}?ids=nao-e-uuid,00000000-0000-0000-0000-000000000000,${userId}`)
      .set("x-internal-secret", VALID_TOKEN);
    expect(res.status).toBe(200);
    expect(res.body.users.map((u: { id: string }) => u.id)).toEqual([userId]);
  });

  it("sem ids → 200 com lista vazia", async () => {
    const res = await makeAgent().get(ENDPOINT).set("x-internal-secret", VALID_TOKEN);
    expect(res.body).toEqual({ users: [] });
  });

  it("missing x-internal-secret → 401", async () => {
    const res = await makeAgent().get(`${ENDPOINT}?ids=${userId}`);
    expect(res.status).toBe(401);
  });
});
