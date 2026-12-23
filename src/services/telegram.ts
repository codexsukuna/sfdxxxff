const TG_API = 'https://api.telegram.org';

export interface TelegramBotInfo {
  id: number;
  username: string;
  first_name: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string; width: number; height: number }>;
  };
}

export async function verifyTelegramBot(token: string): Promise<TelegramBotInfo> {
  const clean = token.trim();
  if (!clean) {
    throw new Error('Telegram Bot Token khali hai.');
  }
  const res = await fetch(`${TG_API}/bot${clean}/getMe`);
  if (!res.ok) {
    throw new Error(`Telegram bot token sahi nahi hai (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { ok?: boolean; result?: TelegramBotInfo; description?: string };
  if (!data.ok || !data.result) {
    throw new Error(data.description || 'Telegram bot verify nahi hua.');
  }
  return data.result;
}

export async function fetchTelegramUpdates(
  token: string,
  offset: number
): Promise<TelegramUpdate[]> {
  const clean = token.trim();
  if (!clean) return [];
  const res = await fetch(
    `${TG_API}/bot${clean}/getUpdates?offset=${offset}&timeout=0&allowed_updates=${encodeURIComponent(
      JSON.stringify(['message'])
    )}`
  );
  if (!res.ok) {
    throw new Error(`Telegram updates fail (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { ok?: boolean; result?: TelegramUpdate[] };
  return data.ok && Array.isArray(data.result) ? data.result : [];
}

export async function sendTelegramMessage(
  token: string,
  chatId: number,
  text: string
): Promise<void> {
  const clean = token.trim();
  if (!clean) return;
  const safeText = text.slice(0, 4000);
  await fetch(`${TG_API}/bot${clean}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: safeText,
    }),
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Fetches a Telegram photo (best-effort from browser; may fail if CORS blocks file CDN)
 * and asks the user's configured Gemini API key to describe what's visible in Hinglish.
 */
export async function analyzeTelegramPhotoWithApi(
  tgToken: string,
  fileId: string,
  caption: string,
  aiApiKey: string
): Promise<string> {
  if (!aiApiKey.trim()) {
    return 'Photo mil gayi! Asli image pehchanne ke liye Settings -> Bot & AI Keys mein apni AI API Key (Gemini key) dalo. Abhi bina key fake jawab nahi diya jayega.';
  }

  // 1. Resolve file_path via Telegram Bot API
  const fileInfoRes = await fetch(
    `${TG_API}/bot${tgToken.trim()}/getFile?file_id=${encodeURIComponent(fileId)}`
  );
  if (!fileInfoRes.ok) {
    return 'Telegram file info nahi mil payi. Kripya dobara try karo.';
  }
  const fileInfo = (await fileInfoRes.json()) as {
    ok?: boolean;
    result?: { file_path?: string };
  };
  const filePath = fileInfo.result?.file_path;
  if (!filePath) {
    return 'Telegram image path nahi mila.';
  }

  // 2. Download image bytes (note: browsers may block api.telegram.org/file via CORS)
  let base64Image = '';
  let mimeType = 'image/jpeg';
  try {
    const imgRes = await fetch(`${TG_API}/file/bot${tgToken.trim()}/${filePath}`);
    if (!imgRes.ok) {
      throw new Error(`HTTP ${imgRes.status}`);
    }
    const contentType = imgRes.headers.get('content-type');
    if (contentType && contentType.startsWith('image/')) {
      mimeType = contentType.split(';')[0];
    }
    const buf = new Uint8Array(await imgRes.arrayBuffer());
    base64Image = bytesToBase64(buf);
  } catch {
    return 'Browser CORS ki wajah se Telegram CDN se photo download block hui. Apni Gemini key ke saath office ke backend/Codespace bot script se photo direct scan hogi.';
  }

  // 3. Call Gemini Vision API with the user's own API key (stays device-local!)
  const promptText = caption.trim()
    ? `User ne image ke saath pucha: "${caption.trim()}". Short, simple Hinglish mein batao is photo mein kya dikh raha hai — sign board, number plate, bhasha, building style ya public city/landmark clue ho to highlight karo. Agar exact jagah pakka na ho to "Pakka nahi pata" bolo.`
    : 'Short, simple Hinglish mein batao is photo mein kya dikh raha hai — sign board, number plate, bhasha, building style ya public city/landmark clue ho to batao. Exact jagah pakka na ho to andaza mat lagao.';

  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      aiApiKey.trim()
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: promptText },
              {
                inlineData: {
                  mimeType,
                  data: base64Image,
                },
              },
            ],
          },
        ],
      }),
    }
  );

  if (!geminiRes.ok) {
    return `AI API call fail hua (HTTP ${geminiRes.status}). Apni AI API Key check karo.`;
  }

  const geminiData = (await geminiRes.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const answer = geminiData.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  return answer || 'Model se koi jawab nahi mila.';
}
