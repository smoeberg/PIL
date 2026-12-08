const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const levels = [
  ["Grundlaget", "Etabler grundlæggende spillevaner, enkel teknik og musikalsk orientering."],
  ["Sikkerhed", "Udbyg grundlæggende teknik, koordination og sikkerhed i enkle stykker."],
  ["Kontrol", "Udvikl større kontrol, musikalsk formning og en selvstændig øverutine."],
  ["Udvidelse", "Konsolidér teknik og udvid repertoire, læsning og musikalsk udtryk."],
  ["Selvstændighed", "Arbejd med større kompleksitet, stilforståelse og selvstændig fortolkning."],
  ["Fordybelse", "Udvikl avanceret teknisk kontrol, overblik og nuanceret fortolkning."],
  ["Mestring", "Arbejd med krævende repertoire, sikkerhed og selvstændige musikalske valg."],
  ["Modenhed", "Konsolidér et højt niveau af teknisk, musikalsk og selvstændig kunnen."],
];

const areas = [
  ["SCALES_TECHNIQUE", "Skalaer og teknik"],
  ["ETUDES", "Etuder"],
  ["REPERTOIRE", "Repertoire"],
  ["SIGHT_READING", "Bladspil"],
  ["ENSEMBLE", "Sammenspil"],
  ["AURAL_THEORY", "Hørelære og teori"],
];

async function main() {
  for (let index = 0; index < levels.length; index += 1) {
    const number = index + 1;
    const [title, description] = levels[index];
    const level = await prisma.pianoLevel.upsert({
      where: { number },
      update: { title, description },
      create: { number, title, description },
    });

    const activeAreas = number <= 2 ? areas.filter(([code]) => code !== "ENSEMBLE") : areas;
    for (let position = 0; position < activeAreas.length; position += 1) {
      const [code, areaTitle] = activeAreas[position];
      await prisma.levelArea.upsert({
        where: { levelId_code: { levelId: level.id, code } },
        update: { title: areaTitle, position },
        create: { levelId: level.id, code, title: areaTitle, position },
      });
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
