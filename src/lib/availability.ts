import type { ConversationAnalysis } from "./conversation";

export type AvailabilityStatus =
  | "available"
  | "taken"
  | "check"
  | "possibly_abandoned";

export type LinkedPullRequest = {
  number: number;
  title?: string;
  url: string;
  state?: "open" | "closed";
  isClosing?: boolean;
};

export type AvailabilityResult = {
  status: AvailabilityStatus;
  reasons: string[];
  linkedPullRequests: LinkedPullRequest[];
};

export type AvailabilityInput = {
  assignees: readonly string[];
  linkedPullRequests: readonly LinkedPullRequest[];
  linkedPullRequestsChecked: boolean;
};

const closingKeywordPattern = (issueNumber: number) =>
  new RegExp(
    `\\b(?:close|closes|closed|fix|fixes|fixed|resolve|resolves|resolved)\\s*:?\\s+(?:(?:[A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+))?#${issueNumber}\\b`,
    "i",
  );

const closesThisIssuePattern =
  /\b(?:close|closes|closed|fix|fixes|fixed|resolve|resolves|resolved)\s*:?\s+this issue\b/i;

export function pullRequestWillCloseIssue(
  body: string | null,
  issueNumber: number,
): boolean {
  if (!body) {
    return false;
  }

  return (
    closingKeywordPattern(issueNumber).test(body) ||
    closesThisIssuePattern.test(body)
  );
}

export function analyzeAvailability(
  input: AvailabilityInput,
): AvailabilityResult {
  const linkedPullRequests = [...input.linkedPullRequests];
  const activePullRequests = linkedPullRequests.filter(
    (pullRequest) => pullRequest.state === "open",
  );
  const closingPullRequests = activePullRequests.filter(
    (pullRequest) => pullRequest.isClosing,
  );

  if (input.assignees.length > 0) {
    return {
      status: "taken",
      reasons: [`Assigned to @${input.assignees.join(", @")}.`],
      linkedPullRequests,
    };
  }

  if (!input.linkedPullRequestsChecked) {
    return {
      status: "check",
      reasons: [
        "Linked pull-request activity could not be checked confidently.",
      ],
      linkedPullRequests,
    };
  }

  if (closingPullRequests.length > 0) {
    const [pullRequest] = closingPullRequests;

    return {
      status: "taken",
      reasons: [
        `PR #${pullRequest.number} is linked and will close this issue.`,
      ],
      linkedPullRequests,
    };
  }

  if (activePullRequests.length > 0) {
    return {
      status: "check",
      reasons: [
        "An open linked pull request exists, but its closing relationship is not confirmed.",
      ],
      linkedPullRequests,
    };
  }

  return {
    status: "available",
    reasons: ["No assignee or active closing PR detected."],
    linkedPullRequests,
  };
}

export function combineAvailabilityWithConversation(
  deterministic: AvailabilityResult,
  conversation: ConversationAnalysis,
): AvailabilityResult {
  if (deterministic.status === "taken") {
    return deterministic;
  }

  if (
    conversation.ownership === "claimed" &&
    conversation.confidence >= 0.8
  ) {
    return {
      status: "taken",
      reasons: conversation.reasons,
      linkedPullRequests: deterministic.linkedPullRequests,
    };
  }

  if (
    conversation.ownership === "likely_claimed" ||
    conversation.ownership === "uncertain" ||
    (conversation.ownership === "claimed" && conversation.confidence < 0.8)
  ) {
    return {
      status: "check",
      reasons: conversation.reasons,
      linkedPullRequests: deterministic.linkedPullRequests,
    };
  }

  return {
    ...deterministic,
    reasons: [...deterministic.reasons, ...conversation.reasons],
  };
}
