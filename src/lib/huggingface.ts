import {
  HeuristicConversationAnalyzer,
  type ConversationAnalysis,
  type ConversationAnalysisInput,
  type ConversationAnalyzer,
} from "./conversation";

export const DEFAULT_HF_MODEL = "Qwen/Qwen3-4B-Instruct-2507";
const HF_CHAT_COMPLETIONS_URL = "https://router.huggingface.co/v1/chat/completions";
const HF_TIMEOUT_MS = 20_000;

type HuggingFaceChatResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
};

const conversationOwnershipValues = new Set([
  "claimed",
  "likely_claimed",
  "not_claimed",
  "uncertain",
]);

export function validateConversationAnalysis(
  value: unknown,
): ConversationAnalysis | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const result = value as Record<string, unknown>;
  const ownership = result.ownership;
  const confidence = result.confidence;
  const reasons = result.reasons;

  if (
    typeof ownership !== "string" ||
    !conversationOwnershipValues.has(ownership) ||
    typeof confidence !== "number" ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1 ||
    !Array.isArray(reasons) ||
    reasons.length === 0 ||
    reasons.some((reason) => typeof reason !== "string" || reason.trim() === "")
  ) {
    return null;
  }

  const claimedBy = result.claimedBy;

  if (claimedBy !== undefined && typeof claimedBy !== "string") {
    return null;
  }

  return {
    ownership: ownership as ConversationAnalysis["ownership"],
    confidence,
    ...(typeof claimedBy === "string" && claimedBy.trim()
      ? { claimedBy: claimedBy.trim() }
      : {}),
    reasons: reasons
      .filter((reason): reason is string => typeof reason === "string")
      .map((reason) => reason.trim())
      .slice(0, 4),
    source: "huggingface",
  };
}

function parseJsonResponse(content: string): unknown {
  const withoutThinking = content.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const withoutFence = withoutThinking
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(withoutFence) as unknown;
  } catch {
    const start = withoutFence.indexOf("{");
    const end = withoutFence.lastIndexOf("}");

    if (start === -1 || end <= start) {
      return null;
    }

    try {
      return JSON.parse(withoutFence.slice(start, end + 1)) as unknown;
    } catch {
      return null;
    }
  }
}

function conversationPrompt(input: ConversationAnalysisInput): string {
  const comments = input.comments.map((comment) => ({
    username: comment.author,
    timestamp: comment.createdAt,
    authorAssociation: comment.authorAssociation,
    isMaintainer: comment.isMaintainer,
    body: comment.body,
  }));

  return JSON.stringify({ issueAuthor: input.issueAuthor, comments });
}

export class HuggingFaceConversationAnalyzer implements ConversationAnalyzer {
  constructor(
    private readonly token: string,
    private readonly model: string = DEFAULT_HF_MODEL,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async analyze(input: ConversationAnalysisInput): Promise<ConversationAnalysis> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), HF_TIMEOUT_MS);

    try {
      const response = await this.fetcher(HF_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: "system",
              content:
                "You are an ownership/activity classifier for GitHub issues. Determine whether another contributor appears to be actively working on the issue. Do not determine whether the technical solution is correct. Return only valid JSON with ownership, confidence, claimedBy when known, and reasons. Do not include a chain of thought or an essay.",
            },
            {
              role: "user",
              content: `Classify this GitHub issue conversation. Use conservative judgment. Technical questions, bug reports, reproduction steps, architecture suggestions, and maintainer explanations are not ownership by themselves. Strong evidence includes a contributor volunteering, saying they will submit a PR, describing a local implementation/prototype, writing tests, or reporting implementation progress. Maintainer approval strengthens a contributor claim. Return exactly this JSON shape: {"ownership":"claimed|likely_claimed|not_claimed|uncertain","confidence":0.0,"claimedBy":"username or omit","reasons":["short evidence"]}.\n\nConversation:\n${conversationPrompt(input)}`,
            },
          ],
          temperature: 0.1,
          max_tokens: 300,
          stream: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error("Hugging Face request failed");
      }

      const data = (await response.json()) as HuggingFaceChatResponse;
      const content = data.choices?.[0]?.message?.content;
      const analysis =
        typeof content === "string"
          ? validateConversationAnalysis(parseJsonResponse(content))
          : null;

      if (!analysis) {
        throw new Error("Hugging Face returned invalid analysis");
      }

      return analysis;
    } finally {
      clearTimeout(timeout);
    }
  }
}

class FallbackConversationAnalyzer implements ConversationAnalyzer {
  constructor(
    private readonly semanticAnalyzer: HuggingFaceConversationAnalyzer,
    private readonly heuristicAnalyzer: HeuristicConversationAnalyzer,
  ) {}

  async analyze(input: ConversationAnalysisInput): Promise<ConversationAnalysis> {
    try {
      return await this.semanticAnalyzer.analyze(input);
    } catch {
      const heuristic = await this.heuristicAnalyzer.analyze(input);

      if (
        heuristic.ownership === "claimed" &&
        heuristic.confidence >= 0.9
      ) {
        return {
          ...heuristic,
          source: "heuristic_fallback",
          reasons: [
            ...heuristic.reasons,
            "Hugging Face was unavailable; strong local evidence was used conservatively.",
          ],
        };
      }

      return {
        ownership: "uncertain",
        confidence: 0,
        reasons: [
          "Semantic analysis was unavailable; conversation ownership could not be confirmed.",
        ],
        source: "heuristic_fallback",
      };
    }
  }
}

export function createConversationAnalyzer(): ConversationAnalyzer {
  const token = process.env.HF_TOKEN;

  if (!token) {
    return new HeuristicConversationAnalyzer();
  }

  return new FallbackConversationAnalyzer(
    new HuggingFaceConversationAnalyzer(
      token,
      process.env.HF_MODEL || DEFAULT_HF_MODEL,
    ),
    new HeuristicConversationAnalyzer(),
  );
}
