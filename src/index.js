export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/tts" && request.method === "POST") {
      try {
        const { text, voice = "fr-FR-VivienneMultilingualNeural", rate = "+0%" } = await request.json();
        if (!text || !text.trim()) {
          return new Response(JSON.stringify({ error: "Texte manquant" }), {
            status: 400,
            headers: { "Content-Type": "application/json" }
          });
        }

        // Utilise un endpoint Edge TTS / relais compatible ou renvoie un message clair si bloqué
        const endpoint = `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4&format=audio-24khz-48kbitrate-mono-mp3`;
        const reqId = crypto.randomUUID().replace(/-/g, "");
        const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='fr-FR'><voice name='${voice}'><prosody rate='${rate}'>${escapeXml(text.slice(0, 3000))}</prosody></voice></speak>`;

        const wsRes = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
            "User-Agent": "Mozilla/5.0"
          },
          body: ssml
        });

        if (!wsRes.ok) {
          return new Response(JSON.stringify({ error: "Moteur neuronal indisponible" }), {
            status: 502,
            headers: { "Content-Type": "application/json" }
          });
        }

        const audioBuffer = await wsRes.arrayBuffer();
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

function escapeXml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
