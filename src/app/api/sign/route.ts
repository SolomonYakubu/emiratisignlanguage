import { createClient, resolveConfig } from '@/lib/llm';
import { systemInstructionText } from '@/lib/prompt';

// Stream timeout — if no chunk arrives in 30s, abort
const STREAM_TIMEOUT_MS = 30_000;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { sentence, apiKey, baseUrl, model } = body;

    const config = resolveConfig({ apiKey, baseUrl, model });

    if (!config.apiKey) {
      return new Response(
        JSON.stringify({ error: 'API key not found. Set LLM_API_KEY in your env or enter it in the Control Panel.' }),
        { status: 400 }
      );
    }

    const { client, model: resolvedModel } = createClient({ apiKey, baseUrl, model });

    console.log(`[API/Sign] Calling model="${resolvedModel}" via baseUrl="${config.baseUrl}"`);

    const stream = await client.chat.completions.create({
      model: resolvedModel,
      stream: true,
      messages: [
        { role: 'system', content: systemInstructionText },
        { role: 'user', content: `Translate the following English sentence: "${sentence}"` }
      ],
      response_format: { type: 'json_object' },
    });

    const readableStream = new ReadableStream({
      async start(controller) {
        let buffer = '';
        let extractedCount = 0;
        let lastChunkTime = Date.now();
        let timedOut = false;

        // Watchdog: check every 5s if we've stalled
        const watchdog = setInterval(() => {
          if (Date.now() - lastChunkTime > STREAM_TIMEOUT_MS) {
            timedOut = true;
            clearInterval(watchdog);
            const errMsg = JSON.stringify({ error: 'Stream timed out — no data received from the provider.' });
            controller.enqueue(new TextEncoder().encode(errMsg + '\n'));
            controller.close();
          }
        }, 5_000);

        try {
          for await (const chunk of stream) {
            if (timedOut) break;
            lastChunkTime = Date.now();

            const delta = chunk.choices[0]?.delta?.content;
            if (!delta) continue;

            buffer += delta;

            // Parse out complete step objects from the streaming JSON
            const parseStartIndex = buffer.indexOf('[');
            if (parseStartIndex !== -1) {
              let depth = 0;
              let inString = false;
              let isEscape = false;
              let objStart = -1;

              const currentObjects = [];

              for (let i = parseStartIndex + 1; i < buffer.length; i++) {
                const char = buffer[i];
                if (inString) {
                  if (isEscape) isEscape = false;
                  else if (char === '\\') isEscape = true;
                  else if (char === '"') inString = false;
                } else {
                  if (char === '"') inString = true;
                  else if (char === '{') {
                    if (depth === 0) objStart = i;
                    depth++;
                  } else if (char === '}') {
                    depth--;
                    if (depth === 0 && objStart !== -1) {
                      const str = buffer.substring(objStart, i + 1);
                      try {
                        currentObjects.push(JSON.parse(str));
                      } catch (e) {
                        // incomplete object, wait for more data
                      }
                    }
                  }
                }
              }

              // Emit only newly completed objects
              while (extractedCount < currentObjects.length) {
                const newObj = currentObjects[extractedCount];
                const jsonl = JSON.stringify(newObj) + '\n';
                controller.enqueue(new TextEncoder().encode(jsonl));
                extractedCount++;
              }
            }
          }
        } catch (streamErr: any) {
          console.error('[API/Sign] Stream error:', streamErr);
          const errMsg = JSON.stringify({ error: streamErr?.message || 'Stream failed mid-flight.' });
          controller.enqueue(new TextEncoder().encode(errMsg + '\n'));
        } finally {
          clearInterval(watchdog);
          if (!timedOut) controller.close();
        }

        // If we got zero objects, the model probably returned bad JSON
        if (extractedCount === 0 && buffer.trim().length > 0) {
          console.error('[API/Sign] Could not extract any step objects. Raw buffer:', buffer.slice(0, 500));
        }
      }
    });

    return new Response(readableStream, {
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-cache',
      }
    });
  } catch (error: any) {
    console.error('[API/Sign] Error:', error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Unknown error from LLM provider.' }),
      { status: 500 }
    );
  }
}
