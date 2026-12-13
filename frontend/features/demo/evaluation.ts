// The demo has no live AI: recording still works, and the review panel shows a fixed sample result
// built from the question's own outline, clearly labelled as a sample.
import { evaluationLevelForScore, type DrillEvaluation } from '../practice/drill.ts';

export function demoEvaluation(item: { prompt: string; outline: string; script: string }): DrillEvaluation {
  const points = item.outline.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  const firstSentence = item.script.split(/(?<=。)/u)[0]?.trim();
  const score = 78;
  return {
    transcript: `（デモ用のサンプルです。実際の録音は文字起こししていません）${firstSentence || item.prompt}`,
    score, level: evaluationLevelForScore(score),
    verdict: '（サンプル）最初に答えを言えています。覚え方のヒントを一つ添えると、さらに記憶に残ります。',
    missing_points: points.length > 1 ? [points.at(-1)!.slice(0, 150)] : [],
    fixes: [{ said: '〜だったような気がします。', better: '答えは〜です。' }],
  };
}
