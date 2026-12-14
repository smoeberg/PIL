import type { FastifyInstance, FastifyRequest } from "fastify";

export type ProgressionActor = {
  userId: string;
  role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN" | "AI" | "OTHER";
};

export type TeacherDecisionInput = {
  goalId?: string;
  targetLevelId?: string;
  assessmentId?: string;
  decision: "APPROVE_GOAL" | "REJECT_AI_SUGGESTION" | "REQUEST_MORE_EVIDENCE" | "SET_GOAL_STATUS" | "ADVANCE_LEVEL";
  approvedStatus?: "NOT_STARTED" | "IN_PROGRESS" | "ACHIEVED";
  reason?: string;
  evidenceIds?: string[];
};

export type ProgressionRepository = {
  getStudentView(studentId: string): Promise<unknown | null>;
  getTeacherView(studentId: string, teacherId: string): Promise<unknown | null>;
  createTeacherDecision(input: {
    studentId: string;
    teacherId: string;
    decision: TeacherDecisionInput;
  }): Promise<unknown>;
};

export type ProgressionRouteDependencies = {
  authenticate: (request: FastifyRequest, studentId: string) => Promise<ProgressionActor | null>;
  repository: ProgressionRepository;
};

const studentIdParams = {
  type: "object",
  required: ["studentId"],
  additionalProperties: false,
  properties: { studentId: { type: "string", format: "uuid" } },
} as const;

const decisionBodySchema = {
  type: "object",
  required: ["decision"],
  additionalProperties: false,
  properties: {
    decision: {
      type: "string",
      enum: [
        "APPROVE_GOAL",
        "REJECT_AI_SUGGESTION",
        "REQUEST_MORE_EVIDENCE",
        "SET_GOAL_STATUS",
        "ADVANCE_LEVEL",
      ],
    },
    goalId: { type: "string", format: "uuid" },
    targetLevelId: { type: "string", format: "uuid" },
    assessmentId: { type: "string", format: "uuid" },
    approvedStatus: { type: "string", enum: ["NOT_STARTED", "IN_PROGRESS", "ACHIEVED"] },
    reason: { type: "string", maxLength: 2000 },
    evidenceIds: { type: "array", maxItems: 100, items: { type: "string", format: "uuid" } },
  },
} as const;

const decisionTypes = new Set([
  "APPROVE_GOAL",
  "REJECT_AI_SUGGESTION",
  "REQUEST_MORE_EVIDENCE",
  "SET_GOAL_STATUS",
  "ADVANCE_LEVEL",
]);

const domainErrors = new Set([
  "INVALID_LEVEL_ADVANCE",
  "EVIDENCE_NOT_FOUND_FOR_STUDENT",
  "GOAL_ID_REQUIRED",
  "GOAL_NOT_IN_STUDENT_PROGRESS",
  "ASSESSMENT_NOT_FOUND_FOR_GOAL",
  "APPROVED_STATUS_REQUIRED",
]);

export function registerProgressionRoutes(
  app: FastifyInstance,
  dependencies: ProgressionRouteDependencies,
) {
  app.get<{ Params: { studentId: string } }>(
    "/students/:studentId/progression",
    { schema: { params: studentIdParams } },
    async (request, reply) => {
      const actor = await dependencies.authenticate(request, request.params.studentId);
      if (!actor) return reply.code(401).send({ error: "Authentication required." });
      if (actor.role !== "STUDENT" || actor.userId !== request.params.studentId) {
        return reply.code(403).send({ error: "Student progression is only available to that student." });
      }

      const progression = await dependencies.repository.getStudentView(request.params.studentId);
      if (!progression) return reply.code(404).send({ error: "Progression not found." });
      return { progression };
    },
  );

  app.get<{ Params: { studentId: string } }>(
    "/teacher/students/:studentId/progression",
    { schema: { params: studentIdParams } },
    async (request, reply) => {
      const actor = await dependencies.authenticate(request, request.params.studentId);
      if (!actor) return reply.code(401).send({ error: "Authentication required." });
      if (actor.role !== "TEACHER") return reply.code(403).send({ error: "Teacher role required." });

      const progression = await dependencies.repository.getTeacherView(
        request.params.studentId,
        actor.userId,
      );
      if (!progression) return reply.code(404).send({ error: "Active teaching relationship not found." });
      return { progression };
    },
  );

  app.post<{ Params: { studentId: string }; Body: TeacherDecisionInput }>(
    "/teacher/students/:studentId/progression-decisions",
    { schema: { params: studentIdParams, body: decisionBodySchema } },
    async (request, reply) => {
      const actor = await dependencies.authenticate(request, request.params.studentId);
      if (!actor) return reply.code(401).send({ error: "Authentication required." });
      if (actor.role !== "TEACHER") return reply.code(403).send({ error: "Only a teacher can decide progression." });

      const body = request.body;
      if (!body || !decisionTypes.has(body.decision)) {
        return reply.code(400).send({ error: "A valid teacher decision is required." });
      }
      if (body.decision === "ADVANCE_LEVEL" ? !body.targetLevelId : !body.goalId) {
        return reply.code(400).send({ error: body.decision === "ADVANCE_LEVEL" ? "targetLevelId is required for a level advance." : "goalId is required for a goal decision." });
      }
      if ((body.decision === "APPROVE_GOAL" || body.decision === "SET_GOAL_STATUS") && !body.approvedStatus) {
        return reply.code(400).send({ error: "approvedStatus is required when approving or updating a goal." });
      }
      if (body.decision !== "APPROVE_GOAL" && body.decision !== "SET_GOAL_STATUS" && body.approvedStatus) {
        return reply.code(400).send({ error: "This decision type cannot set an approved status." });
      }

      const teacherView = await dependencies.repository.getTeacherView(
        request.params.studentId,
        actor.userId,
      );
      if (!teacherView) return reply.code(404).send({ error: "Active teaching relationship not found." });

      try {
        const decision = await dependencies.repository.createTeacherDecision({
          studentId: request.params.studentId,
          teacherId: actor.userId,
          decision: body,
        });
        return reply.code(201).send({ decision });
      } catch (error) {
        const code = error instanceof Error ? error.message : undefined;
        if (code === "ACTIVE_TEACHING_RELATIONSHIP_REQUIRED") {
          return reply.code(404).send({ error: "Active teaching relationship not found." });
        }
        if (code && domainErrors.has(code)) {
          return reply.code(409).send({ error: code });
        }
        throw error;
      }
    },
  );
}
