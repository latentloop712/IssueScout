import {
  analyzeAvailability,
  pullRequestWillCloseIssue,
  type AvailabilityResult,
  type LinkedPullRequest,
} from "@/lib/availability";
import type { GitHubRepository } from "@/lib/repository";

const GITHUB_API_URL = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const OPEN_ISSUE_TARGET = 30;
const OPEN_ISSUE_PAGE_SIZE = 100;
const MAX_OPEN_ISSUE_PAGES = 5;

type GitHubUser = {
  login: string;
};

type GitHubLabel = {
  name: string;
};

type GitHubIssueApiResponse = {
  number: number;
  title: string;
  html_url: string;
  user: GitHubUser | null;
  labels: GitHubLabel[];
  assignees: GitHubUser[];
  comments: number;
  created_at: string;
  updated_at: string;
  pull_request?: {
    html_url: string;
  };
};

type GitHubTimelineEvent = {
  event?: string;
  source?: {
    issue?: {
      number: number;
      title: string;
      html_url: string;
      state: "open" | "closed";
      pull_request?: {
        url: string;
      };
    };
  };
};

type GitHubPullRequestApiResponse = {
  number: number;
  title: string;
  html_url: string;
  state: "open" | "closed";
  body: string | null;
};

export type GitHubIssue = {
  number: number;
  title: string;
  url: string;
  labels: string[];
  author: string | null;
  assignees: string[];
  comments: number;
  createdAt: string;
  updatedAt: string;
  availability: AvailabilityResult;
};

export type GitHubIssuesResponse = {
  issues: GitHubIssue[];
};

export type GitHubApiErrorKind = "not_found" | "rate_limit" | "github_error";

export class GitHubApiError extends Error {
  readonly kind: GitHubApiErrorKind;
  readonly status: number;

  constructor(kind: GitHubApiErrorKind, status: number) {
    super(kind);
    this.name = "GitHubApiError";
    this.kind = kind;
    this.status = status;
  }
}

function getGitHubHeaders(): HeadersInit {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
    ...(process.env.GITHUB_TOKEN
      ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
      : {}),
  };
}

async function githubRequest<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: getGitHubHeaders() });

  if (!response.ok) {
    if (response.status === 404) {
      throw new GitHubApiError("not_found", response.status);
    }

    if (response.status === 403 || response.status === 429) {
      throw new GitHubApiError("rate_limit", response.status);
    }

    throw new GitHubApiError("github_error", response.status);
  }

  return (await response.json()) as T;
}

async function fetchLinkedPullRequests(
  repository: GitHubRepository,
  issueNumber: number,
): Promise<LinkedPullRequest[]> {
  const owner = encodeURIComponent(repository.owner);
  const repo = encodeURIComponent(repository.repo);
  const timeline = await githubRequest<GitHubTimelineEvent[]>(
    `${GITHUB_API_URL}/repos/${owner}/${repo}/issues/${issueNumber}/timeline?per_page=100`,
  );
  const linkedPullRequestUrls = new Set<string>();
  const linkedPullRequests: LinkedPullRequest[] = [];

  for (const event of timeline) {
    const sourceIssue = event.source?.issue;
    const pullRequestUrl = sourceIssue?.pull_request?.url;

    if (event.event !== "cross-referenced" || !sourceIssue || !pullRequestUrl) {
      continue;
    }

    if (linkedPullRequestUrls.has(pullRequestUrl)) {
      continue;
    }

    linkedPullRequestUrls.add(pullRequestUrl);
    const pullRequest = await githubRequest<GitHubPullRequestApiResponse>(
      pullRequestUrl,
    );

    linkedPullRequests.push({
      number: pullRequest.number,
      title: pullRequest.title,
      url: pullRequest.html_url,
      state: pullRequest.state,
      isClosing: pullRequestWillCloseIssue(pullRequest.body, issueNumber),
    });
  }

  return linkedPullRequests;
}

export async function fetchOpenIssues(
  repository: GitHubRepository,
): Promise<GitHubIssue[]> {
  const owner = encodeURIComponent(repository.owner);
  const repo = encodeURIComponent(repository.repo);
  const openIssues: GitHubIssueApiResponse[] = [];

  for (
    let page = 1;
    page <= MAX_OPEN_ISSUE_PAGES && openIssues.length < OPEN_ISSUE_TARGET;
    page += 1
  ) {
    const pageIssues = await githubRequest<GitHubIssueApiResponse[]>(
      `${GITHUB_API_URL}/repos/${owner}/${repo}/issues?state=open&per_page=${OPEN_ISSUE_PAGE_SIZE}&page=${page}`,
    );

    openIssues.push(
      ...pageIssues
        .filter((issue) => !issue.pull_request)
        .slice(0, OPEN_ISSUE_TARGET - openIssues.length),
    );

    if (pageIssues.length < OPEN_ISSUE_PAGE_SIZE) {
      break;
    }
  }

  const analyzedIssues: GitHubIssue[] = [];

  for (const issue of openIssues) {
    const baseIssue = {
      number: issue.number,
      title: issue.title,
      url: issue.html_url,
      labels: issue.labels.map((label) => label.name),
      author: issue.user?.login ?? null,
      assignees: issue.assignees.map((assignee) => assignee.login),
      comments: issue.comments,
      createdAt: issue.created_at,
      updatedAt: issue.updated_at,
    };
    const linkedPullRequests =
      baseIssue.assignees.length > 0
        ? []
        : await fetchLinkedPullRequests(repository, issue.number);
    const availability = analyzeAvailability({
      assignees: baseIssue.assignees,
      linkedPullRequests,
      linkedPullRequestsChecked: true,
    });

    analyzedIssues.push({ ...baseIssue, availability });
  }

  return analyzedIssues;
}
