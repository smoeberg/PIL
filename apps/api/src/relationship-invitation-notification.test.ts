process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const teacherId = "11111111-1111-4111-8111-111111111111";
const teacherEmail = "inviting-teacher@example.test";
const studentEmail = "invited-student@example.test";

test("lærer-elev-invitation opretter én notifikation kun til den inviterede elev", async () => {
  const { prisma, state } = createFakePrisma();
  state.users[teacherId] = {
    id: teacherId,
    displayName: "Lærer",
    email: teacherEmail,
    role: "TEACHER",
    status: "ACTIVE",
  };

  const notifications: Array<{
    userId: string;
    type: string;
    title: string;
    body: string | null;
    href: string | null;
  }> = [];
  Object.assign(prisma, {
    notification: {
      create: async ({ data }: { data: (typeof notifications)[number] }) => {
        notifications.push(data);
        return { id: crypto.randomUUID(), ...data, createdAt: new Date(), readAt: null };
      },
    },
  });

  const app = await buildServer({ prisma });
  const login = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email: teacherEmail },
  });
  assert.equal(login.statusCode, 200);
  const token = login.json().token as string;

  const invitation = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${token}` },
    payload: { studentEmail, studentName: "Elev" },
  });
  assert.equal(invitation.statusCode, 201);
  const studentId = invitation.json().student.id as string;

  assert.equal(notifications.length, 1);
  assert.deepEqual(notifications[0], {
    userId: studentId,
    type: "RELATIONSHIP_INVITATION",
    title: "Ny undervisningsinvitation",
    body: "Lærer har inviteret dig til et undervisningsforløb.",
    href: "/student",
  });
  assert.notEqual(notifications[0].userId, teacherId);
  assert.equal(notifications[0].body?.includes(studentEmail), false);

  const repeated = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${token}` },
    payload: { studentEmail, studentName: "Elev" },
  });
  assert.equal(repeated.statusCode, 409);
  assert.equal(notifications.length, 1);

  await app.close();
});
