export type AuthorAssociation =
  | "COLLABORATOR"
  | "CONTRIBUTOR"
  | "FIRST_TIMER"
  | "FIRST_TIME_CONTRIBUTOR"
  | "MANNEQUIN"
  | "MEMBER"
  | "NONE"
  | "OWNER"
  | "";

export type ConversationComment = {
  id: number;
  author: string;
  body: string;
  createdAt: string;
  authorAssociation: AuthorAssociation;
};

export type PreparedConversationComment = ConversationComment & {
  isMaintainer: boolean;
  relevanceScore: number;
};

export type ConversationAnalysis = {
  ownership:
    | "claimed"
    | "likely_claimed"
    | "not_claimed"
    | "uncertain";
  confidence: number;
  claimedBy?: string;
  reasons: string[];
  source: "huggingface" | "heuristic" | "heuristic_fallback";
};

export type ConversationAnalysisInput = {
  issueAuthor: string | null;
  comments: readonly PreparedConversationComment[];
};

export interface ConversationAnalyzer {
  analyze(input: ConversationAnalysisInput): Promise<ConversationAnalysis>;
}

const MAX_PREPARED_COMMENTS = 30;
const MAX_COMMENT_BODY_LENGTH = 2_000;
const MAINTAINER_ASSOCIATIONS = new Set<AuthorAssociation>([
  "COLLABORATOR",
  "MEMBER",
  "OWNER",
]);

const volunteerPatterns = [
  /\b(?:i|we)\s+(?:will|'ll|am going to|'m going to)\s+(?:work on|take|handle|fix|implement|submit|send|open|prepare)\b/i,
  /\b(?:i|we)\s+(?:can|would like to|want to)\s+(?:work on|take|handle|fix|implement)\b/i,
  /\bcan i\s+(?:take|work on|handle|fix|implement)\s+(?:this|it|the issue)?\b/i,
  /\b(?:i'm|i am)\s+(?:working on|implementing|fixing|preparing)\b/i,
  /\b(?:i'll|i will)\s+(?:submit|send|open)\s+(?:a )?(?:pr|pull request|patch)\b/i,
];

const implementationPatterns = [
  /\b(?:i have|i've|i already have)\s+(?:a )?(?:local )?(?:prototype|implementation|fix|patch)\b/i,
  /\b(?:local )?(?:prototype|implementation|fix|patch)\b.*\b(?:ready|working|running|implemented)\b/i,
  /\b(?:i've|i have)\s+(?:implemented|started|prepared|written)\b.*\b(?:test|fix|prototype|patch)\b/i,
  /\b(?:adding|writing|working on)\s+(?:tests|a test|the fix|a patch)\b/i,
];

const vagueInterestPatterns = [
  /\b(?:i'm|i am|we're|we are)\s+interested\b/i,
  /\bwould be interested\b/i,
  /\b(?:i could|we could)\s+(?:look into|take a look at)\b/i,
];

const maintainerApprovalPatterns = [
  /\bgo ahead\b/i,
  /\bgive it a try\b/i,
  /\bplease submit (?:a )?(?:pr|pull request|patch)\b/i,
  /\bfeel free to\b/i,
  /\b(?:sure|sounds good|that would be great)\b/i,
];

const technicalQuestionPatterns = [
  /\bhow does\b/i,
  /\bwhat causes\b/i,
  /\bwhy does\b/i,
  /\bwhat is the best way\b/i,
  /\bcan someone explain\b/i,
  /\bany idea why\b/i,
];

function isMaintainer(comment: ConversationComment): boolean {
  return MAINTAINER_ASSOCIATIONS.has(comment.authorAssociation);
}

function prepareComment(
  comment: ConversationComment,
): PreparedConversationComment {
  const body =
    comment.body.length <= MAX_COMMENT_BODY_LENGTH
      ? comment.body
      : `${comment.body.slice(0, 1_600)}\n[…comment truncated…]\n${comment.body.slice(-400)}`;

  return {
    ...comment,
    body,
    isMaintainer: isMaintainer(comment),
    relevanceScore: ownershipSignalScore(comment),
  };
}

function ownershipSignalScore(comment: ConversationComment): number {
  const { body } = comment;
  let score = 0;

  if (volunteerPatterns.some((pattern) => pattern.test(body))) {
    score += 10;
  }
  if (implementationPatterns.some((pattern) => pattern.test(body))) {
    score += 12;
  }
  if (vagueInterestPatterns.some((pattern) => pattern.test(body))) {
    score += 5;
  }
  if (maintainerApprovalPatterns.some((pattern) => pattern.test(body))) {
    score += 6;
  }

  return score;
}

function isOwnershipRelated(comment: ConversationComment): boolean {
  return ownershipSignalScore(comment) > 0;
}

function recentnessScore(createdAt: string, newestTimestamp: number): number {
  const timestamp = Date.parse(createdAt);

  if (Number.isNaN(timestamp) || newestTimestamp <= timestamp) {
    return 0;
  }

  const ageInDays = (newestTimestamp - timestamp) / (1000 * 60 * 60 * 24);
  return Math.max(0, 5 - Math.min(ageInDays / 30, 5));
}

export function preprocessConversation(
  comments: readonly ConversationComment[],
): PreparedConversationComment[] {
  if (comments.length <= MAX_PREPARED_COMMENTS) {
    return comments.map(prepareComment);
  }

  const newestTimestamp = Math.max(
    ...comments.map((comment) => Date.parse(comment.createdAt)).filter(Number.isFinite),
  );
  const scoredComments = comments.map((comment, index) => ({
    comment,
    index,
    score:
      ownershipSignalScore(comment) +
      recentnessScore(comment.createdAt, newestTimestamp),
  }));
  const scoreByIndex = new Map(
    scoredComments.map((item) => [item.index, item.score]),
  );
  const relevantIndexes = new Set<number>();

  for (const item of scoredComments
    .filter(({ comment }) => isOwnershipRelated(comment))
    .sort((left, right) => right.score - left.score)) {
    relevantIndexes.add(item.index);
    if (item.index > 0) {
      relevantIndexes.add(item.index - 1);
    }
    if (item.index < comments.length - 1) {
      relevantIndexes.add(item.index + 1);
    }
  }

  const selectedIndexes = new Set(
    [...relevantIndexes]
      .sort(
        (left, right) =>
          (scoreByIndex.get(right) ?? 0) - (scoreByIndex.get(left) ?? 0),
      )
      .slice(0, MAX_PREPARED_COMMENTS),
  );

  for (const item of scoredComments.sort((left, right) => right.score - left.score)) {
    if (selectedIndexes.size >= MAX_PREPARED_COMMENTS) {
      break;
    }
    selectedIndexes.add(item.index);
  }

  return [...selectedIndexes]
    .sort((left, right) => left - right)
    .slice(0, MAX_PREPARED_COMMENTS)
    .map((index) => {
      return prepareComment(comments[index]);
    });
}

function firstAuthor(
  comments: readonly PreparedConversationComment[],
  predicate: (comment: PreparedConversationComment) => boolean,
): string | undefined {
  return comments.find(predicate)?.author;
}

export class HeuristicConversationAnalyzer implements ConversationAnalyzer {
  async analyze(
    input: ConversationAnalysisInput,
  ): Promise<ConversationAnalysis> {
    const comments = input.comments;
    const volunteerComments = comments.filter((comment) =>
      volunteerPatterns.some((pattern) => pattern.test(comment.body)),
    );
    const implementationComments = comments.filter((comment) =>
      implementationPatterns.some((pattern) => pattern.test(comment.body)),
    );
    const vagueComments = comments.filter((comment) =>
      vagueInterestPatterns.some((pattern) => pattern.test(comment.body)),
    );
    const approvalComments = comments.filter(
      (comment) =>
        comment.isMaintainer &&
        maintainerApprovalPatterns.some((pattern) => pattern.test(comment.body)),
    );
    const technicalOnlyComments = comments.filter(
      (comment) =>
        technicalQuestionPatterns.some((pattern) => pattern.test(comment.body)) &&
        !volunteerComments.includes(comment) &&
        !implementationComments.includes(comment),
    );
    const claimedBy = firstAuthor(
      [...implementationComments, ...volunteerComments],
      () => true,
    );

    if (implementationComments.length > 0) {
      const reasons = [
        `@${claimedBy} described an active implementation, prototype, fix, or test effort.`,
      ];

      if (approvalComments.length > 0) {
        reasons.push(
          `@${approvalComments[0].author} encouraged the contributor to proceed.`,
        );
      }

      return {
        ownership: "claimed",
        confidence: approvalComments.length > 0 ? 0.98 : 0.9,
        claimedBy,
        reasons,
        source: "heuristic",
      };
    }

    if (volunteerComments.length > 0) {
      const reasons = [
        `@${claimedBy} volunteered to work on the issue or submit a pull request.`,
      ];

      if (approvalComments.length > 0) {
        reasons.push(
          `@${approvalComments[0].author} encouraged the contributor to proceed.`,
        );
      }

      return {
        ownership: "claimed",
        confidence: approvalComments.length > 0 ? 0.95 : 0.85,
        claimedBy,
        reasons,
        source: "heuristic",
      };
    }

    if (vagueComments.length > 0) {
      return {
        ownership: "likely_claimed",
        confidence: 0.6,
        claimedBy: vagueComments[0].author,
        reasons: [
          `@${vagueComments[0].author} expressed interest, but did not clearly claim the work.`,
        ],
        source: "heuristic",
      };
    }

    if (approvalComments.length > 0) {
      return {
        ownership: "uncertain",
        confidence: 0.5,
        reasons: [
          `@${approvalComments[0].author} encouraged work, but no contributor ownership claim was found.`,
        ],
        source: "heuristic",
      };
    }

    if (technicalOnlyComments.length > 0 || comments.length > 0) {
      return {
        ownership: "not_claimed",
        confidence: 0.9,
        reasons: ["No contributor ownership claim was detected in the conversation."],
        source: "heuristic",
      };
    }

    return {
      ownership: "not_claimed",
      confidence: 1,
      reasons: ["No conversation ownership evidence was found."],
      source: "heuristic",
    };
  }
}
