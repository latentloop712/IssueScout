import assert from "node:assert/strict";
import { test } from "node:test";

import { analyzeStaleness } from "./stale";

const now = new Date("2026-12-24T00:00:00Z");

test("an assigned issue with no recent progress is possibly abandoned", () => {
  const result = analyzeStaleness({
    assignees: ["alice"],
    assignedAt: "2026-06-01T00:00:00Z",
    lastAssigneeActivityAt: "2026-06-02T00:00:00Z",
    lastMeaningfulActivityAt: "2026-06-02T00:00:00Z",
    hasActivePullRequest: false,
    now,
  });

  assert.equal(result.possiblyAbandoned, true);
  assert.match(result.reasons[0], /@alice/);
  assert.match(result.reasons[2], /Ask the maintainer/);
});

test("recent assignee activity prevents stale classification", () => {
  const result = analyzeStaleness({
    assignees: ["alice"],
    assignedAt: "2026-06-01T00:00:00Z",
    lastAssigneeActivityAt: "2026-12-01T00:00:00Z",
    lastMeaningfulActivityAt: "2026-12-01T00:00:00Z",
    hasActivePullRequest: false,
    now,
  });

  assert.equal(result.possiblyAbandoned, false);
});

test("an active pull request prevents stale classification", () => {
  const result = analyzeStaleness({
    assignees: ["alice"],
    assignedAt: "2026-06-01T00:00:00Z",
    lastAssigneeActivityAt: null,
    lastMeaningfulActivityAt: null,
    hasActivePullRequest: true,
    now,
  });

  assert.equal(result.possiblyAbandoned, false);
});

test("unassigned issues are not possibly abandoned", () => {
  const result = analyzeStaleness({
    assignees: [],
    assignedAt: null,
    lastAssigneeActivityAt: null,
    lastMeaningfulActivityAt: null,
    hasActivePullRequest: false,
    now,
  });

  assert.equal(result.possiblyAbandoned, false);
});

test("assignment younger than 60 days is not stale", () => {
  const result = analyzeStaleness({
    assignees: ["alice"],
    assignedAt: "2026-11-01T00:00:00Z",
    lastAssigneeActivityAt: null,
    lastMeaningfulActivityAt: null,
    hasActivePullRequest: false,
    now,
  });

  assert.equal(result.possiblyAbandoned, false);
});
