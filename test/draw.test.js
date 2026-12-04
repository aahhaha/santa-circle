import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawPairs } from '../draw.js';

test('every participant gives and receives once, without self-pairs', () => {
  for (const size of [3,4,6,50,100]) {
    const ids=Array.from({length:size},(_,i)=>String(i));
    for(let repeat=0;repeat<30;repeat++) {
      const pairs=drawPairs(ids);
      assert.equal(pairs.length,size);
      assert.equal(new Set(pairs.map(p=>p.giver)).size,size);
      assert.equal(new Set(pairs.map(p=>p.receiver)).size,size);
      assert.ok(pairs.every(p=>p.giver!==p.receiver));
    }
  }
});
test('exclusions are respected in both directions',()=>{
  for(let i=0;i<50;i++) {
    const pairs=drawPairs(['a','b','c','d'],[['a','b']]);
    assert.ok(pairs.every(p=>!(['a','b'].includes(p.giver)&&['a','b'].includes(p.receiver))));
  }
});
test('impossible exclusions and too few participants produce a clear error',()=>{
  assert.throws(()=>drawPairs(['a','b','c'],[['a','b']]),/невозможна/);
  assert.throws(()=>drawPairs(['a','b']),/три/);
});
// Compare matching against exhaustive search for every exclusion graph on 4 people.
test('finds a solution exactly when one exists',()=>{
  const ids=['a','b','c','d'], edges=[];
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)edges.push([ids[i],ids[j]]);
  const permutations = values => values.length ? values.flatMap((v,i)=>permutations(values.filter((_,j)=>i!==j)).map(p=>[v,...p])) : [[]];
  for(let mask=0;mask<64;mask++) {
    const exclusions=edges.filter((_,i)=>mask&(1<<i));
    const possible=permutations(ids).some(order=>order.every((receiver,i)=>receiver!==ids[i]&&!exclusions.some(([a,b])=>(a===ids[i]&&b===receiver)||(b===ids[i]&&a===receiver))));
    if(possible)assert.equal(drawPairs(ids,exclusions).length,4);
    else assert.throws(()=>drawPairs(ids,exclusions),/невозможна/);
  }
});
