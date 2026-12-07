import { Calendar as DsCalendar, type CalendarProps } from "@beeads/ui";

/**
 * Calendário padrão do Bloquim, igual ao do filtro de período do painel
 * (beeads-central-de-dados, `DatePopover`). O `index.css` daqui redefine
 * `primary`/`accent`, então as cores do dia escolhido e de hoje usam os tokens
 * de marca direto; com os semânticos, hoje ficava ilegível no tema escuro.
 */
export function Calendar({ classNames, ...props }: CalendarProps) {
  return (
    <DsCalendar
      classNames={{
        selected: "bg-ink text-paper dark:bg-paper dark:text-ink",
        today: "bg-honey text-ink",
        ...classNames,
      }}
      {...props}
    />
  );
}
