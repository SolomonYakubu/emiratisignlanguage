import { GestureName } from './gestures';

/**
 * Word -> gesture lookup.
 *
 * Maps English words/glosses to the procedurally-generated ASL gestures in
 * gestures.ts.  The tokenizer also handles common multi-word phrases like
 * "I love you" -> ily and "thank you" -> thanks so the avatar performs the
 * linguistically correct compound sign instead of three unrelated gestures.
 */

export const SIGN_DICTIONARY: Record<string, GestureName> = {
  // ---- Greetings ----
  hi: 'wave-hello',
  hello: 'wave-hello',
  hey: 'wave-hello',
  greetings: 'wave-hello',

  // ---- Pointing / pronoun ----
  you: 'point-forward',
  your: 'point-forward',
  yours: 'point-forward',
  there: 'point-forward',

  i: 'point-self',
  me: 'point-self',
  my: 'point-self',
  mine: 'point-self',
  myself: 'point-self',

  // ---- Affirmation ----
  yes: 'nod-yes',
  yeah: 'nod-yes',
  yea: 'nod-yes',
  ok: 'nod-yes',
  okay: 'nod-yes',
  agree: 'nod-yes',

  // ---- Negation ----
  no: 'shake-no',
  nope: 'shake-no',
  nah: 'shake-no',
  disagree: 'shake-no',

  // ---- Politeness / requests ----
  help: 'raise-both-help',
  please: 'raise-both-help',

  thanks: 'offer-forward-thanks',
  thank: 'offer-forward-thanks',
  gracias: 'offer-forward-thanks',
  merci: 'offer-forward-thanks',

  // ---- Emotion ----
  love: 'cross-chest-love',
  like: 'cross-chest-love',
  adore: 'cross-chest-love',

  // ---- Compound ----
  ily: 'ily',
};

export interface CustomGestureKeyframe {
  time: number;
  spine1?: [number, number, number];
  neck?: [number, number, number];
  head?: [number, number, number];
  leftUpperArm?: [number, number, number];
  leftLowerArm?: [number, number, number];
  leftHand?: [number, number, number];
  rightUpperArm?: [number, number, number];
  rightLowerArm?: [number, number, number];
  rightHand?: [number, number, number];
  leftFingers?: [number, number, number, number, number];
  rightFingers?: [number, number, number, number, number];
}

export interface CustomGesture {
  duration: number;
  keyframes: CustomGestureKeyframe[];
}

export interface SignStep {
  word: string;
  gesture: GestureName | string;
  known: boolean;
  customGesture?: CustomGesture;
}

/**
 * Tokenizes input text and maps each token to a gesture.
 * Multi-word phrases (e.g. "I love you", "thank you") are collapsed into a
 * single token before lookup so the correct compound gesture is used.
 */
export function textToSignSequence(input: string): SignStep[] {
  const normalized = input.toLowerCase().trim();

  if (!normalized) return [];

  const processed = normalized
    .replace(/\bi\s+love\s+you\b/g, 'ily')
    .replace(/\bi\s+love\b/g, 'love')
    .replace(/\blove\s+you\b/g, 'love')
    .replace(/\bthank\s+you\b/g, 'thanks')
    .replace(/\bthank\s+u\b/g, 'thanks')
    .replace(/\bthx\b/g, 'thanks')
    .replace(/\bty\b/g, 'thanks')
    .replace(/\bwhat\s+is\b/g, 'what')
    .replace(/\bwhats\b/g, 'what')
    .replace(/\bdont\b/g, 'no')
    .replace(/\bdo\s+not\b/g, 'no')
    .replace(/\bcannot\b/g, 'no')
    .replace(/\bcan\s+not\b/g, 'no');

  const tokens = processed
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  return tokens.map((token) => {
    const displayWord =
      token === 'ily' ? 'I love you' :
      token === 'thanks' ? 'Thank you' :
      token;

    const gesture = SIGN_DICTIONARY[token];
    return gesture
      ? { word: displayWord, gesture, known: true }
      : { word: displayWord, gesture: 'shrug-unknown' as GestureName, known: false };
  });
}