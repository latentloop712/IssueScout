import { NextResponse } from "next/server";

import { fetchOpenIssues, GitHubApiError } from "@/lib/github";
import { parseGitHubRepository } from "@/lib/repository";

type AnalyzeRepositoryRequest = {
  owner?: unknown;
  repo?: unknown;
};

function isAnalyzeRepositoryRequest(
  value: unknown,
): value is AnalyzeRepositoryRequest {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_request" },
      { status: 400 },
    );
  }

  if (!isAnalyzeRepositoryRequest(body)) {
    return NextResponse.json(
      { error: "invalid_repository" },
      { status: 400 },
    );
  }

  const owner = typeof body.owner === "string" ? body.owner : "";
  const repo = typeof body.repo === "string" ? body.repo : "";
  const repository = parseGitHubRepository(`${owner}/${repo}`);

  if (!repository) {
    return NextResponse.json(
      { error: "invalid_repository" },
      { status: 400 },
    );
  }

  try {
    const issues = await fetchOpenIssues(repository);
    return NextResponse.json({ issues });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return NextResponse.json(
        { error: error.kind },
        { status: error.status >= 400 ? error.status : 500 },
      );
    }

    return NextResponse.json(
      { error: "github_error" },
      { status: 502 },
    );
  }
}
