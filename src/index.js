export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/transcript" && request.method === "POST") {
      try {
        return await transcript(request, env);
      } catch (err) {
        return json({ error: err.message }, 500);
      }
    }

    if (url.pathname === "/api/tts" && request.method === "POST") {
      try {
        const { text, model = "aura-2-agathe-fr" } = await request.json();
        const cleanText = (text || "").trim();

        if (!cleanText) {
          return new Response(JSON.stringify({ error: "Texte manquant" }), {
            status: 400,
            headers: { "Content-Type": "application/json" }
          });
        }

        if (cleanText.length > 30000) {
          return new Response(JSON.stringify({ error: "Maximum 30 000 caractères autorisés." }), {
            status: 400,
            headers: { "Content-Type": "application/json" }
          });
        }

        const apiKey = env.DEEPGRAM_API_KEY;
        if (!apiKey) {
          return new Response(JSON.stringify({ error: "Secret DEEPGRAM_API_KEY manquant dans Cloudflare." }), {
            status: 500,
            headers: { "Content-Type": "application/json" }
          });
        }

        const chunks = splitTextIntoChunks(cleanText, 1800);
        const audioParts = [];

        for (const chunk of chunks) {
          const dgUrl = `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`;
          const dgRes = await fetch(dgUrl, {
            method: "POST",
            headers: {
              "Authorization": `Token ${apiKey.trim()}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ text: chunk })
          });

          if (!dgRes.ok) {
            const errText = await dgRes.text();
            return new Response(JSON.stringify({ error: errText }), {
              status: dgRes.status,
              headers: { "Content-Type": "application/json" }
            });
          }

          const partBuffer = await dgRes.arrayBuffer();
          audioParts.push(new Uint8Array(partBuffer));
        }

        const mergedMp3 = mergeUint8Arrays(audioParts);

        return new Response(mergedMp3, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Content-Disposition": 'attachment; filename="narration.mp3"'
          }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { "Content-Type": "application/json" }
        });
      }
    }

    return env.ASSETS.fetch(request);
  }
};

function splitTextIntoChunks(text, maxLen) {
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    if (text.length - start <= maxLen) {
      chunks.push(text.slice(start));
      break;
    }

    let end = start + maxLen;
    const windowText = text.slice(start, end);
    const lastBreak = Math.max(
      windowText.lastIndexOf(". "),
      windowText.lastIndexOf("! "),
      windowText.lastIndexOf("? "),
      windowText.lastIndexOf("\n")
    );

    if (lastBreak > maxLen * 0.5) {
      end = start + lastBreak + 1;
    } else {
      const lastSpace = windowText.lastIndexOf(" ");
      if (lastSpace > maxLen * 0.5) {
        end = start + lastSpace;
      }
    }

    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    start = end;
  }

  return chunks;
}

function mergeUint8Arrays(arrays) {
  const totalLength = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;

  for (const arr of arrays) {
    result.set(arr, offset);
    offset += arr.length;
  }

  return result;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

async function transcript(request, env) {
  const apiKey = env.DEEPGRAM_API_KEY;
  if (!apiKey) return json({ error: "Secret DEEPGRAM_API_KEY manquant dans Cloudflare." }, 500);

  const res = await fetch("https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&detect_language=true", {
    method: "POST",
    headers: {
      "Authorization": `Token ${apiKey.trim()}`,
      "Content-Type": request.headers.get("Content-Type") || "application/octet-stream"
    },
    body: request.body
  });
  if (!res.ok) return json({ error: "Transcription refusée par Deepgram : " + await res.text() }, res.status);

  const data = await res.json();
  const channel = data.results?.channels?.[0];
  const original = channel?.alternatives?.[0]?.transcript?.trim();
  if (!original) return json({ error: "Aucune parole détectée dans ce fichier." }, 422);

  const lang = (channel.detected_language || "en").slice(0, 2).toLowerCase();
  if (lang === "fr") return json({ text: original });

  const parts = [];
  for (const chunk of splitTextIntoChunks(original.slice(0, 30000), 900)) {
    const out = await env.AI.run("@cf/meta/m2m100-1.2b", { text: chunk, source_lang: lang, target_lang: "fr" });
    parts.push(out.translated_text);
  }
  return json({ text: parts.join(" ") });
}
