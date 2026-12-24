import assert from "node:assert/strict";
import { test } from "node:test";

import {
  HuggingFaceConversationAnalyzer,
  validateConversationAnalysis,
} from "./huggingface";

test("conversation model output is validated before use", () => {
  assert.deepEqual(
    validateConversationAnalysis({
      ownership: "claimed",
      confidence: 0.91,
      claimedBy: "alice",
      reasons: ["Alice described an implementation in progress."],
    }),
    {
      ownership: "claimed",
      confidence: 0.91,
      claimedBy: "alice",
      reasons: ["Alice described an implementation in progress."],
      source: "huggingface",
    },
  );

  assert.equal(
    validateConversationAnalysis({
      ownership: "taken",
      confidence: 1.5,
      reasons: [],
    }),
    null,
  );
});

test("Hugging Face JSON responses are parsed into structured analysis", async () => {
  const analyzer = new HuggingFaceConversationAnalyzer(
    "test-token",
    "test-model",
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "```json\n{\"ownership\":\"claimed\",\"confidence\":0.9,\"claimedBy\":\"alice\",\"reasons\":[\"Local prototype mentioned.\"]}\n```",
              },
            },
          ],
        }),
      ),
  );

  const result = await analyzer.analyze({
    issueAuthor: "maintainer",
    comments: [],
  });

  assert.equal(result.ownership, "claimed");
  assert.equal(result.source, "huggingface");
});
