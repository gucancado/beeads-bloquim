/**
 * Regras da troca de senha (`POST /api/auth/me/password`). As mesmas regras
 * valem no servidor (`artifacts/api-server/src/routes/auth.ts`); aqui elas só
 * antecipam o erro para a pessoa não gastar uma tentativa à toa.
 */

export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt só considera os primeiros 72 bytes; acima disso a senha seria cortada. */
export const PASSWORD_MAX_BYTES = 72;

export interface PasswordChangeForm {
  current: string;
  next: string;
  confirm: string;
}

export type PasswordChangeField = keyof PasswordChangeForm;

export type PasswordChangeErrors = Partial<Record<PasswordChangeField, string>>;

export function validatePasswordChange(form: PasswordChangeForm): PasswordChangeErrors {
  const errors: PasswordChangeErrors = {};

  if (!form.current) errors.current = "informe a senha atual";

  if (form.next.length < PASSWORD_MIN_LENGTH) {
    errors.next = `a senha nova precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres`;
  } else if (new TextEncoder().encode(form.next).length > PASSWORD_MAX_BYTES) {
    errors.next = `a senha nova é longa demais (máximo de ${PASSWORD_MAX_BYTES} caracteres)`;
  } else if (form.current && form.next === form.current) {
    errors.next = "a senha nova precisa ser diferente da atual";
  }

  if (!form.confirm) errors.confirm = "repita a senha nova";
  else if (form.confirm !== form.next) errors.confirm = "a confirmação não é igual à senha nova";

  return errors;
}

/** Erro da chamada: guarda só o status e o código do servidor, nunca o que foi digitado. */
export class PasswordChangeRequestError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null) {
    super(`password change failed (${status})`);
    this.name = "PasswordChangeRequestError";
    this.status = status;
    this.code = code;
  }
}

const GENERIC_ERROR = "não foi possível trocar a senha. tente de novo";

/** Mensagem exibível e, quando faz sentido, o campo a que ela pertence. */
export function passwordChangeError(e: unknown): { field?: PasswordChangeField; message: string } {
  if (!(e instanceof PasswordChangeRequestError)) return { message: GENERIC_ERROR };

  switch (e.code) {
    case "invalid_current_password":
      return { field: "current", message: "a senha atual não confere" };
    case "password_too_short":
      return {
        field: "next",
        message: `a senha nova precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres`,
      };
    case "password_too_long":
      return {
        field: "next",
        message: `a senha nova é longa demais (máximo de ${PASSWORD_MAX_BYTES} caracteres)`,
      };
    case "same_password":
      return { field: "next", message: "a senha nova precisa ser diferente da atual" };
  }

  if (e.status === 429) return { message: "muitas tentativas. espere alguns minutos e tente de novo" };
  if (e.status === 401) return { message: "sua sessão expirou. entre de novo para trocar a senha" };
  return { message: GENERIC_ERROR };
}
