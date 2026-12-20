import {expect,test} from 'vitest';
import { DirectorPlayer } from '../src/director/DirectorPlayer';
import { CHAPTER_SCRIPTS, evaluateDirectorAt } from '../src/director/directorScript';
import { getTactileSpec } from '../src/math/tactileAlgebra';

test('each single chapter stops at its own boundary, even after stepping',()=>{
  for(const ch of CHAPTER_SCRIPTS.slice(1,-1)){
    const d=new DirectorPlayer();
    d.start(ch.id,ch.durationSec-.04,false);
    expect(d.stepCue(1).chapterId).toBe(ch.id);
    const result=d.tick(.08);
    expect(result.finished).toBe(true);
    expect(result.frame.chapterId).toBe(ch.id);
    expect(d.isPlaying()).toBe(false);
  }
});
test('opening and resumed full tour cross chapter boundaries',()=>{
  const d=new DirectorPlayer();
  d.start();
  for(const [i,ch] of CHAPTER_SCRIPTS.slice(0,-1).entries()){
    d.seek(ch.id,ch.durationSec-.04);
    expect(d.tick(.08).frame.chapterId).toBe(CHAPTER_SCRIPTS[i+1].id);
  }
  d.start('drift',59.98,true);
  expect(d.tick(.08).frame.chapterId).toBe('transport');
});
test('every formula shot has an existing step and narration',()=>{
  for(const ch of CHAPTER_SCRIPTS)for(const cue of ch.cues){
    const f=evaluateDirectorAt(ch.id,(cue.startSec+cue.endSec)/2);
    if(f.zoomScale>=.32)continue;
    const track=getTactileSpec(f.stage).tracks.find(t=>t.id===f.lawTrackId);
    expect(track?.steps.some(step=>step.id===f.lawStepId),cue.id).toBe(true);
    expect(f.subtitle.length).toBeGreaterThan(0);
  }
});
test('PN sweep proceeds linearly and completes before entering the equation',()=>{
  const at=(sec:number)=>evaluateDirectorAt('pn',sec).emergenceT;
  expect(at(16)-at(14)).toBeCloseTo(at(20)-at(18),6);
  expect(at(22)).toBeCloseTo(.94);
  expect(evaluateDirectorAt('pn',22).zoomScale).toBeGreaterThan(.32);
});
