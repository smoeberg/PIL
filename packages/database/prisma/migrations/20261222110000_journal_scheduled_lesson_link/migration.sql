ALTER TABLE "TeacherLessonRecord"
    ADD COLUMN "scheduledLessonId" UUID;

CREATE UNIQUE INDEX "TeacherLessonRecord_scheduledLessonId_key"
    ON "TeacherLessonRecord"("scheduledLessonId");

ALTER TABLE "TeacherLessonRecord"
    ADD CONSTRAINT "TeacherLessonRecord_scheduledLessonId_fkey"
    FOREIGN KEY ("scheduledLessonId") REFERENCES "ScheduledLesson"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
