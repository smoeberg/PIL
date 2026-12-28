export type ScheduleGroupLesson = {
  id: string;
  startsAt: string;
  timeZone: string;
};

export type LessonPeriodGroup<T extends ScheduleGroupLesson> = {
  key: "today" | "week" | "later";
  label: string;
  lessons: T[];
};

function dayKey(value: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone,
  }).format(value);
}

function utcDay(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/**
 * Grupperer kommende undervisningstider i "I dag", "Denne uge" (næste 7 dage)
 * og "Senere" efter kalenderdagen i hver lektions egen tidszone. Tomme grupper
 * udelades, og rækkefølgen inden for hver gruppe bevares.
 */
export function groupLessonsByPeriod<T extends ScheduleGroupLesson>(lessons: T[], now: Date): LessonPeriodGroup<T>[] {
  const groups: LessonPeriodGroup<T>[] = [
    { key: "today", label: "I dag", lessons: [] },
    { key: "week", label: "Denne uge", lessons: [] },
    { key: "later", label: "Senere", lessons: [] },
  ];
  for (const lesson of lessons) {
    const startsAt = new Date(lesson.startsAt);
    const dayDiff = utcDay(dayKey(startsAt, lesson.timeZone)) - utcDay(dayKey(now, lesson.timeZone));
    const group = dayDiff <= 0 ? groups[0] : dayDiff <= 7 ? groups[1] : groups[2];
    group.lessons.push(lesson);
  }
  return groups.filter((group) => group.lessons.length > 0);
}
