import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceCountdown, chunkJapanese, defaultDrillPreferences, estimateTtsDuration, finalSecondsWarning, formatDuration, roundTimingStats, parseDrillPreferences, pickJapaneseVoice, remainingMs, resetCountdown, serializeDrillPreferences, skipCountdown, startCountdown } from '../features/practice/drill.ts';
import { messages, translate } from '../shared/i18n/messages.ts';

test('Japanese chunks retain punctuation, split newlines and bound long utterances', () => {
  assert.deepEqual(chunkJapanese(''), []);
  assert.deepEqual(chunkJapanese(' \n\r\n '), []);
  assert.deepEqual(chunkJapanese('短い文'), ['短い文']);
  assert.deepEqual(chunkJapanese('はい。なぜ？本当！次?\n確認!\r\n最後\n以上'), ['はい。', 'なぜ？', '本当！', '次?', '確認!', '最後', '以上']);
  const source = 'あ'.repeat(200) + '。';
  const chunks = chunkJapanese(source);
  assert.equal(chunks.join(''), source);
  assert.ok(chunks.every(chunk => Array.from(chunk).length <= 90));
  assert.equal(chunkJapanese('𠮷'.repeat(90)).join(''), '𠮷'.repeat(90));
});

test('countdown uses absolute Date.now deadlines through both phases, even after delayed ticks', () => {
  const originalNow = Date.now;
  let now = 1000;
  Date.now = () => now;
  try {
    assert.equal(resetCountdown().phase, 'idle');
    const prep = startCountdown('5+30');
    assert.equal(prep.phase, 'prep');
    assert.equal(remainingMs(prep), 5000);
    now = 2345;
    assert.equal(remainingMs(prep), 3655);
    assert.equal(finalSecondsWarning(prep), true);
    now = 6000;
    const speak = advanceCountdown(prep);
    assert.equal(speak.phase, 'speak');
    assert.equal(remainingMs(speak), 30_000);
    assert.equal(finalSecondsWarning(speak), false);
    now = 31_000;
    assert.equal(finalSecondsWarning(speak), true);
    now = 36_000;
    assert.equal(advanceCountdown(speak).phase, 'done');
    assert.equal(advanceCountdown(prep).phase, 'done');
    assert.equal(remainingMs(speak), 0);
    assert.equal(finalSecondsWarning(speak), false);
    assert.equal(advanceCountdown(startCountdown('5+60', 0), 64_000).phase, 'speak');
    assert.equal(advanceCountdown(startCountdown('5+60', 0), 65_000).phase, 'done');
  } finally { Date.now = originalNow; }
});

test('skip, cancel/reset and off preset', () => {
  const prep = startCountdown('5+60', 1000);
  const speak = skipCountdown(prep, 2000);
  assert.deepEqual(speak, { phase: 'speak', preset: '5+60', deadline: 62_000 });
  assert.equal(skipCountdown(speak, 3000).phase, 'done');
  assert.deepEqual(skipCountdown(resetCountdown()), resetCountdown());
  assert.deepEqual(startCountdown('off'), resetCountdown());
  assert.deepEqual(advanceCountdown(resetCountdown(), 1e10), resetCountdown());
  assert.equal(remainingMs(resetCountdown()), 0);
  assert.equal(finalSecondsWarning(resetCountdown()), false);
  assert.equal(skipCountdown(prep, 7000).phase, 'done');
});

test('TTS watchdog scales with Japanese character count and rate', () => {
  assert.equal(estimateTtsDuration('', 1), 0);
  assert.equal(estimateTtsDuration(' \n', 1), 0);
  assert.equal(estimateTtsDuration('あ'.repeat(40), 1), 9500);
  assert.ok(estimateTtsDuration('あ'.repeat(40), 1.35) < 9500);
  assert.equal(estimateTtsDuration('𠮷', 0), 1700);
  assert.equal(estimateTtsDuration('あ', NaN), 1700);
});

test('drill preferences parse missing, corrupt, partial and out-of-range values safely', () => {
  assert.equal(defaultDrillPreferences.auto, false);
  assert.equal(defaultDrillPreferences.aiReview, false);
  assert.equal(parseDrillPreferences('{"aiReview":true}').aiReview, true);
  assert.equal(parseDrillPreferences('{"aiReview":"true"}').aiReview, false);
  assert.deepEqual(parseDrillPreferences('{"auto":true}'), { ...defaultDrillPreferences, auto: true });
  assert.equal(defaultDrillPreferences.preset, '5+30');
  for (const source of [null, '', '{bad', 'null', '42', '[]', '{}']) assert.deepEqual(parseDrillPreferences(source), defaultDrillPreferences);
  assert.deepEqual(parseDrillPreferences('{"blind":true}'), { ...defaultDrillPreferences, blind: true });
  assert.deepEqual(parseDrillPreferences('{"auto":"true","blind":"true","oneShot":1,"rate":2,"preset":"5+90"}'), defaultDrillPreferences);
  for (const auto of [false, true]) for (const rate of [1, 1.2, 1.35] as const) for (const preset of ['off', '5+30', '5+60'] as const) {
    const preferences = { auto, aiReview: true, blind: true, oneShot: true, rate, preset };
    assert.deepEqual(parseDrillPreferences(serializeDrillPreferences(preferences)), preferences);
    assert.deepEqual(Object.keys(JSON.parse(serializeDrillPreferences(preferences))), ['auto', 'aiReview', 'blind', 'oneShot', 'rate', 'preset']);
  }
});

test('drill copy uses the supported Chinese and English UI languages', () => {
  for (const zh of ['自动', '自动快反', '暂停', '快反', '盲听', '只听一遍', '录音', '倒计时', '5s+30s']) {
    assert.ok(messages[zh], zh);
    assert.equal(translate('zh-CN', zh), zh);
    assert.equal(translate('en', zh), messages[zh]);
  }
});

test('guide example stays intact instead of splitting Japanese words at 40 characters', () => {
  const sentence = '先ほど、チーム内で意見が分かれた際には丁寧な対話を重視するとお話しされましたが、納期が迫り、全員の合意を得る時間がない場合には、何を基準に優先順位を決めますか。';
  assert.ok(Array.from(sentence).length >= 80 && Array.from(sentence).length <= 90);
  assert.deepEqual(chunkJapanese(sentence), [sentence]);
});

test('long sentences split at the comma nearest 90, falling back only without commas', () => {
  const first = 'あ'.repeat(70) + '、', second = 'い'.repeat(25) + '、', last = 'う'.repeat(30) + '。';
  assert.deepEqual(chunkJapanese(first + second + last), [first + second, last]);
  assert.deepEqual(chunkJapanese('あ'.repeat(85) + '、' + 'い'.repeat(40) + '。'), ['あ'.repeat(85) + '、', 'い'.repeat(40) + '。']);
  assert.deepEqual(chunkJapanese('𠮷'.repeat(200) + '。'), ['𠮷'.repeat(90), '𠮷'.repeat(90), '𠮷'.repeat(20) + '。']);
  assert.deepEqual(chunkJapanese('あ'.repeat(90)), ['あ'.repeat(90)]);
});

test('Japanese voice selection ranks quality, default and local voices with stable ties', () => {
  const basic = { lang: 'ja-JP', name: 'Basic', default: false, localService: false };
  const local = { ...basic, localService: true };
  const preferred = { ...basic, default: true };
  const natural = { ...basic, name: 'Natural' };
  assert.equal(pickJapaneseVoice([]), undefined);
  assert.equal(pickJapaneseVoice([{ ...natural, lang: 'en-US' }, { ...basic, lang: 'ja' }, { ...basic, lang: 'ja-CN' }]), undefined);
  assert.equal(pickJapaneseVoice([basic, local]), local);
  assert.equal(pickJapaneseVoice([local, preferred]), preferred);
  for (const name of ['Premium', 'Enhanced', 'Natural', 'Neural', 'Siri', 'Google']) {
    const quality = { ...natural, name };
    assert.equal(pickJapaneseVoice([{ ...preferred, localService: true }, quality]), quality);
  }
  assert.equal(pickJapaneseVoice([natural, { ...natural, default: true }])?.default, true);
  const naturalLocal = { ...natural, localService: true };
  assert.equal(pickJapaneseVoice([natural, naturalLocal]), naturalLocal);
  for (const lang of ['ja-JP', 'ja_JP', 'JA-jp']) assert.equal(pickJapaneseVoice([{ ...basic, lang }])?.lang, lang);
  const tied = { ...natural };
  const voices = Object.freeze([basic, natural, tied]);
  assert.equal(pickJapaneseVoice(voices), natural);
  assert.deepEqual(voices, [basic, natural, tied]);
});

test('duration formatting clamps invalid values and formats minutes and whole seconds', () => {
  for (const value of [-3, NaN, Infinity, -Infinity, 0]) assert.equal(formatDuration(value), '0:00');
  assert.equal(formatDuration(5), '0:05');
  assert.equal(formatDuration(72.9), '1:12');
  assert.equal(formatDuration(3600), '60:00');
});

test('round timing returns safe rounded totals and averages only for rated questions', () => {
  assert.deepEqual(roundTimingStats(72.4, 3), { totalSeconds: 72, averageSeconds: 24 });
  assert.deepEqual(roundTimingStats(5.6, 2), { totalSeconds: 6, averageSeconds: 3 });
  for (const value of [-10, NaN, Infinity]) assert.deepEqual(roundTimingStats(value, 2), { totalSeconds: 0, averageSeconds: 0 });
  for (const count of [0, -1, NaN, Infinity]) assert.deepEqual(roundTimingStats(72, count), { totalSeconds: 72, averageSeconds: null });
});
