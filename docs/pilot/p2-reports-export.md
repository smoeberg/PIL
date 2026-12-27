# P2 reports and export

Teacher reports provide a read-only operational summary of active students.

Included metrics:
- current and target piano level
- active assignment count
- practice session count
- completed practice session count
- shared feedback count
- latest practice timestamp

The report never exports feedback text, private notes, audio, analysis observations, AI prompts, or raw analysis payloads.

Routes:
- GET /teacher/reports/progress
- GET /teacher/reports/progress.csv

CSV export is intended for teacher-owned operational reporting. It is not a GDPR data-export endpoint for all personal data; formal subject-access/export workflows remain a separate governance requirement.