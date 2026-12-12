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
    verdict: '（サンプル）結論から話せています。具体的な数字を一つ加えると、さらに説得力が増します。',
    missing_points: points.length > 1 ? [points.at(-1)!.slice(0, 150)] : [],
    fixes: [{ said: '〜という感じで頑張りました。', better: '〜に取り組み、その結果〜を達成しました。' }],
  };
}
