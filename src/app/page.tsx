'use client';

import dynamic from 'next/dynamic';
import React, { useRef, useState, useEffect } from 'react';
import ControlPanel, { AvatarOption, TranslationMode } from '@/components/ControlPanel';
import { AvatarModelHandle, OutfitId } from '@/components/AvatarModel';
import { textToSignSequence, SignStep } from '@/lib/signDictionary';

// react-three-fiber touches window/WebGL on load, so it must be client-only.
const AvatarScene = dynamic(() => import('@/components/AvatarScene'), { ssr: false });

const AVATAR_OPTIONS: AvatarOption[] = [
  { id: 'police', name: 'Officer Model', url: '/models/police.glb' },
  { id: 'readyplayer-me', name: 'Casual Model', url: '/models/readyplayer-me.glb' },
];

const STORAGE_KEYS = {
  apiKey: 'llm_api_key',
  baseUrl: 'llm_base_url',
  model: 'llm_model',
} as const;

export default function Home() {
  const [text, setText] = useState('hello i love you thank you');
  const [steps, setSteps] = useState<SignStep[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [outfit, setOutfit] = useState<OutfitId>('casual');
  const [avatarUrl, setAvatarUrl] = useState(AVATAR_OPTIONS[0].url);
  const [mode, setMode] = useState<TranslationMode>('gemini');
  
  // LLM Config states
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  
  // UI states
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [hasCheckedOnboarding, setHasCheckedOnboarding] = useState(false);

  // Temp settings states for the forms
  const [tempApiKey, setTempApiKey] = useState('');
  const [tempBaseUrl, setTempBaseUrl] = useState('');
  const [tempModel, setTempModel] = useState('');

  const avatarRef = useRef<AvatarModelHandle>(null);

  // 1. Initial hydration and onboarding check
  useEffect(() => {
    const savedKey = localStorage.getItem(STORAGE_KEYS.apiKey) || '';
    const savedUrl = localStorage.getItem(STORAGE_KEYS.baseUrl) || '';
    const savedModel = localStorage.getItem(STORAGE_KEYS.model) || '';

    // Set states
    setApiKey(savedKey);
    setBaseUrl(savedUrl);
    setModel(savedModel);

    setTempApiKey(savedKey);
    setTempBaseUrl(savedUrl);
    setTempModel(savedModel);

    // Check if we need to show onboarding (no key saved and no key in server-side process env)
    // We request the status from our api or check if they are missing. Since env key might exist,
    // we query a quick handshake/check or simply check if env configuration is present.
    // Let's check client-side localstorage. If localstorage is empty, we check if process.env.LLM_API_KEY
    // is set. Since we are in client component, process.env is only populated if prefixed with NEXT_PUBLIC_
    // or if we ask the server. Let's do a quick check: if localstorage doesn't have it, we can check onboarding.
    // To be safe, if localStorage is empty, we check if process.env is empty.
    const isMissingConfig = !savedKey;
    if (isMissingConfig) {
      setShowOnboarding(true);
    }
    setHasCheckedOnboarding(true);
  }, []);

  // Persist configurations
  const saveLLMConfig = (keyVal: string, urlVal: string, modelVal: string) => {
    setApiKey(keyVal);
    setBaseUrl(urlVal);
    setModel(modelVal);

    localStorage.setItem(STORAGE_KEYS.apiKey, keyVal);
    localStorage.setItem(STORAGE_KEYS.baseUrl, urlVal);
    localStorage.setItem(STORAGE_KEYS.model, modelVal);
  };

  const handleModeChange = (m: TranslationMode) => {
    setMode(m);
    setError(null);
    if (m === 'dictionary') {
      setSteps(textToSignSequence(text));
    } else {
      setSteps([]);
    }
  };

  const handleTextChange = (v: string) => {
    setText(v);
    if (mode === 'dictionary') {
      setSteps(textToSignSequence(v));
    }
  };

  const handleSign = async () => {
    setError(null);

    if (mode === 'gemini') {
      if (!text.trim()) return;
      setIsLoading(true);
      setSteps([]);
      console.log(`[SignAvatar] Requesting LLM translation stream for: "${text}"`);
      
      try {
        const response = await fetch('/api/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sentence: text,
            apiKey: apiKey || undefined,
            baseUrl: baseUrl || undefined,
            model: model || undefined,
          })
        });

        if (!response.ok) {
          try {
            const err = await response.json();
            setError(err.error || `Request failed with status ${response.status}`);
          } catch {
            setError(`Request failed with status ${response.status}: ${response.statusText}`);
          }
          setIsLoading(false);
          return;
        }

        setIsLoading(false);
        setIsPlaying(true);
        setActiveIndex(0);

        if (!response.body) throw new Error("No response body");
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let isFirst = true;
        let totalReceivedSteps = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || ''; // Keep the incomplete line in the buffer

          const newSteps: SignStep[] = [];
          for (const line of lines) {
            if (line.trim()) {
              try {
                const parsed = JSON.parse(line);
                if (parsed && typeof parsed.word === 'string' && parsed.customGesture) {
                  newSteps.push(parsed as SignStep);
                } else if (parsed.error) {
                  setError(parsed.error);
                }
              } catch (e) {
                console.error("Failed to parse JSONL line:", line);
              }
            }
          }

          if (newSteps.length > 0) {
            setSteps((prev) => [...prev, ...newSteps]);
            totalReceivedSteps += newSteps.length;

            if (avatarRef.current) {
              if (isFirst) {
                avatarRef.current.playSequence(
                  [...newSteps],
                  (i) => setActiveIndex(i),
                  () => {
                    setIsPlaying(false);
                    setActiveIndex(-1);
                  }
                );
                isFirst = false;
              } else {
                avatarRef.current.enqueueSteps([...newSteps]);
              }
            }
          }
        }
      } catch (err: any) {
        setError(err.message || 'Stream error');
        setIsLoading(false);
        setIsPlaying(false);
      }
    } else {
      const seq = textToSignSequence(text);
      setSteps(seq);
      if (seq.length === 0 || !avatarRef.current) return;
      setIsPlaying(true);
      avatarRef.current.playSequence(
        seq,
        (i) => {
          setActiveIndex(i);
        },
        () => {
          setIsPlaying(false);
          setActiveIndex(-1);
        },
      );
    }
  };

  const handleOutfitChange = (o: OutfitId) => {
    setOutfit(o);
  };

  const textWords = text.replace(/[^a-z0-9'\s]/gi, ' ').split(/\s+/).filter(Boolean);
  const stepsWords = steps.map(s => (s.word ?? '').toLowerCase());
  const isDirty = textWords.join(' ') !== stepsWords.join(' ');
  const displaySteps = (mode === 'gemini' && isDirty)
    ? textWords.map((w): SignStep => ({ word: w, gesture: 'pending', known: false }))
    : steps;

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col antialiased selection:bg-emerald-500/35 selection:text-white">
      {/* Top Navbar */}
      <nav className="border-b border-neutral-900 bg-neutral-950/80 backdrop-blur-md sticky top-0 z-40">
        <div className="mx-auto max-w-7xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-tr from-emerald-500 to-teal-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <span className="font-mono text-xs font-bold text-neutral-950">ES</span>
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-neutral-200">Emirati Sign Language</h1>
              <p className="text-[10px] text-neutral-500 font-medium">3D Avatar Translator</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setTempApiKey(apiKey);
                setTempBaseUrl(baseUrl);
                setTempModel(model);
                setShowSettings(true);
              }}
              className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-2 text-neutral-400 hover:text-neutral-250 hover:bg-neutral-900 transition duration-150 cursor-pointer"
              title="Settings"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Container */}
      <div className="flex-1 mx-auto w-full max-w-7xl px-6 py-8 grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8 items-start">
        
        {/* Left Column: Avatar Scene */}
        <div className="w-full relative rounded-2xl border border-neutral-900 bg-neutral-900/20 overflow-hidden shadow-2xl lg:h-[680px] aspect-[4/5] lg:aspect-auto flex flex-col justify-between group">
          <div className="absolute top-4 left-4 z-10 pointer-events-none">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-950/80 px-3 py-1 text-[10px] font-medium tracking-wide text-neutral-450 border border-neutral-900/60 backdrop-blur-md">
              <span className={`h-1.5 w-1.5 rounded-full ${isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-neutral-600'}`}></span>
              {isPlaying ? 'ACTIVE' : 'READY'}
            </span>
          </div>

          <div className="flex-1 w-full h-full">
            <AvatarScene ref={avatarRef} avatarUrl={avatarUrl} outfit={outfit} />
          </div>

          {/* Bottom attribution overlay */}
          <div className="absolute bottom-4 left-4 z-10 pointer-events-none">
            <p className="text-[10px] text-neutral-500 font-mono">EMIRATI SIGN LANGUAGE ENGINE V1.2</p>
          </div>
        </div>

        {/* Right Column: Console & Controls */}
        <div className="w-full flex flex-col gap-6">
          {error && (
            <div className="rounded-xl border border-red-900/30 bg-red-950/10 p-4 text-xs text-red-400/90 flex gap-3 items-start animate-in fade-in slide-in-from-top-2 duration-200">
              <svg className="h-4.5 w-4.5 text-red-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <div>
                <p className="font-semibold text-red-300">Request Error</p>
                <p className="mt-0.5 leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-neutral-900 bg-neutral-950/40 backdrop-blur-sm p-6 shadow-xl">
            <ControlPanel
              text={text}
              onTextChange={handleTextChange}
              onSign={handleSign}
              isPlaying={isPlaying}
              steps={displaySteps}
              activeIndex={activeIndex}
              mode={mode}
              onModeChange={handleModeChange}
              isLoading={isLoading}
            />
          </div>

          <div className="rounded-2xl border border-neutral-900/50 bg-neutral-950/20 p-5">
            <h3 className="text-xs font-semibold tracking-wide text-neutral-350 mb-2 uppercase font-mono">Translation Guide</h3>
            <p className="text-xs text-neutral-500 leading-relaxed">
              Emirati Sign Language translation maps English text onto specific joint rotations in EMSL coordinates. The system interpolates transitions smoothly without returning to neutral rest pose between connected words for a continuous, fluent presentation.
            </p>
          </div>
        </div>
      </div>

      {/* Onboarding Dialog/Modal (Shown on Launch if config is missing) */}
      {showOnboarding && hasCheckedOnboarding && (
        <div className="fixed inset-0 z-50 bg-neutral-950/90 backdrop-blur-lg flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-850 rounded-2xl p-6 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-8 w-8 rounded-lg bg-emerald-500 flex items-center justify-center">
                <svg className="h-5 w-5 text-neutral-950" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <div>
                <h2 className="text-base font-semibold text-neutral-100">Welcome to EMSL Translator</h2>
                <p className="text-[10px] text-neutral-500 uppercase tracking-wider font-mono">Initial setup required</p>
              </div>
            </div>

            <p className="text-xs text-neutral-450 leading-relaxed mb-5">
              To enable AI-based translation features, please configure your OpenAI-compatible API key and credentials below.
            </p>

            <div className="flex flex-col gap-4">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.1em] text-neutral-500 mb-1.5">Base URL</label>
                <input
                  type="text"
                  value={tempBaseUrl}
                  onChange={(e) => setTempBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-emerald-500/50 transition-colors font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.1em] text-neutral-500 mb-1.5">API Key</label>
                <input
                  type="password"
                  value={tempApiKey}
                  onChange={(e) => setTempApiKey(e.target.value)}
                  placeholder="Enter API key (starts with sk-)..."
                  className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-emerald-500/50 transition-colors"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.1em] text-neutral-500 mb-1.5">Model</label>
                <input
                  type="text"
                  value={tempModel}
                  onChange={(e) => setTempModel(e.target.value)}
                  placeholder="gpt-4o-mini, nvidia/nemotron-3..."
                  className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-emerald-500/50 transition-colors font-mono"
                />
              </div>

              <div className="flex gap-3 mt-2">
                <button
                  onClick={() => {
                    // Bypass onboarding to dictionary mode only
                    setShowOnboarding(false);
                    setMode('dictionary');
                  }}
                  className="flex-1 py-2.5 rounded-lg border border-neutral-800 hover:bg-neutral-800/40 text-xs font-semibold text-neutral-450 hover:text-neutral-250 transition cursor-pointer"
                >
                  Local Mode Only
                </button>
                <button
                  onClick={() => {
                    saveLLMConfig(tempApiKey, tempBaseUrl, tempModel);
                    setShowOnboarding(false);
                  }}
                  className="flex-1 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-450 active:bg-emerald-600 text-xs font-bold text-neutral-950 transition cursor-pointer shadow-lg shadow-emerald-500/10"
                >
                  Unlock AI Translation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal Dialog */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-850 rounded-2xl p-6 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between mb-4 border-b border-neutral-800/50 pb-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-neutral-200">LLM Provider settings</h3>
              </div>
              <button
                onClick={() => setShowSettings(false)}
                className="text-neutral-500 hover:text-neutral-300 transition duration-150 cursor-pointer"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.1em] text-neutral-500 mb-1.5">Base URL</label>
                <input
                  type="text"
                  value={tempBaseUrl}
                  onChange={(e) => setTempBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-emerald-500/50 transition-colors font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.1em] text-neutral-500 mb-1.5">API Key</label>
                <input
                  type="password"
                  value={tempApiKey}
                  onChange={(e) => setTempApiKey(e.target.value)}
                  placeholder={apiKey ? "••••••••••••••••••••••••" : "Enter API key..."}
                  className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-emerald-500/50 transition-colors"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.1em] text-neutral-500 mb-1.5">Model</label>
                <input
                  type="text"
                  value={tempModel}
                  onChange={(e) => setTempModel(e.target.value)}
                  placeholder="gpt-4o-mini, nvidia/nemotron-3..."
                  className="w-full rounded-lg bg-neutral-950 border border-neutral-800 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-emerald-500/50 transition-colors font-mono"
                />
              </div>

              <div className="flex gap-3 mt-3 border-t border-neutral-800/50 pt-4">
                <button
                  onClick={() => setShowSettings(false)}
                  className="flex-1 py-2 rounded-lg border border-neutral-800 hover:bg-neutral-800/40 text-xs font-semibold text-neutral-400 hover:text-neutral-250 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    saveLLMConfig(tempApiKey, tempBaseUrl, tempModel);
                    setShowSettings(false);
                  }}
                  className="flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-450 active:bg-emerald-600 text-xs font-bold text-neutral-950 transition cursor-pointer shadow-lg shadow-emerald-500/10"
                >
                  Save Settings
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
