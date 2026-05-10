console.log("GlobalExam AI Study Helper loaded");

let geIsQuerying = false;
let geLessonProcessing = false;
let geTranscriptClickedUrl = "";
let geLastContentId = "";
let geUrlWatcherTimer = null;
let geAutoQueryByUrl = false;

function cleanText(text) {
  return (text || "").trim().replace(/\s+/g, " ");
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function waitRetry(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseGeminiErrorCode(errorText) {
  try {
    const data = JSON.parse(errorText);
    return data?.error?.code || null;
  } catch {
    return null;
  }
}

function getChoices() {
  return [...document.querySelectorAll('[data-name="exam-answer-container"] button')]
    .map((btn, index) => ({
      index,
      text: cleanText(btn.innerText),
      id: btn.getAttribute("data-draggable-item-id")
    }))
    .filter(x => x.text);
}

function getQuestionType() {
  if (document.querySelector(".ordering-drop-zone")) return "ordering";
  if (document.querySelector(".associate")) return "matching";
  if (document.querySelector('input[type="checkbox"]')) return "multiple_choice";
  if (document.querySelector('input[type="radio"]')) return "true_false";
  if (document.querySelector('input[data-name="user-answer-container"]')) return "fill_blank_input";
  if (document.querySelector('[data-name="user-answer-container"]')) return "fill_blank_drag";
  return "unknown";
}

function getMatchingItems() {
  return [...document.querySelectorAll('[data-name="question-item"]')]
    .map(el => cleanText(el.innerText))
    .filter(Boolean);
}

function getBlankCount() {
  return document.querySelectorAll(
    '[data-name="user-answer-container"], input[data-name="user-answer-container"]'
  ).length;
}

function getStableQuestionBody(wrapper) {
  const clone = wrapper.cloneNode(true);

  let blankIndex = 1;

  clone.querySelectorAll('[data-name="user-answer-container"], input[data-name="user-answer-container"]').forEach(el => {
    const marker = document.createElement("span");
    marker.textContent = ` [BLANK_${blankIndex}] `;
    blankIndex += 1;
    el.replaceWith(marker);
  });

  clone.querySelectorAll("svg, button, textarea, [role='status']").forEach(el => {
    el.remove();
  });

  return cleanText(clone.innerText);
}

function extractQuestion() {
  const wrapper = document.querySelector("#question-wrapper");

  if (!wrapper) {
    return { error: "Question area not found. Please open a GlobalExam exercise page." };
  }

  const header = wrapper.querySelector("#question-header, h2");

  return {
    type: getQuestionType(),
    instruction: cleanText(header ? header.innerText : ""),
    questionText: getStableQuestionBody(wrapper),
    blankCount: getBlankCount(),
    choices: getChoices(),
    matchingItems: getMatchingItems(),
    url: location.href
  };
}

function isLessonPage() {
  const hasTranscriptButton = !!document.querySelector('[data-testid="transcript-toggle"]');

  const hasVocabulary = [...document.querySelectorAll("h2")]
    .some(h2 => cleanText(h2.innerText).toLowerCase().includes("vocabulaire"));

  return hasTranscriptButton || hasVocabulary;
}

function extractVocabularyText() {
  const headings = [...document.querySelectorAll("h2")];

  const vocabTitle = headings.find(h2 =>
    cleanText(h2.innerText).toLowerCase().includes("vocabulaire")
  );

  if (!vocabTitle) return "";

  let container = vocabTitle.parentElement;

  for (let i = 0; i < 5; i++) {
    if (!container) break;

    const text = cleanText(container.innerText);

    if (
      text.toLowerCase().includes("vocabulaire") &&
      text.length > 40
    ) {
      return text;
    }

    container = container.parentElement;
  }

  return cleanText(vocabTitle.parentElement ? vocabTitle.parentElement.innerText : "");
}

function getCleanBodyTextWithoutPanel() {
  const clone = document.body.cloneNode(true);

  const panel = clone.querySelector("#ge-ai-panel");
  if (panel) panel.remove();

  clone.querySelectorAll("script, style, svg, button, input, textarea, [role='status']").forEach(el => {
    el.remove();
  });

  return cleanText(clone.innerText);
}

async function ensureTranscriptVisibleOnce() {
  const transcriptButton = document.querySelector('[data-testid="transcript-toggle"]');

  if (!transcriptButton) return;

  if (geTranscriptClickedUrl === location.href) return;

  geTranscriptClickedUrl = location.href;

  const beforeText = getCleanBodyTextWithoutPanel();

  transcriptButton.click();
  await wait(900);

  const afterText = getCleanBodyTextWithoutPanel();

  if (afterText.length + 50 < beforeText.length) {
    transcriptButton.click();
    await wait(900);
  }
}

async function extractLessonContext() {
  await ensureTranscriptVisibleOnce();

  const pageText = getCleanBodyTextWithoutPanel();
  const vocabularyText = extractVocabularyText();

  const cleanedPageText = pageText
    .replace(/Voir le transcript/gi, "")
    .replace(/Suivant/gi, "")
    .replace(/GlobalExam AI/gi, "")
    .replace(/Gemini API Key/gi, "")
    .replace(/Key is saved locally in your browser storage./gi, "")
    .replace(/Extracting lesson text and vocabulary/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  return `
LESSON PAGE / TRANSCRIPT:
${cleanedPageText}

VOCABULARY:
${vocabularyText}
`.trim();
}

async function saveLessonContextFromPage() {
  const output = document.querySelector("#ge-ai-output");

  if (geLessonProcessing) return false;

  if (!isLessonPage()) {
    if (output) {
      output.textContent = "This does not look like a lesson page. Transcript or vocabulary was not found.";
    }
    return false;
  }

  geLessonProcessing = true;

  if (output) {
    output.textContent = "Extracting lesson text and vocabulary...";
  }

  try {
    const lessonContext = await extractLessonContext();

    if (!lessonContext || lessonContext.length < 50) {
      if (output) {
        output.textContent = "No useful lesson text was extracted.";
      }
      return false;
    }

    await browser.storage.local.set({ lessonContext });

    const textarea = document.querySelector("#ge-ai-context");
    if (textarea) {
      textarea.value = lessonContext;
    }

    if (output) {
      output.textContent =
        "Lesson context saved.\n\nLength: " +
        lessonContext.length +
        " characters";
    }

    return true;
  } finally {
    geLessonProcessing = false;
  }
}

function formatAnswer(raw) {
  try {
    const jsonText = raw.replace(/```json|```/g, "").trim();
    const data = JSON.parse(jsonText);
    const answer = data.answer;

    if (Array.isArray(answer)) {
      return answer.map(item => {
        if (typeof item === "string") return item;
        if (item.left && item.right) return `${item.left} → ${item.right}`;
        return Object.values(item).join(" → ");
      }).join("\n");
    }

    return String(answer || raw);
  } catch {
    return raw;
  }
}

function makePanelDraggable(panel, handle) {
  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  handle.addEventListener("mousedown", e => {
    if (e.target.tagName === "BUTTON") return;

    dragging = true;

    const rect = panel.getBoundingClientRect();

    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;

    panel.style.left = rect.left + "px";
    panel.style.top = rect.top + "px";
    panel.style.bottom = "auto";
  });

  document.addEventListener("mousemove", e => {
    if (!dragging) return;

    panel.style.left = Math.max(8, e.clientX - offsetX) + "px";
    panel.style.top = Math.max(8, e.clientY - offsetY) + "px";
  });

  document.addEventListener("mouseup", async () => {
    if (!dragging) return;

    dragging = false;

    await browser.storage.local.set({
      panelPosition: {
        left: panel.style.left,
        top: panel.style.top
      }
    });
  });
}

async function ensureConsentBeforeSending() {
  const { dataConsentAccepted } = await browser.storage.local.get("dataConsentAccepted");

  if (dataConsentAccepted) return true;

  const output = document.querySelector("#ge-ai-output");
  if (output) {
    output.textContent =
      "Please open the Data & Privacy section and confirm that you agree to send visible exercise text to your Gemini API.";
  }

  return false;
}

async function runGeminiQuery() {
  if (geIsQuerying) {
    const output = document.querySelector("#ge-ai-output");
    if (output) output.textContent = "A query is already running...";
    return;
  }

  const output = document.querySelector("#ge-ai-output");
  if (!output) return;

  const consentOk = await ensureConsentBeforeSending();
  if (!consentOk) return;

  const question = extractQuestion();

  if (question.error) {
    if (isLessonPage()) {
      await saveLessonContextFromPage();
      return;
    }

    output.textContent = question.error;
    return;
  }

  geIsQuerying = true;
  output.textContent = "Querying Gemini...";

  const maxRetries = 5;
  const retryDelayMs = 5000;

  try {
    const { lessonContext } = await browser.storage.local.get("lessonContext");

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const result = await browser.runtime.sendMessage({
        type: "ASK_AI",
        payload: {
          lessonContext: lessonContext || "",
          question
        }
      });

      if (!result.error) {
        output.textContent = formatAnswer(result.answer);
        return;
      }

      const code = parseGeminiErrorCode(result.error);

      if (code === 503 && attempt < maxRetries) {
        output.textContent =
          `Retrying after 503 error. Attempt ${attempt + 1}...\n\n` +
          "The selected model is currently busy. Waiting a few seconds before retrying.";

        await waitRetry(retryDelayMs);
        continue;
      }

      output.textContent = "Request failed:\n" + result.error;
      return;
    }
  } catch (e) {
    output.textContent = "Query error:\n" + e.message;
  } finally {
    geIsQuerying = false;
  }
}

function getContentIdFromUrl() {
  const match = location.href.match(/\/content\/(\d+)/);
  return match ? match[1] : "";
}

function startUrlWatcher() {
  if (geUrlWatcherTimer) {
    clearInterval(geUrlWatcherTimer);
  }

  geLastContentId = getContentIdFromUrl();

  geUrlWatcherTimer = setInterval(() => {
    if (!geAutoQueryByUrl) return;

    const currentContentId = getContentIdFromUrl();

    if (!currentContentId) return;

    if (currentContentId !== geLastContentId) {
      geLastContentId = currentContentId;

      const output = document.querySelector("#ge-ai-output");

      if (output) {
        output.textContent = "New content detected. Preparing query...";
      }

      setTimeout(() => {
        runGeminiQuery();
      }, 1200);
    }
  }, 800);
}

async function createPanel() {
  if (document.querySelector("#ge-ai-panel")) return;

  const panel = document.createElement("div");
  panel.id = "ge-ai-panel";

  panel.innerHTML = `
    <div id="ge-ai-header">
      <span id="ge-ai-title">GE Study Helper</span>
      <button id="ge-ai-url-auto">URL Manual</button>
      <button id="ge-ai-ask">Ask</button>
      <button id="ge-ai-toggle">Hide</button>
    </div>

    <div id="ge-ai-body">
      <details>
        <summary>Lesson context</summary>
        <textarea id="ge-ai-context" placeholder="Paste or extract the current lesson transcript and vocabulary here. It will be sent with each Gemini request when relevant."></textarea>
        <button id="ge-ai-auto-context">Extract lesson from this page</button>
        <button id="ge-ai-save-context">Save context</button>
      </details>

      <details>
        <summary>Gemini settings</summary>

        <label class="ge-ai-label">Gemini API Key</label>
        <input id="ge-ai-key" type="password" placeholder="Gemini API Key">

        <label class="ge-ai-label">Model</label>
        <select id="ge-ai-model">
          <option value="gemini-3.1-flash-lite-preview">Gemini 3.1 Flash Lite Preview</option>
          <option value="gemini-3-flash-preview">Gemini 3 Flash Preview</option>
          <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash Lite</option>
          <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
        </select>

        <button id="ge-ai-save-key">Save settings</button>
        <div class="ge-ai-muted">Your API key and selected model are stored locally in browser storage.</div>
      </details>

      <details>
        <summary>Data & Privacy</summary>
        <div class="ge-ai-muted">
          This extension extracts visible exercise text, choices, lesson transcript, and vocabulary from GlobalExam pages.
          When you click Ask, this data is sent to the Gemini API using the API key you provide.
          The extension does not auto-submit answers and does not store your data on any external server controlled by this extension.
        </div>
        <label class="ge-ai-consent">
          <input id="ge-ai-consent" type="checkbox">
          I understand and agree that visible exercise text may be sent to Gemini for study assistance.
        </label>
        <button id="ge-ai-save-consent">Save consent</button>
      </details>

      <div id="ge-ai-output">Ready.</div>
    </div>
  `;

  document.body.appendChild(panel);

  const saved = await browser.storage.local.get([
    "lessonContext",
    "apiKey",
    "geminiModel",
    "panelPosition",
    "geAutoQueryByUrl",
    "dataConsentAccepted"
  ]);

  document.querySelector("#ge-ai-context").value = saved.lessonContext || "";
  document.querySelector("#ge-ai-key").value = saved.apiKey || "";
  document.querySelector("#ge-ai-model").value =
    saved.geminiModel || "gemini-3.1-flash-lite-preview";
  document.querySelector("#ge-ai-consent").checked = !!saved.dataConsentAccepted;

  if (typeof saved.geAutoQueryByUrl === "boolean") {
    geAutoQueryByUrl = saved.geAutoQueryByUrl;
  } else {
    geAutoQueryByUrl = false;
  }

  document.querySelector("#ge-ai-url-auto").textContent =
    geAutoQueryByUrl ? "URL Auto" : "URL Manual";

  if (saved.panelPosition) {
    panel.style.left = saved.panelPosition.left;
    panel.style.top = saved.panelPosition.top;
    panel.style.bottom = "auto";
  }

  makePanelDraggable(panel, document.querySelector("#ge-ai-header"));

  document.querySelector("#ge-ai-url-auto").addEventListener("click", async () => {
    geAutoQueryByUrl = !geAutoQueryByUrl;

    await browser.storage.local.set({
      geAutoQueryByUrl
    });

    document.querySelector("#ge-ai-url-auto").textContent =
      geAutoQueryByUrl ? "URL Auto" : "URL Manual";

    document.querySelector("#ge-ai-output").textContent =
      geAutoQueryByUrl
        ? "URL-based auto query is enabled."
        : "URL-based auto query is disabled.";
  });

  document.querySelector("#ge-ai-toggle").addEventListener("click", () => {
    panel.classList.toggle("ge-hidden");

    document.querySelector("#ge-ai-toggle").textContent =
      panel.classList.contains("ge-hidden") ? "Show" : "Hide";
  });

  document.querySelector("#ge-ai-auto-context").addEventListener("click", async () => {
    await saveLessonContextFromPage();
  });

  document.querySelector("#ge-ai-save-context").addEventListener("click", async () => {
    const context = document.querySelector("#ge-ai-context").value;
    await browser.storage.local.set({ lessonContext: context });
    document.querySelector("#ge-ai-output").textContent = "Context saved.";
  });

  document.querySelector("#ge-ai-save-key").addEventListener("click", async () => {
    const apiKey = document.querySelector("#ge-ai-key").value.trim();
    const geminiModel = document.querySelector("#ge-ai-model").value;

    await browser.storage.local.set({
      apiKey,
      geminiModel
    });

    document.querySelector("#ge-ai-output").textContent =
      "Gemini settings saved:\n" + geminiModel;
  });

  document.querySelector("#ge-ai-save-consent").addEventListener("click", async () => {
    const dataConsentAccepted = document.querySelector("#ge-ai-consent").checked;

    await browser.storage.local.set({
      dataConsentAccepted
    });

    document.querySelector("#ge-ai-output").textContent =
      dataConsentAccepted
        ? "Data consent saved."
        : "Data consent disabled. Gemini queries will not run until consent is enabled.";
  });

  document.querySelector("#ge-ai-ask").addEventListener("click", async () => {
    await runGeminiQuery();
  });
}

browser.runtime.onMessage.addListener((message) => {
  if (message.type === "EXTRACT_QUESTION") {
    return Promise.resolve(extractQuestion());
  }

  if (message.type === "TOGGLE_PANEL") {
    const panel = document.querySelector("#ge-ai-panel");

    if (panel) {
      panel.style.display = panel.style.display === "none" ? "block" : "none";
    } else {
      createPanel();
    }

    return Promise.resolve({ ok: true });
  }
});

createPanel().then(() => {
  startUrlWatcher();
});