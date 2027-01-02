import { PrismaClient } from "@prisma/client";
import { assertDemoSeedAllowed } from "../src/demo-seed-safety.js";

assertDemoSeedAllowed(process.env);

const prisma = new PrismaClient();

const ids = {
  organization: "a1000000-0000-4000-8000-000000000001",
  teacher: "a1000000-0000-4000-8000-000000000002",
  student: "a1000000-0000-4000-8000-000000000003",
  teacherMembership: "a1000000-0000-4000-8000-000000000004",
  studentMembership: "a1000000-0000-4000-8000-000000000005",
  relationship: "a1000000-0000-4000-8000-000000000006",
  piece: "a1000000-0000-4000-8000-000000000007",
  pieceVersion: "a1000000-0000-4000-8000-000000000008",
  lesson: "a1000000-0000-4000-8000-000000000009",
  assignment: "a1000000-0000-4000-8000-000000000010",
  steps: [
    "a1000000-0000-4000-8000-000000000011",
    "a1000000-0000-4000-8000-000000000012",
    "a1000000-0000-4000-8000-000000000013",
  ],
} as const;

async function assertDemoUserIdentity(
  id: string,
  email: string,
  displayName: string,
  role: "TEACHER" | "STUDENT",
): Promise<void> {
  const [byId, byEmail] = await Promise.all([
    prisma.user.findUnique({ where: { id } }),
    prisma.user.findUnique({ where: { email } }),
  ]);

  if (byId && (byId.email !== email || byId.role !== role || byId.displayName !== displayName)) {
    throw new Error(`Demo-ID ${id} tilhører allerede en anden brugerkonto; ingen data er ændret.`);
  }
  if (byEmail && byEmail.id !== id) {
    throw new Error(`Demo-e-mailen ${email} tilhører allerede en anden konto; ingen data er ændret.`);
  }
}

async function seedDemo(): Promise<void> {
  // Preflight alle identiteter før første skrivning. Upserts nedenfor bruger
  // tom update, så en gentagen kørsel aldrig overskriver eksisterende felter.
  await assertDemoUserIdentity(ids.teacher, "demo.laerer@example.test", "Demo Lærer", "TEACHER");
  await assertDemoUserIdentity(ids.student, "demo.elev@example.test", "Demo Elev", "STUDENT");

  await prisma.user.upsert({
    where: { id: ids.teacher },
    update: {},
    create: {
      id: ids.teacher,
      email: "demo.laerer@example.test",
      displayName: "Demo Lærer",
      role: "TEACHER",
    },
  });
  await prisma.user.upsert({
    where: { id: ids.student },
    update: {},
    create: {
      id: ids.student,
      email: "demo.elev@example.test",
      displayName: "Demo Elev",
      role: "STUDENT",
    },
  });

  await prisma.organization.upsert({
    where: { id: ids.organization },
    update: {},
    create: {
      id: ids.organization,
      name: "PIL – Demo Musikskole",
      kind: "MUSIC_SCHOOL",
      contactPerson: "Demo Lærer",
      contactEmail: "demo.laerer@example.test",
    },
  });

  await prisma.membership.upsert({
    where: { id: ids.teacherMembership },
    update: {},
    create: {
      id: ids.teacherMembership,
      userId: ids.teacher,
      organizationId: ids.organization,
      role: "TEACHER",
      active: true,
    },
  });
  await prisma.membership.upsert({
    where: { id: ids.studentMembership },
    update: {},
    create: {
      id: ids.studentMembership,
      userId: ids.student,
      organizationId: ids.organization,
      role: "STUDENT",
      active: true,
    },
  });

  await prisma.teachingRelationship.upsert({
    where: { id: ids.relationship },
    update: {},
    create: {
      id: ids.relationship,
      teacherId: ids.teacher,
      studentId: ids.student,
      organizationId: ids.organization,
      status: "ACTIVE",
      startsAt: new Date("2027-01-02T00:00:00.000Z"),
    },
  });

  await prisma.piece.upsert({
    where: { id: ids.piece },
    update: {},
    create: {
      id: ids.piece,
      title: "Menuet i G",
      composer: "Christian Petzold",
      createdById: ids.teacher,
    },
  });
  await prisma.pieceVersion.upsert({
    where: { id: ids.pieceVersion },
    update: {},
    create: {
      id: ids.pieceVersion,
      pieceId: ids.piece,
      version: 1,
      sourceKind: "MUSICXML",
    },
  });

  await prisma.scheduledLesson.upsert({
    where: { id: ids.lesson },
    update: {},
    create: {
      id: ids.lesson,
      relationshipId: ids.relationship,
      startsAt: new Date("2027-02-01T15:00:00.000Z"),
      endsAt: new Date("2027-02-01T15:45:00.000Z"),
      timeZone: "Europe/Copenhagen",
      title: "Klaverlektion – Menuet i G",
    },
  });

  await prisma.assignment.upsert({
    where: { id: ids.assignment },
    update: {},
    create: {
      id: ids.assignment,
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      lessonId: ids.lesson,
      title: "G-dur skala og Menuet i G",
      instructions: "Øv langsomt og arbejd med en jævn puls. Optag selv, når du er klar.",
    },
  });

  const steps = [
    { position: 1, title: "G-dur skala", instruction: "Spil to oktaver med begge hænder og jævn puls." },
    { position: 2, title: "Menuet i G – højre hånd", instruction: "Spil takt 1–8 langsomt, og lyt efter fraseringen." },
    { position: 3, title: "Menuet i G – begge hænder", instruction: "Sæt hænderne sammen i et roligt tempo." },
  ] as const;

  for (const [index, step] of steps.entries()) {
    await prisma.practiceStep.upsert({
      where: { id: ids.steps[index] },
      update: {},
      create: {
        id: ids.steps[index],
        assignmentId: ids.assignment,
        ...step,
      },
    });
  }

  console.log("Demo-data er klar:");
  console.log("  Lærer: demo.laerer@example.test");
  console.log("  Elev:  demo.elev@example.test");
  console.log("  Organisation: PIL – Demo Musikskole");
  console.log("Ingen almindelige brugere eller eksisterende data er blevet ændret.");
}

seedDemo()
  .catch((error: unknown) => {
    console.error("Demo-seed fejlede:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
