import assert from "node:assert/strict";
import { test } from "node:test";

import {
  combineAvailabilityWithConversation,
  type AvailabilityResult,
} from "./availability";
import {
  HeuristicConversationAnalyzer,
  preprocessConversation,
  type ConversationComment,
} from "./conversation";

const analyzer = new HeuristicConversationAnalyzer();
const availableEvidence: AvailabilityResult = {
  status: "available",
  reasons: ["No assignee or active closing PR detected."],
  linkedPullRequests: [],
};

async function analyzeConversation(comments: ConversationComment[]) {
  return analyzer.analyze({
    issueAuthor: "maintainer",
    comments: preprocessConversation(comments),
  });
}

test("volunteer followed by maintainer approval is taken", async () => {
  const conversation = await analyzeConversation([
    {
      id: 1,
      author: "alice",
      body: "I can take this issue and will submit a PR.",
      createdAt: "2026-01-01T10:00:00Z",
      authorAssociation: "CONTRIBUTOR",
    },
    {
      id: 2,
      author: "maintainer",
      body: "Go ahead, please submit a PR.",
      createdAt: "2026-01-02T10:00:00Z",
      authorAssociation: "MEMBER",
    },
  ]);
  const result = combineAvailabilityWithConversation(
    availableEvidence,
    conversation,
  );

  assert.equal(result.status, "taken");
  assert.equal(result.reasons[0], "@alice volunteered to work on the issue or submit a pull request.");
});

test("local implementation and tests are taken evidence", async () => {
  const conversation = await analyzeConversation([
    {
      id: 3,
      author: "bob",
      body: "I have a local prototype working and I am adding tests now.",
      createdAt: "2026-01-03T10:00:00Z",
      authorAssociation: "CONTRIBUTOR",
    },
    {
      id: 4,
      author: "carol",
      body: "That sounds useful; the existing behavior is documented above.",
      createdAt: "2026-01-04T10:00:00Z",
      authorAssociation: "NONE",
    },
  ]);
  const result = combineAvailabilityWithConversation(
    availableEvidence,
    conversation,
  );

  assert.equal(result.status, "taken");
  assert.match(result.reasons[0], /@bob/);
});

test("a technical question is not automatically an ownership claim", async () => {
  const conversation = await analyzeConversation([
    {
      id: 5,
      author: "dana",
      body: "Can someone explain why this happens only after restarting the server?",
      createdAt: "2026-01-05T10:00:00Z",
      authorAssociation: "CONTRIBUTOR",
    },
    {
      id: 6,
      author: "maintainer",
      body: "It looks related to the cache lifecycle described above.",
      createdAt: "2026-01-06T10:00:00Z",
      authorAssociation: "OWNER",
    },
  ]);
  const result = combineAvailabilityWithConversation(
    availableEvidence,
    conversation,
  );

  assert.equal(conversation.ownership, "not_claimed");
  assert.equal(result.status, "available");
});

test("vague interest is classified as check", async () => {
  const conversation = await analyzeConversation([
    {
      id: 7,
      author: "erin",
      body: "I would be interested in helping with this sometime.",
      createdAt: "2026-01-07T10:00:00Z",
      authorAssociation: "CONTRIBUTOR",
    },
  ]);
  const result = combineAvailabilityWithConversation(
    availableEvidence,
    conversation,
  );

  assert.equal(conversation.ownership, "likely_claimed");
  assert.equal(result.status, "check");
});

test("an unrelated long discussion does not create ownership", async () => {
  const conversation = await analyzeConversation(
    Array.from({ length: 40 }, (_, index) => ({
      id: index + 10,
      author: index % 2 === 0 ? "frank" : "grace",
      body: "The example output differs from the documentation on this platform.",
      createdAt: `2026-02-${String((index % 9) + 1).padStart(2, "0")}T10:00:00Z`,
      authorAssociation: "NONE" as const,
    })),
  );
  const result = combineAvailabilityWithConversation(
    availableEvidence,
    conversation,
  );

  assert.equal(result.status, "available");
});

test("deterministic taken evidence cannot be overridden by conversation", async () => {
  const deterministic: AvailabilityResult = {
    status: "taken",
    reasons: ["PR #42 is linked and will close this issue."],
    linkedPullRequests: [
      {
        number: 42,
        url: "https://github.com/example/project/pull/42",
        state: "open",
        isClosing: true,
      },
    ],
  };
  const conversation = await analyzeConversation([
    {
      id: 50,
      author: "henry",
      body: "I can take this and will submit a PR.",
      createdAt: "2026-02-01T10:00:00Z",
      authorAssociation: "CONTRIBUTOR",
    },
  ]);

  const result = combineAvailabilityWithConversation(deterministic, conversation);

  assert.equal(result.status, "taken");
  assert.deepEqual(result.reasons, deterministic.reasons);
});

test("no ownership evidence leaves an issue available", async () => {
  const conversation = await analyzeConversation([]);
  const result = combineAvailabilityWithConversation(
    availableEvidence,
    conversation,
  );

  assert.equal(result.status, "available");
  assert.match(result.reasons.at(-1) ?? "", /No conversation ownership evidence/);
});
