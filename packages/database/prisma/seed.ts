import { PrismaClient, pianoLevelCatalog } from "../src/index.js";

const prisma = new PrismaClient();

const demoIds = {
  teacher: "11111111-1111-4111-8111-111111111111",
  student: "22222222-2222-4222-8222-222222222222",
  relationship: "33333333-3333-4333-8333-333333333333",
  piece: "44444444-4444-4444-8444-444444444444",
  pieceVersion: "45454545-4545-4545-8545-454545454545",
  assignment: "55555555-5555-4555-8555-555555555555",
};

async function seedLevels() {
  for (const level of pianoLevelCatalog) {
    await prisma.pianoLevel.upsert({
      where: { id: level.number },
      update: { title: level.title, summary: level.summary },
      create: {
        id: level.number,
        title: level.title,
        summary: level.summary,
        areas: {
          create: level.focusAreas.map((name, index) => ({
            position: index + 1,
            name,
          })),
        },
      },
    });

    const existing = await prisma.levelArea.findMany({
      where: { levelId: level.number },
    });
    for (const [index, name] of level.focusAreas.entries()) {
      const position = index + 1;
      const area = existing.find((item) => item.name === name);
      if (area) {
        await prisma.levelArea.update({
          where: { id: area.id },
          data: { position },
        });
      } else {
        await prisma.levelArea.create({
          data: { levelId: level.number, position, name },
        });
      }
    }
  }
}

async function seedDemoData() {
  await prisma.user.upsert({
    where: { id: demoIds.teacher },
    update: { displayName: "Maria Lorenzen", email: "maria@example.test" },
    create: { id: demoIds.teacher, displayName: "Maria Lorenzen", email: "maria@example.test" },
  });

  await prisma.user.upsert({
    where: { id: demoIds.student },
    update: { displayName: "Alma Jensen", email: "alma@example.test" },
    create: { id: demoIds.student, displayName: "Alma Jensen", email: "alma@example.test" },
  });

  await prisma.teachingRelationship.upsert({
    where: { id: demoIds.relationship },
    update: { status: "ACTIVE" },
    create: {
      id: demoIds.relationship,
      teacherId: demoIds.teacher,
      studentId: demoIds.student,
      status: "ACTIVE",
    },
  });

  await prisma.piece.upsert({
    where: { id: demoIds.piece },
    update: { title: "Menuet i G" },
    create: { id: demoIds.piece, title: "Menuet i G", composer: "Christian Petzold" },
  });

  await prisma.pieceVersion.upsert({
    where: { pieceId_version: { pieceId: demoIds.piece, version: 1 } },
    update: { sourceKind: "MUSICXML" },
    create: {
      id: demoIds.pieceVersion,
      pieceId: demoIds.piece,
      version: 1,
      sourceKind: "MUSICXML",
    },
  });

  await prisma.assignment.upsert({
    where: { id: demoIds.assignment },
    update: { title: "G-dur skala og Menuet i G" },
    create: {
      id: demoIds.assignment,
      relationshipId: demoIds.relationship,
      pieceVersionId: demoIds.pieceVersion,
      createdById: demoIds.teacher,
      title: "G-dur skala og Menuet i G",
      instructions: "Øv langsomt og lyt til referenceoptagelsen, før du spiller.",
      steps: {
        create: [
          { position: 1, title: "G-dur skala", instruction: "Spil to oktaver, begge hænder, jævn puls." },
          { position: 2, title: "Menuet i G, takt 1-8", instruction: "Højre hånd langsomt, mærk fraseringen." },
          { position: 3, title: "Menuet i G, begge hænder", instruction: "Sæt hænderne sammen i langsomt tempo." },
        ],
      },
    },
  });
}

async function main() {
  try {
    await seedLevels();
    await seedDemoData();
    console.log("Seed gennemført: niveaukatalog og demo-data.");
  } catch (error) {
    console.error("Seed fejlede:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
