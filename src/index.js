export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/tts" && request.method === "POST") {
      try {
        const { text, model = "aura-2-agathe-fr" } = await request.json();
        if (!text || !text.trim()) {
          return new Response(JSON.stringify({ error: "Texte manquant" }), {
            status: 400,
            headers: { "Content-Type": "application/json" }
          });
        }

        const apiKey = env.DEEPGRAM_API_KEY || "TA_CLE_API_DEEPGRAM";
        const dgUrl = `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`;

        const dgRes = await fetch(dgUrl, {
          method: "POST",
          headers: {
            "Authorization": `Token ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ text: text.slice(0, 2000) })
        });

        if (!dgRes.ok) {
          const errText = await dgRes.text();
          return new Response(JSON.stringify({ error: errText }), {
            status: dgRes.status,
            headers: { "Content-Type": "application/json" }
          });
        }

        const audioBuffer = await dgRes.arrayBuffer();
        return new Response(audioBuffer, {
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
