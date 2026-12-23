export type GitHubRepository = {
  owner: string;
  repo: string;
};

const ownerPattern = "[A-Za-z0-9-]+";
const repositoryPattern = "[A-Za-z0-9._-]+";

const githubUrlPattern = new RegExp(
  `^(?:https?:\\/\\/)?github\\.com\\/(${ownerPattern})\\/(${repositoryPattern})\\/?$`,
);
const shorthandPattern = new RegExp(
  `^(${ownerPattern})\\/(${repositoryPattern})\\/?$`,
);

export function parseGitHubRepository(input: string): GitHubRepository | null {
  const value = input.trim();
  const match = value.match(githubUrlPattern) ?? value.match(shorthandPattern);

  if (!match) {
    return null;
  }

  return {
    owner: match[1],
    repo: match[2],
  };
}
