/* global __ENV, __VU */
import http from "k6/http";
import { check, group, sleep } from "k6";

const baseUrl = (__ENV.PIL_BASE_URL || "").replace(/\/$/, "");
const tokens = (__ENV.PIL_LOAD_TOKENS || "").split(",").map((value) => value.trim()).filter(Boolean);

export const options = {
  scenarios: {
    teacher_read_path: {
      executor: "ramping-vus",
      startVUs: 5,
      stages: [
        { duration: "2m", target: 10 },
        { duration: "3m", target: 25 },
        { duration: "3m", target: 50 },
        { duration: "5m", target: 100 },
        { duration: "2m", target: 0 },
      ],
      gracefulRampDown: "30s",
    },
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

export function setup() {
  if (!baseUrl) throw new Error("PIL_BASE_URL is required.");
  if (tokens.length < 100) {
    throw new Error("Provide at least 100 distinct test-user JWTs in PIL_LOAD_TOKENS (comma-separated).");
  }
  return { baseUrl };
}

export default function (data) {
  const token = tokens[(__VU - 1) % tokens.length];
  const params = {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    tags: { workload: "teacher-read-path" },
  };

  group("teacher authenticated read path", () => {
    const profile = http.get(`${data.baseUrl}/me`, params);
    check(profile, { "GET /me returns 200": (response) => response.status === 200 });

    const notifications = http.get(`${data.baseUrl}/notifications`, params);
    check(notifications, { "GET /notifications returns 200": (response) => response.status === 200 });
  });

  sleep(1);
}
