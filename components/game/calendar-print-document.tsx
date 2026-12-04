import Link from "next/link";

import { CalendarPrintButton } from "@/components/game/calendar-print-button";
import { calendarCategoryLabel, calendarObjectiveLabel, paginateCalendarForPrint, type CalendarExportModel } from "@/lib/game/calendar-export";
import { RACE_CATEGORY_CODES, RACE_CATEGORY_STYLE } from "@/lib/game/race-calendar";

import styles from "./calendar-print-document.module.css";

export function CalendarPrintDocument({ model }: { model: CalendarExportModel }) {
  const { locale, gameYear } = model;
  const fr = locale === "fr";
  const pages = paginateCalendarForPrint(model);
  const dateFormat = new Intl.DateTimeFormat(fr ? "fr-FR" : "en-GB", {
    timeZone: "UTC", day: "numeric", month: "short", weekday: "short",
  });
  const season = fr ? `Calendrier de la saison ${gameYear}` : `Season ${gameYear} calendar`;
  const dayLabel = (day: number) => `${fr ? "J" : "D"}${day}`;

  return (
    <main className={styles.document}>
      <div className={styles.toolbar}>
        <Link href="/jeu/calendrier">{fr ? "Retour au calendrier" : "Back to calendar"}</Link>
        <CalendarPrintButton className={styles.printButton} label={fr ? "Imprimer / Enregistrer en PDF" : "Print / Save as PDF"} />
      </div>

      {pages.length === 0 && <p>{fr ? "Aucun jour au calendrier." : "No dates in the calendar."}</p>}
      {pages.map(({ days, slots }, index) => {
        const range = days.length === 1 ? dayLabel(days[0].dayNumber)
          : `${dayLabel(days[0].dayNumber)}–${dayLabel(days[days.length - 1].dayNumber)}`;

        return (
          <section className={styles.page} key={index} aria-label={`${season} · ${range}`}>
            <header className={styles.heading}>
              <h1>{season} · {range}</h1>
              <span>{fr ? "Heure de Paris" : "Paris time"} · {index + 1} / {pages.length}</span>
            </header>
            <div className={styles.tableViewport}>
            <table className={styles.grid}>
              <caption className={styles.visuallyHidden}>{season} · {range}</caption>
              <colgroup><col className={styles.timeColumn} />{days.map((day) => <col key={day.dayNumber} />)}</colgroup>
              <thead>
                <tr>
                  <th scope="col">{fr ? "Départ" : "Start"}</th>
                  {days.map((day) => (
                    <th scope="col" key={day.dayNumber}>
                      <strong>{dayLabel(day.dayNumber)}</strong>
                      {" "}<time dateTime={day.calendarDate}>{dateFormat.format(new Date(`${day.calendarDate}T00:00:00Z`))}</time>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slots.map(({ departure, columns }, slotIndex) => (
                  <tr key={slotIndex}>
                    <th scope="row">{departure ?? (fr ? "Jalons" : "Key dates")}</th>
                    {columns.map((entries, columnIndex) => (
                      <td key={days[columnIndex].dayNumber}>
                        {entries.map((entry) => {
                          const objective = calendarObjectiveLabel(entry, locale);
                          const badge = entry.category ? RACE_CATEGORY_STYLE[entry.category] : null;
                          const code = entry.countryCode && /^[A-Z]{2}$/.test(entry.countryCode) ? entry.countryCode : null;
                          const categoryShort = entry.category === "world" && !fr ? "WLD" : badge?.shortLabel;
                          return (
                            <div key={entry.id} className={objective ? `${styles.card} ${styles.objective}` : entry.category ? styles.card : `${styles.card} ${styles.event}`}>
                              <div className={styles.name}>
                                {badge && <span className={styles.category} style={{ backgroundColor: badge.background, color: badge.foreground }}>{categoryShort}</span>}
                                {code && <span className={styles.country}><span aria-hidden="true" className={`fi fi-${code.toLowerCase()}`} /> {code}</span>}
                                {entry.title}
                              </div>
                              {entry.category && <p className={styles.details}>
                                {entry.stageNumber !== null ? `${fr ? "É" : "S"}${entry.stageNumber}/${entry.stageCount}` : ""}
                                {entry.stageNumber !== null && entry.profile ? " · " : ""}{entry.profile}
                                {entry.importance === "monument" ? " · Monument" : ""}
                              </p>}
                              {objective && <p className={styles.objectiveLabel}>★ {objective}</p>}
                            </div>
                          );
                        })}
                      </td>
                    ))}
                  </tr>
                ))}
                {slots.length === 0 && <tr><td className={styles.empty} colSpan={days.length + 1}>{fr ? "Aucune course sur cette période." : "No races during this period."}</td></tr>}
              </tbody>
            </table>
            </div>

            <footer className={styles.legend}>
              {RACE_CATEGORY_CODES.map((category) => {
                const badge = RACE_CATEGORY_STYLE[category];
                return (
                  <span key={category}>
                    <span className={styles.category} style={{ backgroundColor: badge.background, color: badge.foreground }}>
                      {category === "world" && !fr ? "WLD" : badge.shortLabel}
                    </span>{calendarCategoryLabel(category, locale)}
                  </span>
                );
              })}
              <span>★ {fr ? "Objectif sponsor" : "Sponsor objective"}</span>
            </footer>
          </section>
        );
      })}
    </main>
  );
}
