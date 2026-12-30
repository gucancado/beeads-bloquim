import { useRef, useState } from "react";
import { Button, Input } from "@beeads/ui";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { useChangePassword } from "@/hooks/useProfile";
import { useToast } from "@/hooks/use-toast";
import {
  PASSWORD_MIN_LENGTH,
  passwordChangeError,
  validatePasswordChange,
  type PasswordChangeErrors,
  type PasswordChangeField,
  type PasswordChangeForm,
} from "@/lib/passwordChange";

const EMPTY: PasswordChangeForm = { current: "", next: "", confirm: "" };

const FIELDS: {
  name: PasswordChangeField;
  label: string;
  autoComplete: "current-password" | "new-password";
  hint?: string;
}[] = [
  { name: "current", label: "senha atual", autoComplete: "current-password" },
  {
    name: "next",
    label: "senha nova",
    autoComplete: "new-password",
    hint: `pelo menos ${PASSWORD_MIN_LENGTH} caracteres`,
  },
  { name: "confirm", label: "repita a senha nova", autoComplete: "new-password" },
];

interface ChangePasswordSectionProps {
  /** E-mail da conta: vai num campo oculto para o gerenciador de senhas atualizar o registro certo. */
  email?: string;
}

/**
 * Troca de senha no perfil. É exceção à regra de autosave do app (como login e
 * cadastro): só grava ao clicar em "salvar nova senha". O que é digitado fica
 * só no estado deste componente e some ao fechar a seção ou o perfil.
 */
export function ChangePasswordSection({ email }: ChangePasswordSectionProps) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PasswordChangeForm>(EMPTY);
  const [errors, setErrors] = useState<PasswordChangeErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const inputRefs = useRef<Partial<Record<PasswordChangeField, HTMLInputElement | null>>>({});
  const changePassword = useChangePassword();
  const { toast } = useToast();

  const reset = () => {
    setForm(EMPTY);
    setErrors({});
    setFormError(null);
    setVisible(false);
  };

  const close = () => {
    reset();
    setOpen(false);
  };

  const setField = (name: PasswordChangeField, value: string) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }));
    if (formError) setFormError(null);
  };

  const focusFirstError = (found: PasswordChangeErrors) => {
    const first = FIELDS.find((f) => found[f.name]);
    if (first) inputRefs.current[first.name]?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (changePassword.isPending) return;

    const found = validatePasswordChange(form);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      focusFirstError(found);
      return;
    }

    changePassword.mutate(
      { currentPassword: form.current, newPassword: form.next },
      {
        onSuccess: () => {
          close();
          toast({ title: "Senha trocada com sucesso." });
        },
        onError: (err) => {
          const { field, message } = passwordChangeError(err);
          if (field) {
            const next = { [field]: message };
            setErrors(next);
            focusFirstError(next);
          } else {
            setFormError(message);
          }
        },
      },
    );
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center gap-3 p-3 rounded-xl border bg-background hover:bg-accent/30 transition-colors text-left"
      >
        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
          <KeyRound className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium lowercase">Trocar senha</p>
          <p className="text-xs text-muted-foreground lowercase">
            A mesma senha entra no Bloquim e na central de dados
          </p>
        </div>
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label="trocar senha"
      className="space-y-3 p-3 rounded-xl border bg-background"
    >
      {/* Campo oculto: diz ao gerenciador de senhas de qual conta é a senha nova. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={email ?? ""}
        readOnly
        hidden
      />

      {FIELDS.map((field, index) => {
        const id = `profile-password-${field.name}`;
        const error = errors[field.name];
        const describedBy = error ? `${id}-error` : field.hint ? `${id}-hint` : undefined;
        return (
          <div key={field.name}>
            <label htmlFor={id} className="text-xs text-muted-foreground mb-1 block lowercase">
              {field.label}
            </label>
            <Input
              id={id}
              ref={(el) => {
                inputRefs.current[field.name] = el;
              }}
              type={visible ? "text" : "password"}
              autoComplete={field.autoComplete}
              autoFocus={index === 0}
              value={form[field.name]}
              onChange={(e) => setField(field.name, e.target.value)}
              // readOnly (e não disabled) enquanto envia: campo desabilitado não
              // recebe foco, e o erro do servidor devolve o foco ao campo errado.
              readOnly={changePassword.isPending}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              className="rounded-xl bg-background"
            />
            {error ? (
              <p id={`${id}-error`} role="alert" className="text-xs text-destructive mt-1">
                {error}
              </p>
            ) : field.hint ? (
              <p id={`${id}-hint`} className="text-xs text-muted-foreground mt-1">
                {field.hint}
              </p>
            ) : null}
          </div>
        );
      })}

      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-pressed={visible}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        {visible ? "esconder senhas" : "mostrar senhas"}
      </button>

      {formError && (
        <p role="alert" className="text-xs text-destructive">
          {formError}
        </p>
      )}

      <div className="flex gap-2 pt-1">
        <Button type="submit" size="sm" className="rounded-xl" disabled={changePassword.isPending}>
          {changePassword.isPending && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
          <span className="lowercase">Salvar nova senha</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="rounded-xl"
          onClick={close}
          disabled={changePassword.isPending}
        >
          <span className="lowercase">Cancelar</span>
        </Button>
      </div>
    </form>
  );
}
