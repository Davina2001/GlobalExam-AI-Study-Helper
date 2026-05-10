browser.runtime.onMessage.addListener(async (message) => {
  if (message.type !== "ASK_AI") return;

  const { apiKey, geminiModel } = await browser.storage.local.get([
    "apiKey",
    "geminiModel"
  ]);

  const model = geminiModel || "gemini-3.1-flash-lite-preview";

  if (!apiKey) {
    return {
      error: "Please save your Gemini API key in the settings section first."
    };
  }

  const payload = message.payload || {};
  const lessonContext = payload.lessonContext || "";
  const question = payload.question || {};

  const prompt = `
You are an English learning assistant helping a user study GlobalExam exercises.

Use the lesson context as the primary reference when relevant.

Lesson context:
${lessonContext || "No lesson context provided."}

Current question:
${JSON.stringify(question, null, 2)}

Return ONLY valid JSON.
No markdown.
No code block.
No explanation.

Output format:
{
  "type": "question type",
  "answer": ["answer only"]
}

Rules:
- Do not include explanation.
- Keep answers short.
- For ordering questions, answer must be the ordered words in correct order.
- For matching questions, answer must be objects like {"left":"...", "right":"..."}.
- For multiple choice, answer must include all correct choices.
- For true/false, answer must be ["True"] or ["False"].

For fill blank questions:
- The question may contain markers like [BLANK_1], [BLANK_2], [BLANK_3].
- Return exactly one answer for each blank marker.
- If blankCount is provided, the length of "answer" must equal blankCount.
- Use the provided choices when choices are available.
- Do not omit any blank.
`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: prompt
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.2
          }
        })
      }
    );

    const data = await res.json();

    if (!res.ok) {
      return {
        error: JSON.stringify(data, null, 2)
      };
    }

    const text =
      data.candidates?.[0]?.content?.parts?.[0]?.text ||
      "Gemini returned no content.";

    return {
      answer: text
    };
  } catch (e) {
    return {
      error: e.message
    };
  }
});

browser.browserAction.onClicked.addListener(async (tab) => {
  try {
    await browser.tabs.sendMessage(tab.id, {
      type: "TOGGLE_PANEL"
    });
  } catch (e) {
    console.error("Unable to toggle panel:", e);
  }
});