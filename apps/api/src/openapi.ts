import { failure, live, ready, schema } from "@jobpilot/contracts";
const response = (description: string, body: object) => ({
  description,
  headers: { "X-Request-ID": { schema: { type: "string", format: "uuid" } } },
  content: { "application/json": { schema: body } },
});
const errors = { default: response("Request error", schema(failure)) };
export const document = {
  openapi: "3.1.0",
  info: { title: "JobPilot AI", version: "1.0.0" },
  servers: [{ url: "/api/v1" }],
  paths: {
    "/health/live": {
      get: {
        summary: "Process liveness",
        responses: { 200: response("Alive", schema(live)), ...errors },
      },
    },
    "/health/ready": {
      get: {
        summary: "Service readiness",
        responses: {
          200: response("Ready", schema(ready)),
          503: response("Unavailable", schema(failure)),
          ...errors,
        },
      },
    },
    "/openapi.json": {
      get: {
        summary: "OpenAPI document",
        responses: {
          200: response("Specification", { type: "object" }),
          ...errors,
        },
      },
    },
  },
};
