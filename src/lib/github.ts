import type { GitHubRepository } from "@/lib/repository";

const GITHUB_API_URL = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";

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

export async function fetchOpenIssues(
  repository: GitHubRepository,
): Promise<GitHubIssue[]> {
  const owner = encodeURIComponent(repository.owner);
  const repo = encodeURIComponent(repository.repo);
  const response = await fetch(
    `${GITHUB_API_URL}/repos/${owner}/${repo}/issues?state=open&per_page=30`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
        ...(process.env.GITHUB_TOKEN
          ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
          : {}),
      },
    },
  );

  if (!response.ok) {
    if (response.status === 404) {
      throw new GitHubApiError("not_found", response.status);
    }

    if (response.status === 403 || response.status === 429) {
      throw new GitHubApiError("rate_limit", response.status);
    }

    throw new GitHubApiError("github_error", response.status);
  }

  const issues = (await response.json()) as GitHubIssueApiResponse[];

  return issues
    .filter((issue) => !issue.pull_request)
    .map((issue) => ({
      number: issue.number,
      title: issue.title,
      url: issue.html_url,
      labels: issue.labels.map((label) => label.name),
      author: issue.user?.login ?? null,
      assignees: issue.assignees.map((assignee) => assignee.login),
      comments: issue.comments,
      createdAt: issue.created_at,
      updatedAt: issue.updated_at,
    }));
}
