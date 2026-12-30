import { describe, it, expect } from "vitest";
import {
  validatePasswordChange,
  passwordChangeError,
  PasswordChangeRequestError,
} from "./passwordChange";

// Valores de teste; nunca são senhas reais.
const ok = { current: "senha-antiga-1", next: "senha-nova-123", confirm: "senha-nova-123" };

describe("validatePasswordChange", () => {
  it("aceita senha nova válida e confirmada", () => {
    expect(validatePasswordChange(ok)).toEqual({});
  });

  it("exige a senha atual", () => {
    expect(validatePasswordChange({ ...ok, current: "" }).current).toBe("informe a senha atual");
  });

  it("exige pelo menos 8 caracteres na senha nova", () => {
    const errors = validatePasswordChange({ ...ok, next: "curta12", confirm: "curta12" });
    expect(errors.next).toBe("a senha nova precisa ter pelo menos 8 caracteres");
  });

  it("recusa senha nova acima de 72 bytes (limite do bcrypt), contando acentos", () => {
    const long = "a".repeat(73);
    expect(validatePasswordChange({ ...ok, next: long, confirm: long }).next).toBe(
      "a senha nova é longa demais (máximo de 72 caracteres)",
    );
    // 37 × "é" = 74 bytes em UTF-8, embora sejam só 37 caracteres.
    const accented = "é".repeat(37);
    expect(validatePasswordChange({ ...ok, next: accented, confirm: accented }).next).toBeDefined();
    expect(validatePasswordChange({ ...ok, next: "a".repeat(72), confirm: "a".repeat(72) })).toEqual({});
  });

  it("recusa senha nova igual à atual", () => {
    const errors = validatePasswordChange({ current: ok.current, next: ok.current, confirm: ok.current });
    expect(errors.next).toBe("a senha nova precisa ser diferente da atual");
  });

  it("exige confirmação igual à senha nova", () => {
    expect(validatePasswordChange({ ...ok, confirm: "senha-nova-124" }).confirm).toBe(
      "a confirmação não é igual à senha nova",
    );
    expect(validatePasswordChange({ ...ok, confirm: "" }).confirm).toBe("repita a senha nova");
  });
});

describe("passwordChangeError", () => {
  it("senha atual errada vai para o campo da senha atual", () => {
    const e = new PasswordChangeRequestError(403, "invalid_current_password");
    expect(passwordChangeError(e)).toEqual({ field: "current", message: "a senha atual não confere" });
  });

  it("erros de validação do servidor vão para o campo da senha nova", () => {
    expect(passwordChangeError(new PasswordChangeRequestError(400, "password_too_short")).field).toBe("next");
    expect(passwordChangeError(new PasswordChangeRequestError(400, "password_too_long")).field).toBe("next");
    expect(passwordChangeError(new PasswordChangeRequestError(400, "same_password")).field).toBe("next");
  });

  it("limite de tentativas e sessão expirada têm mensagem própria, sem campo", () => {
    expect(passwordChangeError(new PasswordChangeRequestError(429, "Too Many Requests"))).toEqual({
      message: "muitas tentativas. espere alguns minutos e tente de novo",
    });
    expect(passwordChangeError(new PasswordChangeRequestError(401, "Unauthorized"))).toEqual({
      message: "sua sessão expirou. entre de novo para trocar a senha",
    });
  });

  it("qualquer outro erro vira mensagem genérica", () => {
    expect(passwordChangeError(new Error("Failed to fetch"))).toEqual({
      message: "não foi possível trocar a senha. tente de novo",
    });
    expect(passwordChangeError(new PasswordChangeRequestError(500, null))).toEqual({
      message: "não foi possível trocar a senha. tente de novo",
    });
  });
});
