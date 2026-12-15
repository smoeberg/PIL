import { levelGoalsCatalog, PrismaClient, pianoLevelCatalog } from "../src/index.js";

const prisma = new PrismaClient();

const demoIds = {
  teacher: "11111111-1111-4111-8111-111111111111",
  student: "22222222-2222-4222-8222-222222222222",
  relationship: "33333333-3333-4333-8333-333333333333",
  piece: "44444444-4444-4444-8444-444444444444",
  pieceVersion: "45454545-4545-4545-8545-454545454545",
  assignment: "55555555-5555-4555-8555-555555555555",
  teacher2: "66666666-6666-4666-8666-666666666666",
};

const areaCodeByName: Record<string, string> = {
  "Skalaer & teknik": "SCALES_TECHNIQUE",
  Etuder: "ETUDES",
  Repertoire: "REPERTOIRE",
  Bladspil: "SIGHT_READING",
  Sammenspil: "ENSEMBLE",
  "Hørelære & teori": "AURAL_THEORY",
};

function levelIdForNumber(number: number): string {
  return `00000000-0000-4000-8000-00000000000${number}`;
}

async function seedLevels() {
  for (const level of pianoLevelCatalog) {
    const id = levelIdForNumber(level.number);
    await prisma.pianoLevel.upsert({
      where: { number: level.number },
      update: { id, title: level.title, description: level.summary },
      create: {
        id,
        number: level.number,
        title: level.title,
        description: level.summary,
      },
    });

    for (const [index, name] of level.focusAreas.entries()) {
      const code = areaCodeByName[name];
      if (!code) {
        throw new Error(`Ukendt fokusemraade i kataloget: ${name}`);
      }
      await prisma.levelArea.upsert({
        where: { levelId_code: { levelId: id, code } },
        update: { title: name, position: index + 1 },
        create: {
          levelId: id,
          code,
          title: name,
          position: index + 1,
        },
      });
    }
  }
}

async function seedLevelGoals() {
  let goalCount = 0;
  for (const [levelNumber, goals] of Object.entries(levelGoalsCatalog)) {
    const levelId = levelIdForNumber(Number(levelNumber));
    const codes = goals.map((goal) => goal.code);
    const areas = await prisma.levelArea.findMany({ where: { levelId } });
    for (const area of areas) {
      await prisma.studentAreaProgress.deleteMany({
        where: { areaId: area.id, goal: { code: { notIn: codes } } },
      });
      await prisma.levelGoal.deleteMany({
        where: { areaId: area.id, code: { notIn: codes } },
      });
    }
    for (const [index, goal] of goals.entries()) {
      const area = await prisma.levelArea.findUnique({
        where: { levelId_code: { levelId, code: goal.area } },
      });
      if (!area) {
        throw new Error(`Ukendt fagomraade i maalkataloget: niveau ${levelNumber}, ${goal.area}`);
      }
      await prisma.levelGoal.upsert({
        where: { areaId_code: { areaId: area.id, code: goal.code } },
        update: { title: goal.title, description: goal.description, position: index + 1 },
        create: {
          areaId: area.id,
          code: goal.code,
          title: goal.title,
          description: goal.description,
          position: index + 1,
        },
      });
      goalCount += 1;
    }
  }
  return goalCount;
}

async function seedDemoData() {
  await prisma.user.upsert({
    where: { id: demoIds.teacher },
    update: { displayName: "Maria Lorenzen", email: "maria@example.test", role: "TEACHER" },
    create: { id: demoIds.teacher, displayName: "Maria Lorenzen", email: "maria@example.test", role: "TEACHER" },
  });

  await prisma.user.upsert({
    where: { id: demoIds.teacher2 },
    update: { displayName: "Kaj Møller", email: "kaj@example.test", role: "TEACHER" },
    create: { id: demoIds.teacher2, displayName: "Kaj Møller", email: "kaj@example.test", role: "TEACHER" },
  });

  await prisma.user.upsert({
    where: { id: demoIds.student },
    update: { displayName: "Alma Jensen", email: "alma@example.test", role: "STUDENT" },
    create: { id: demoIds.student, displayName: "Alma Jensen", email: "alma@example.test", role: "STUDENT" },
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
    const goalCount = await seedLevelGoals();
    await seedDemoData();
    console.log(`Seed gennemført: niveaukatalog, ${goalCount} læringsmål (selvformulerede) og demo-data.`);
  } catch (error) {
    console.error("Seed fejlede:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
