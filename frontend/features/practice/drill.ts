export const countdownPresets = ['off', '5+30', '5+60'] as const;
export const speedPresets = [1, 1.2, 1.35] as const;
export type DrillPreferences = { auto: boolean; aiReview: boolean; blind: boolean; oneShot: boolean; rate: typeof speedPresets[number]; preset: typeof countdownPresets[number] };
export const defaultDrillPreferences: DrillPreferences = { auto: false, aiReview: false, blind: false, oneShot: false, rate: 1, preset: '5+30' };

export function parseDrillPreferences(source: string | null): DrillPreferences {
  try {
    const value = JSON.parse(source ?? '{}');
    return { auto: value?.auto === true, aiReview: value?.aiReview === true, blind: value?.blind === true, oneShot: value?.oneShot === true,
      rate: speedPresets.includes(value?.rate) ? value.rate : 1,
      preset: countdownPresets.includes(value?.preset) ? value.preset : defaultDrillPreferences.preset };
  } catch { return { ...defaultDrillPreferences }; }
}
export function serializeDrillPreferences(value: DrillPreferences): string {
  return JSON.stringify(parseDrillPreferences(JSON.stringify(value)));
}

export function pickJapaneseVoice<T extends Pick<SpeechSynthesisVoice, 'lang' | 'name' | 'default' | 'localService'>>(voices: readonly T[]): T | undefined {
  const score = (voice: T) => Number(/premium|enhanced|natural|neural|siri|google/iu.test(voice.name)) * 4 + Number(voice.default) * 2 + Number(voice.localService);
  return voices.filter(voice => /^ja[-_]JP$/iu.test(voice.lang)).sort((a, b) => score(b) - score(a))[0];
}

/** Keep sentences intact; split long ones at the comma nearest 90 characters. */
export function chunkJapanese(text: string): string[] {
  return (text.match(/[^。？！?!\r\n]+[。？！?!]?|[。？！?!]/gu) ?? []).flatMap(sentence => {
    let characters = Array.from(sentence.trim());
    const chunks: string[] = [];
    while (characters.length > 90) {
      const commas = characters.flatMap((character, index) => character === '、' && index < characters.length - 1 ? [index + 1] : []);
      const end = commas.reduce((nearest, position) => Math.abs(position - 90) < Math.abs(nearest - 90) ? position : nearest, commas[0] ?? 90);
      chunks.push(characters.slice(0, end).join(''));
      characters = characters.slice(end);
    }
    if (characters.length) chunks.push(characters.join(''));
    return chunks;
  });
}
/** Conservative watchdog, per chunk; onend normally advances sooner. */
export function estimateTtsDuration(text: string, rate: number): number {
  const characters = Array.from(text.replace(/\s/gu, '')).length;
  return characters ? Math.ceil(characters / (5 * (Number.isFinite(rate) && rate > 0 ? rate : 1)) * 1000) + 1500 : 0;
}

export type Countdown = { phase: 'idle' | 'prep' | 'speak' | 'done'; preset: DrillPreferences['preset']; deadline: number };
export const resetCountdown = (): Countdown => ({ phase: 'idle', preset: 'off', deadline: 0 });
const speakMs = (preset: Countdown['preset']) => preset === '5+60' ? 60_000 : 30_000;
export function startCountdown(preset: Countdown['preset'], now = Date.now()): Countdown {
  return preset === 'off' ? resetCountdown() : { phase: 'prep', preset, deadline: now + 5000 };
}
export function advanceCountdown(state: Countdown, now = Date.now()): Countdown {
  if (state.phase === 'prep' && now >= state.deadline)
    return advanceCountdown({ ...state, phase: 'speak', deadline: state.deadline + speakMs(state.preset) }, now);
  if (state.phase === 'speak' && now >= state.deadline) return { ...state, phase: 'done', deadline: 0 };
  return state;
}
export function skipCountdown(state: Countdown, now = Date.now()): Countdown {
  const current = advanceCountdown(state, now);
  return current.phase === 'prep' ? { ...current, phase: 'speak', deadline: now + speakMs(current.preset) }
    : current.phase === 'speak' ? { ...current, phase: 'done', deadline: 0 } : current;
}
export function remainingMs(state: Countdown, now = Date.now()): number {
  const current = advanceCountdown(state, now);
  return current.phase === 'prep' || current.phase === 'speak' ? Math.max(0, current.deadline - now) : 0;
}
export function finalSecondsWarning(state: Countdown, now = Date.now()): boolean {
  const remaining = remainingMs(state, now);
  return remaining > 0 && remaining <= 5000;
}

export function formatDuration(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function roundTimingStats(elapsedSeconds: number, ratedCount: number) {
  const totalSeconds = Number.isFinite(elapsedSeconds) ? Math.max(0, Math.round(elapsedSeconds)) : 0;
  return { totalSeconds, averageSeconds: Number.isFinite(ratedCount) && ratedCount > 0 ? Math.round(totalSeconds / ratedCount) : null };
}

export type DrillEvaluationLevel = 'green' | 'yellow' | 'red';
export type DrillEvaluationFix = { said: string; better: string };
export type DrillEvaluation = {
  transcript: string; score: number; level: DrillEvaluationLevel; verdict: string;
  missing_points: string[]; fixes: DrillEvaluationFix[];
};
export function evaluationLevelForScore(score: number): DrillEvaluationLevel {
  return score >= 80 ? 'green' : score >= 60 ? 'yellow' : 'red';
}
