import assert from "node:assert/strict";
import { test } from "node:test";

import {
  analyzeAvailability,
  pullRequestWillCloseIssue,
  type AvailabilityInput,
} from "./availability";

const baseInput: AvailabilityInput = {
  assignees: [],
  linkedPullRequests: [],
  linkedPullRequestsChecked: true,
};

test("unassigned issue with no PR is available", () => {
  const result = analyzeAvailability(baseInput);

  assert.equal(result.status, "available");
  assert.deepEqual(result.reasons, ["No assignee or active closing PR detected."]);
});

test("assigned issue is taken", () => {
  const result = analyzeAvailability({
    ...baseInput,
    assignees: ["octocat"],
  });

  assert.equal(result.status, "taken");
  assert.equal(result.reasons[0], "Assigned to @octocat.");
});

test("unassigned issue with an active closing PR is taken", () => {
  const result = analyzeAvailability({
    ...baseInput,
    linkedPullRequests: [
      {
        number: 20903,
        url: "https://github.com/jupyterlab/jupyterlab/pull/20903",
        state: "open",
        isClosing: true,
      },
    ],
  });

  assert.equal(result.status, "taken");
  assert.equal(
    result.reasons[0],
    "PR #20903 is linked and will close this issue.",
  );
});

test("closed PR references do not automatically make an issue taken", () => {
  const result = analyzeAvailability({
    ...baseInput,
    linkedPullRequests: [
      {
        number: 10,
        url: "https://github.com/example/project/pull/10",
        state: "closed",
        isClosing: true,
      },
    ],
  });

  assert.equal(result.status, "available");
});

test("unchecked linked activity is ambiguous", () => {
  const result = analyzeAvailability({
    ...baseInput,
    linkedPullRequestsChecked: false,
  });

  assert.equal(result.status, "check");
});

test("GitHub closing keywords are matched for the current issue", () => {
  assert.equal(pullRequestWillCloseIssue("Closes #20900", 20900), true);
  assert.equal(pullRequestWillCloseIssue("Fixes #20901", 20900), false);
  assert.equal(pullRequestWillCloseIssue("Resolves this issue", 20900), true);
});
