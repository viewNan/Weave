import assert from 'node:assert/strict';
import test from 'node:test';
import { translate } from '../shared/i18n/messages.ts';
import { categoryWeights, durationMessage, pickActivityType, pickStudyItem, randomInt, randomRound, roundRemainingSeconds, type StudyItem } from '../features/study/domain.ts';
const activity=(id:string,title:string,type:StudyItem['type'],minutes:number,enabled=true):StudyItem=>({id,title,type,plannedDurationMinutes:minutes,completedSeconds:0,remainingSeconds:minutes*60,enabled,sortOrder:0,createdAt:'',updatedAt:''});
const items:StudyItem[]=[activity('a','日语','study',30),activity('b','网络','work',45),activity('c','散步','relax',10),activity('d','停用','study',30,false)];
test('activity random excludes disabled items and immediate previous item',()=>{assert.equal(pickStudyItem(items,'a',()=>0,'study').id,'a');assert.equal(pickStudyItem([items[0]],'a',()=>.9).id,'a');assert.equal(randomInt(25,50,()=>0),25);assert.equal(randomInt(25,50,()=>.999),50);});
test('fatigue and consecutive load increase relax weight without exceeding cap',()=>{const normal=categoryWeights(items,{fatigueLevel:0,consecutiveLoadCount:0,recentCompletedActivityId:null,recentCompletedActivityType:null,updatedAt:''}),tired=categoryWeights(items,{fatigueLevel:2,consecutiveLoadCount:3,recentCompletedActivityId:null,recentCompletedActivityType:null,updatedAt:''});assert.equal(normal.relax,20);assert.equal(tired.relax,60);assert.equal(pickActivityType(items,{fatigueLevel:2,consecutiveLoadCount:0,recentCompletedActivityId:null,recentCompletedActivityType:null,updatedAt:''},()=>.99),'relax');});
test('draw caps a round at today’s remaining budget',()=>{const only=[{...activity('a','日语','study',30),remainingSeconds:8*60}];assert.equal(randomRound(only,{focusMinMinutes:25,focusMaxMinutes:50,breakMinMinutes:5,breakMaxMinutes:12}).focusMinutes,8);});
test('draw uses the configured random time range before applying the daily cap',()=>{const only=[activity('a','日语','study',60)],settings={focusMinMinutes:25,focusMaxMinutes:50,breakMinMinutes:5,breakMaxMinutes:12};assert.equal(randomRound(only,settings,null,()=>0).focusMinutes,25);assert.equal(randomRound(only,settings,null,()=>.999).focusMinutes,50);});
test('paused countdown keeps its saved remaining time',()=>{const round={status:'paused' as const,pausedRemainingSeconds:125,focusEndsAt:null,breakEndsAt:null};assert.equal(roundRemainingSeconds(round,Date.now()),125);assert.equal(roundRemainingSeconds(round,Date.now()+60_000),125);});

test('activity times read naturally in each language', () => {
  const show = (language: 'en' | 'zh-CN' | 'ja') => [0, 20, 45, 60, 90, 180].map(minutes => translate(language, ...durationMessage(minutes * 60)));
  assert.deepEqual(show('ja'), ['0分', '20分', '45分', '1時間', '1時間30分', '3時間']);
  assert.deepEqual(show('en'), ['0 min', '20 min', '45 min', '1h', '1h 30m', '3h']);
  assert.equal(show('zh-CN')[4], '1小时30分钟');
});
