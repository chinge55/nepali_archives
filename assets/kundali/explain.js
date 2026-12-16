// Loaded only when a reader presses an explanation button. Sends the birth
// details (never the name) to the archive's Worker, which recomputes the chart
// itself and returns a short explanation in Nepali.

const MESSAGES = {
  limit: "अहिले धेरै अनुरोध आएकाले केही बेरपछि फेरि प्रयास गर्नुहोस्।",
  monthly_limit: "यस महिनाका लागि व्याख्याको सीमा पुग्यो। अर्को महिना फेरि प्रयास गर्नुहोस्।",
  verification_script: "ब्राउजरले Cloudflare जाँच लोड गर्न सकेन। फेरि प्रयास गर्नुहोस्।",
  verification_challenge: "ब्राउजर जाँच पूरा हुन सकेन। फेरि प्रयास गर्नुहोस्।",
  unavailable: "व्याख्या अहिले उपलब्ध छैन। चिना भने माथि पूरै छ।",
};

const birth = (p) => ({
  date: p.date,
  time: p.time,
  latitude: p.place.latitude,
  longitude: p.place.longitude,
  ...(p.place.offsetMinutes === undefined ? {} : { offsetMinutes: p.place.offsetMinutes }),
});

const pending = new WeakMap();

export async function explainChart(endpoint, box, kind, people, groom, area) {
  const out = box.querySelector(".k-aiout");
  const button = box.querySelector(".k-aibtn");
  pending.get(box)?.abort();
  const controller = new AbortController();
  pending.set(box, controller);
  const { signal } = controller;
  button.disabled = true;
  out.className = "k-aiout loading";
  out.textContent = "व्याख्या लेखिँदै छ…";
  const body = JSON.stringify({
    operation: `kundali_${kind}`, births: people.map(birth),
    ...(kind === "match" ? { groom } : {}), ...(kind === "area" ? { area } : {}),
  });
  const send = (token) => fetch(endpoint, {
    method: "POST", credentials: "omit", referrerPolicy: "no-referrer", signal,
    headers: token ? { "Content-Type": "application/json", "X-Reader-Verification": token } : { "Content-Type": "application/json" },
    body,
  });
  try {
    let response = await send();
    if (response.status === 403) {
      const challenge = await response.clone().json().catch(() => null);
      if (challenge?.error?.code === "verification_required" && typeof challenge.siteKey === "string") {
        const { verification } = await import("../../reader-assistance/verification.js");
        response = await send(await verification(challenge.siteKey, out, signal));
      }
    }
    if (!response.ok) {
      const code = (await response.json().catch(() => null))?.error?.code;
      throw Object.assign(new Error("explain failed"), { code: code === "monthly_limit" ? code : response.status === 429 ? "limit" : "unavailable" });
    }
    const answer = await response.json();
    out.className = "k-aiout done";
    out.innerHTML = "";
    const text = document.createElement("div");
    text.className = "k-aitext";
    for (const para of answer.explanation.split(/\n{2,}/)) text.append(Object.assign(document.createElement("p"), { textContent: para }));
    if (answer.vocabulary?.length) {
      const words = document.createElement("section");
      words.className = "k-aiwords";
      words.append(Object.assign(document.createElement("h3"), { textContent: "शब्दार्थ" }));
      const dl = document.createElement("dl");
      for (const v of answer.vocabulary) dl.append(Object.assign(document.createElement("dt"), { textContent: v.word }), Object.assign(document.createElement("dd"), { textContent: v.meaning }));
      words.append(dl);
      text.append(words);
    }
    // Every caveat sits together below the content, never between definitions.
    const notes = document.createElement("footer");
    notes.className = "k-ainotes";
    if (answer.uncertainty) notes.append(Object.assign(document.createElement("p"), { textContent: answer.uncertainty }));
    notes.append(Object.assign(document.createElement("p"), {
      textContent: "यो व्याख्या कम्प्युटरको भाषा-मोडेलले लेखेको हो। सांस्कृतिक जानकारीका लागि मात्र।",
    }));
    text.append(notes);
    out.append(text);
    button.hidden = true;
    box.querySelector(".k-aisend").hidden = true;
  } catch (error) {
    if (signal.aborted) return;
    out.className = "k-aiout error";
    out.textContent = MESSAGES[error.code] || MESSAGES.unavailable;
    button.disabled = false;
  } finally {
    if (pending.get(box) === controller) pending.delete(box);
  }
}
