'use client';

import React from 'react';
import { SignStep } from '@/lib/signDictionary';

export type TranslationMode = 'dictionary' | 'gemini';

interface ControlPanelProps {
  text: string;
  onTextChange: (v: string) => void;
  onSign: () => void;
  isPlaying: boolean;
  steps: SignStep[];
  activeIndex: number;
  mode: TranslationMode;
  onModeChange: (m: TranslationMode) => void;
  isLoading: boolean;
}

export default function ControlPanel({
  text,
  onTextChange,
  onSign,
  isPlaying,
  steps,
  activeIndex,
  mode,
  onModeChange,
  isLoading,
}: ControlPanelProps) {
  return (
    <div className="flex flex-col gap-6">
      {/* Translation Mode selector */}
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-500 mb-2">Translation Mode</p>
        <div className="grid grid-cols-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-1">
          <button
            onClick={() => onModeChange('dictionary')}
            className={[
              'rounded-md py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer text-center',
              mode === 'dictionary'
                ? 'bg-neutral-800 text-neutral-100 shadow-sm border border-neutral-700/50'
                : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900/30'
            ].join(' ')}
          >
            Local Dictionary
          </button>
          <button
            onClick={() => onModeChange('gemini')}
            className={[
              'rounded-md py-2.5 text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer flex items-center justify-center gap-2',
              mode === 'gemini'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm'
                : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900/30'
            ].join(' ')}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            AI Translate
          </button>
        </div>
      </div>

      {/* Input console */}
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-500 mb-2">
          Translate English to Emirati Sign Language
        </p>
        <div className="flex gap-2.5">
          <input
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onSign()}
            placeholder={mode === 'gemini' ? "Type any sentence to translate..." : "Type words (hello, i, love, you, thank)..."}
            className="flex-1 rounded-lg bg-neutral-950/80 border border-neutral-800 px-4 py-3 text-sm text-neutral-100 placeholder:text-neutral-600 outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all font-sans"
          />
          <button
            onClick={onSign}
            disabled={isPlaying || isLoading || !text.trim()}
            className="rounded-lg bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 px-6 py-3 text-sm font-semibold text-neutral-950 transition-all duration-200 disabled:opacity-40 disabled:hover:bg-emerald-500 flex items-center gap-2 cursor-pointer shadow-md shadow-emerald-500/10"
          >
            {isLoading ? (
              <>
                <svg className="animate-spin h-4 w-4 text-neutral-950" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Translating…</span>
              </>
            ) : isPlaying ? (
              'Signing…'
            ) : (
              'Sign'
            )}
          </button>
        </div>
      </div>

      {/* Karaoke word indicators */}
      <div className="min-h-[3rem] border border-neutral-800/40 bg-neutral-950/20 rounded-lg p-3">
        {steps.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {steps.map((step, i) => (
              <span
                key={`${step.word}-${i}`}
                className={[
                  'rounded-md px-2.5 py-1 text-xs font-mono transition-all duration-200 border',
                  i === activeIndex && isPlaying
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-semibold shadow-sm'
                    : step.known
                    ? 'bg-neutral-900/60 text-neutral-300 border-neutral-800/80'
                    : 'bg-neutral-950/40 text-neutral-600 border-dashed border-neutral-800',
                ].join(' ')}
                title={step.known ? undefined : 'no sign mapped — shown as a shrug placeholder'}
              >
                {step.word}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-neutral-600 italic text-center py-1">Translation sequence steps will appear here.</p>
        )}
      </div>
    </div>
  );
}
