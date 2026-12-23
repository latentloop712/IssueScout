"use client";

import { FormEvent, useState } from "react";

import { parseGitHubRepository } from "@/lib/repository";

const statusLabels = [
  { label: "Available", color: "bg-emerald-500" },
  { label: "Taken", color: "bg-red-500" },
  { label: "Check", color: "bg-amber-400" },
  { label: "Possibly Abandoned", color: "bg-orange-400" },
];

export default function Home() {
  const [repositoryInput, setRepositoryInput] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!parseGitHubRepository(repositoryInput)) {
      setError("Enter a valid GitHub repository, such as owner/repository.");
      return;
    }

    setError("");
  }

  function handleInputChange(value: string) {
    setRepositoryInput(value);
    setError("");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-12 text-zinc-900 sm:px-6">
      <div className="w-full max-w-2xl">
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
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "repository-error" : undefined}
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-4 py-3 text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200"
            />
            <button
              type="submit"
              className="whitespace-nowrap rounded-lg bg-zinc-900 px-4 py-3 font-medium text-white transition hover:bg-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-400 focus:ring-offset-2"
            >
              Analyze Repository
            </button>
          </div>

          {error && (
            <p id="repository-error" role="alert" className="mt-3 text-sm text-red-600">
              {error}
            </p>
          )}

        </form>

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
