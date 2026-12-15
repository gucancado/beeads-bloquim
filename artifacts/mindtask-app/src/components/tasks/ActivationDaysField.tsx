// Campo de "nº de dias" usado na modalidade de prazo "ativação + dias" e nos
// dias de aprovação/desdobramento. Autosave no blur/Enter (convenção do app);
// só dispara quando o valor muda e é um inteiro >= 0.
import { useEffect, useState } from "react";
import { formatDueDate } from "@/lib/utils";

export function DaysInput({
  value,
  onCommit,
  ariaLabel,
  disabled,
}: {
  value: number;
  onCommit: (n: number) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = () => {
    const n = Number(draft);
    if (!Number.isInteger(n) || n < 0 || n > 365) {
      setDraft(String(value));
      return;
    }
    if (n !== value) onCommit(n);
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={365}
      step={1}
      aria-label={ariaLabel}
      disabled={disabled}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      className="w-14 h-8 rounded-lg border border-input bg-background px-2 text-sm text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
    />
  );
}

/** Bloco da modalidade "ativação + dias" no modal de tarefa. */
export function ActivationDaysField({
  days,
  offsetDays,
  dueDate,
  onCommit,
}: {
  days: number;
  /** Desdobramento com aprovação antes: dias da cadeia de aprovação somados. */
  offsetDays?: number | null;
  dueDate: string;
  onCommit: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground lowercase flex-wrap">
      <span>pronta para fazer +</span>
      <DaysInput value={days} onCommit={onCommit} ariaLabel="dias após a ativação" />
      <span>{days === 1 ? "dia" : "dias"}</span>
      {!!offsetDays && <span>+ {offsetDays} da aprovação</span>}
      <span className="text-foreground/80">
        {dueDate ? `· até ${formatDueDate(dueDate)}` : "· prazo calculado na ativação"}
      </span>
    </div>
  );
}
