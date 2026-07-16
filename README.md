# Emirati Sign Language (EMSL) 3D Avatar Translator

A professional, high-fidelity 3D avatar translation engine that translates English text into Emirati Sign Language (EMSL) coordinates. Powered by Next.js, React Three Fiber, Three.js, and any OpenAI-compatible LLM endpoint (such as OpenRouter, OpenAI, Groq, or Ollama).

## Features

- **Fluent Co-articulation**: Signing movements flow continuously between words at a natural speed (1.2–1.8 seconds per sign) without returning the hands to the sides/idle pose between signs.
- **Provider-Agnostic LLM Engine**: Can be configured with any OpenAI-compatible endpoint. Easily use OpenRouter, OpenAI, Groq, Together, Ollama, etc.
- **Classy Premium UI**: Modern glassmorphic interface built with tailwind CSS, complete with interactive onboarding and configuration panels.
- **Fuzzy Rig-Detection**: Robust bone mapping engine that automatically detects Mixamo or standard humanoid skeleton configurations.

## Getting Started

### 1. Installation

Install project dependencies:

```bash
npm install
```

### 2. Configure Environment

Create or edit your `.env.local` file in the root directory:

```env
# LLM Provider Config (Optional: can be configured directly from the UI instead)
LLM_API_KEY=your-api-key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```

### 3. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the application.

## Configuration & Onboarding

- **Initial Setup**: On launch, if no API key is detected in environment variables or your browser's local storage, a premium configuration overlay will help you set up your provider's credentials (API Key, Base URL, and Model).
- **Settings Panel**: Click the settings icon in the top right navbar to update your LLM credentials, change models, or switch endpoints at any time.

## Project Structure

```
src/
  app/
    page.tsx             — Main UI shell, handles onboarding and settings configuration
    actions.ts           — Server-side LLM translation fallback action
    api/
      sign/
        route.ts         — NDJSON streaming translation API route (provider-agnostic)
  components/
    AvatarScene.tsx      — 3D Canvas, lighting, camera controls
    AvatarModel.tsx      — Drives the animation mixer and plays sequence queues
    ControlPanel.tsx     — Sign console, text input, karaoke active word transcript
  lib/
    llm.ts               — Unified client factory and config resolution engine
    prompt.ts            — System instructions and EMSL co-articulation timing prompt
    rig.ts               — Humanoid rig bone-mapping engine
    gestures.ts          — Procedural keyframe track generator
    signDictionary.ts    — Local tokenizer and backup dictionary
```

## How EMSL Co-articulation Works

In natural human sign language, the hands remain in the active signing space between words instead of dropping back down to rest. The system prompts the LLM to structure animation tracks with these properties:
- **First Word**: Starts at `idle` (rest) and ends at the sign's active pose.
- **Middle Words**: Starts directly in the active sign's starting pose and ends in the sign's final pose. No return to idle.
- **Last Word**: Starts in the active sign's starting pose and returns back to the `idle` pose at the end of the gesture.

Three.js `AnimationMixer` interpolates these animations using quick crossfades to execute continuous, fluent, and highly realistic sign transitions.
