'use server';

import { SignStep } from '@/lib/signDictionary';
import { systemInstructionText } from '@/lib/prompt';
import { createClient, resolveConfig, LLMConfig } from '@/lib/llm';

export async function translateWithGeminiAction(
  sentence: string,
  llmConfig?: LLMConfig
): Promise<{ success: boolean; steps?: SignStep[]; error?: string }> {
  const config = resolveConfig(llmConfig);

  if (!config.apiKey) {
    return {
      success: false,
      error: 'API key not found. Set LLM_API_KEY in your env or enter it in the Control Panel.'
    };
  }

  try {
    const { client, model } = createClient(llmConfig);

    const result = await client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemInstructionText },
        { role: 'user', content: `Translate the following English sentence: "${sentence}"` }
      ],
      response_format: { type: 'json_object' },
    });

    const text = result.choices[0]?.message?.content;
    if (!text) {
      return { success: false, error: 'No response from LLM.' };
    }

    const data = JSON.parse(text);

    if (data && Array.isArray(data.steps)) {
      return { success: true, steps: data.steps };
    }

    return { success: false, error: 'Failed to parse translation response.' };
  } catch (error: any) {
    console.error('[translateAction] Error:', error);
    return { success: false, error: error?.message || 'Unknown error from LLM provider.' };
  }
}
