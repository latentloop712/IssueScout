import type { AvailabilityResult } from "./availability";

export const STALE_ISSUE_DAYS = 60;

export type StaleIssueInput = {
  assignees: readonly string[];
  assignedAt: string | null;
  lastAssigneeActivityAt: string | null;
  lastMeaningfulActivityAt: string | null;
  hasActivePullRequest: boolean;
  now?: Date;
};

export type StaleIssueResult = {
  possiblyAbandoned: boolean;
  reasons: string[];
};

function formatAge(date: Date, now: Date): string {
  const days = Math.max(
    1,
    Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24)),
  );

  if (days >= 60 && days < 90) {
    return "about 2 months ago";
  }

  return `${days} days ago`;
}

function isRecent(date: string | null, cutoff: number): boolean {
  return date !== null && Date.parse(date) >= cutoff;
}

export function analyzeStaleness(input: StaleIssueInput): StaleIssueResult {
  const now = input.now ?? new Date();
  const cutoff = now.getTime() - STALE_ISSUE_DAYS * 24 * 60 * 60 * 1000;

  if (input.assignees.length === 0 || !input.assignedAt) {
    return { possiblyAbandoned: false, reasons: [] };
  }

  const assignedAt = Date.parse(input.assignedAt);

  if (Number.isNaN(assignedAt) || assignedAt > cutoff) {
    return { possiblyAbandoned: false, reasons: [] };
  }

  if (input.hasActivePullRequest) {
    return { possiblyAbandoned: false, reasons: [] };
  }

  if (
    isRecent(input.lastAssigneeActivityAt, cutoff) ||
    isRecent(input.lastMeaningfulActivityAt, cutoff)
  ) {
    return { possiblyAbandoned: false, reasons: [] };
  }

  const assignees = input.assignees.map((assignee) => `@${assignee}`).join(", ");

  return {
    possiblyAbandoned: true,
    reasons: [
      `Assigned to ${assignees} ${formatAge(new Date(assignedAt), now)} with no recent progress.`,
      `No recent assignee response, pull request, commit, or meaningful conversation activity was detected in the last ${STALE_ISSUE_DAYS} days.`,
      "Ask the maintainer whether this issue is available to take over.",
    ],
  };
}

export function combineAvailabilityWithStaleness(
  availability: AvailabilityResult,
  staleness: StaleIssueResult,
): AvailabilityResult {
  const activeClosingPullRequest = availability.linkedPullRequests.some(
    (pullRequest) => pullRequest.state === "open" && pullRequest.isClosing,
  );

  if (activeClosingPullRequest || !staleness.possiblyAbandoned) {
    return availability;
  }

  return {
    status: "possibly_abandoned",
    reasons: staleness.reasons,
    linkedPullRequests: availability.linkedPullRequests,
  };
}
