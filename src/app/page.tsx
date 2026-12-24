"use client";

import { FormEvent, useState } from "react";

import type { AvailabilityStatus } from "@/lib/availability";
import type { GitHubIssue, GitHubIssuesResponse } from "@/lib/github";
import { parseGitHubRepository } from "@/lib/repository";

const statusLabels = [
  { label: "Available", color: "bg-emerald-500" },
  { label: "Taken", color: "bg-red-500" },
  { label: "Check", color: "bg-amber-400" },
  { label: "Possibly Abandoned", color: "bg-orange-400" },
];
const ISSUES_PER_PAGE = 10;

const availabilityPresentation: Record<
  AvailabilityStatus,
  { emoji: string; label: string; textColor: string; background: string }
> = {
  available: {
    emoji: "🟢",
    label: "Available",
    textColor: "text-emerald-800",
    background: "bg-emerald-50",
  },
  taken: {
    emoji: "🔴",
    label: "Taken",
    textColor: "text-red-800",
    background: "bg-red-50",
  },
  check: {
    emoji: "🟡",
    label: "Check",
    textColor: "text-amber-800",
    background: "bg-amber-50",
  },
  possibly_abandoned: {
    emoji: "🟠",
    label: "Possibly Abandoned",
    textColor: "text-orange-800",
    background: "bg-orange-50",
  },
};

type ViewState =
  | "idle"
  | "loading"
  | "not_found"
  | "rate_limit"
  | "github_error"
  | "empty"
  | "success";

type GitHubErrorResponse = {
  error?: string;
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
  }).format(new Date(date));
}

function getErrorMessage(viewState: ViewState) {
  switch (viewState) {
    case "not_found":
      return "Repository not found. Check the owner and repository name, and make sure it is public.";
    case "rate_limit":
      return "GitHub's API rate limit was reached. Please try again later.";
    case "github_error":
      return "GitHub could not return issues right now. Please try again later.";
    default:
      return "";
  }
}

function IssueAvailability({ issue }: { issue: GitHubIssue }) {
  const presentation = availabilityPresentation[issue.availability.status];

  return (
    <div
      className={`mt-4 rounded-lg px-4 py-3 ${presentation.background} ${presentation.textColor}`}
    >
      <p className="font-semibold">
        {presentation.emoji} {presentation.label}
      </p>
      <ul className="mt-1 space-y-1 text-sm">
        {issue.availability.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      {issue.availability.linkedPullRequests.length > 0 && (
        <div className="mt-2 text-sm">
          <span className="font-medium">Linked pull requests: </span>
          {issue.availability.linkedPullRequests.map((pullRequest, index) => (
            <span key={pullRequest.url}>
              {index > 0 && ", "}
              <a
                href={pullRequest.url}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline hover:no-underline focus:outline-none focus:ring-2 focus:ring-current"
              >
                PR #{pullRequest.number}
              </a>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function IssueCard({ issue }: { issue: GitHubIssue }) {
  return (
    <article className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-zinc-500">#{issue.number}</p>
          <h3 className="mt-1 text-lg font-semibold text-zinc-900">
            <a
              href={issue.url}
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-600 hover:underline focus:outline-none focus:ring-2 focus:ring-zinc-400"
            >
              {issue.title}
            </a>
          </h3>
        </div>
        <a
          href={issue.url}
          target="_blank"
          rel="noreferrer"
          className="text-sm font-medium text-zinc-600 hover:text-zinc-900 hover:underline focus:outline-none focus:ring-2 focus:ring-zinc-400"
        >
          View on GitHub
        </a>
      </div>

      <IssueAvailability issue={issue} />

      <div className="mt-4 flex flex-wrap gap-2">
        {issue.labels.length > 0 ? (
          issue.labels.map((label) => (
            <span
              key={label}
              className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700"
            >
              {label}
            </span>
          ))
        ) : (
          <span className="text-sm text-zinc-500">No labels</span>
        )}
      </div>

      <dl className="mt-5 grid gap-3 text-sm text-zinc-600 sm:grid-cols-2">
        <div>
          <dt className="font-medium text-zinc-800">Author</dt>
          <dd>{issue.author ?? "Unknown"}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-800">Assignees</dt>
          <dd>{issue.assignees.length > 0 ? issue.assignees.join(", ") : "Unassigned"}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-800">Comments</dt>
          <dd>{issue.comments}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-800">Created</dt>
          <dd>{formatDate(issue.createdAt)}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-800">Updated</dt>
          <dd>{formatDate(issue.updatedAt)}</dd>
        </div>
      </dl>
    </article>
  );
}

export default function Home() {
  const [repositoryInput, setRepositoryInput] = useState("");
  const [validationError, setValidationError] = useState("");
  const [viewState, setViewState] = useState<ViewState>("idle");
  const [issues, setIssues] = useState<GitHubIssue[]>([]);
  const [issuePage, setIssuePage] = useState(1);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const repository = parseGitHubRepository(repositoryInput);

    if (!repository) {
      setValidationError("Enter a valid GitHub repository, such as owner/repository.");
      setViewState("idle");
      setIssues([]);
      setIssuePage(1);
      return;
    }

    setValidationError("");
    setViewState("loading");
    setIssues([]);
    setIssuePage(1);

    try {
      const response = await fetch("/api/github/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(repository),
      });
      const data = (await response.json()) as
        | GitHubIssuesResponse
        | GitHubErrorResponse;

      if (!response.ok) {
        const error = "error" in data ? data.error : undefined;
        setViewState(
          error === "not_found" || error === "rate_limit"
            ? error
            : "github_error",
        );
        return;
      }

      const fetchedIssues = "issues" in data ? data.issues : [];
      setIssues(fetchedIssues);
      setIssuePage(1);
      setViewState(fetchedIssues.length === 0 ? "empty" : "success");
    } catch {
      setViewState("github_error");
    }
  }

  function handleInputChange(value: string) {
    setRepositoryInput(value);
    setValidationError("");
    setViewState("idle");
    setIssues([]);
    setIssuePage(1);
  }

  const apiErrorMessage = getErrorMessage(viewState);
  const issuePageCount = Math.ceil(issues.length / ISSUES_PER_PAGE);
  const visibleIssues = issues.slice(
    (issuePage - 1) * ISSUES_PER_PAGE,
    issuePage * ISSUES_PER_PAGE,
  );
  const firstVisibleIssue = (issuePage - 1) * ISSUES_PER_PAGE + 1;
  const lastVisibleIssue = Math.min(issuePage * ISSUES_PER_PAGE, issues.length);

  return (
    <main className="flex min-h-screen items-start justify-center bg-zinc-50 px-4 py-12 text-zinc-900 sm:px-6">
      <div className="w-full max-w-3xl">
        <div className="mb-8 text-center sm:mb-10">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            IssueScout
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-zinc-600 sm:text-lg">
            Find open-source issues that are actually available to work on.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6"
          noValidate
        >
          <label
            htmlFor="repository"
            className="mb-2 block text-sm font-medium text-zinc-800"
          >
            GitHub repository
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="repository"
              type="text"
              value={repositoryInput}
              onChange={(event) => handleInputChange(event.target.value)}
              placeholder="owner/repository"
              autoComplete="off"
              disabled={viewState === "loading"}
              aria-invalid={Boolean(validationError)}
              aria-describedby={validationError ? "repository-error" : undefined}
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-4 py-3 text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200"
            />
            <button
              type="submit"
              disabled={viewState === "loading"}
              className="whitespace-nowrap rounded-lg bg-zinc-900 px-4 py-3 font-medium text-white transition hover:bg-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-400 focus:ring-offset-2 disabled:cursor-wait disabled:opacity-60"
            >
              {viewState === "loading" ? "Loading…" : "Analyze Repository"}
            </button>
          </div>

          {validationError && (
            <p id="repository-error" role="alert" className="mt-3 text-sm text-red-600">
              {validationError}
            </p>
          )}
        </form>

        {apiErrorMessage && (
          <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {apiErrorMessage}
          </p>
        )}

        {viewState === "empty" && (
          <p role="status" className="mt-5 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-600">
            This repository has no open issues.
          </p>
        )}

        {viewState === "success" && (
          <section aria-labelledby="issues-heading" className="mt-8">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 id="issues-heading" className="text-xl font-semibold">
                Open issues
              </h2>
              <p className="text-sm text-zinc-500">
                Showing {firstVisibleIssue}–{lastVisibleIssue} of {issues.length}
              </p>
            </div>
            <div className="space-y-4">
              {visibleIssues.map((issue) => (
                <IssueCard key={issue.number} issue={issue} />
              ))}
            </div>
            {issuePageCount > 1 && (
              <nav
                aria-label="Issue pages"
                className="mt-6 flex flex-wrap items-center justify-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setIssuePage((page) => Math.max(page - 1, 1))}
                  disabled={issuePage === 1}
                  className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>
                {Array.from({ length: issuePageCount }, (_, index) => index + 1).map(
                  (page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setIssuePage(page)}
                      aria-current={issuePage === page ? "page" : undefined}
                      className={`h-9 min-w-9 rounded-lg px-3 text-sm font-medium transition ${
                        issuePage === page
                          ? "bg-zinc-900 text-white"
                          : "border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                      }`}
                    >
                      {page}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  onClick={() =>
                    setIssuePage((page) => Math.min(page + 1, issuePageCount))
                  }
                  disabled={issuePage === issuePageCount}
                  className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </nav>
            )}
          </section>
        )}

        <div className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-zinc-500">
          {statusLabels.map((status) => (
            <span key={status.label} className="inline-flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${status.color}`} aria-hidden="true" />
              {status.label}
            </span>
          ))}
        </div>
      </div>
    </main>
  );
}
