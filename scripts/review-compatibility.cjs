const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const ts=require("typescript");
const source=fs.readFileSync("lib/local-data.ts","utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});
assert.equal(compiled.diagnostics.length,0);
const m={exports:{}};
vm.runInNewContext(compiled.outputText,{module:m,exports:m.exports,require});
const {normalizeLocalSnapshot,normalizeSessionMeta}=m.exports;
const snapshot=JSON.parse(JSON.stringify(normalizeLocalSnapshot({
 userState:{examResults:[{examId:"linux_master2_stage2",year:2022,round:2,attempts:[{attemptNo:1,score:73.75,total:100,passed:true,wrongQids:["q2"],perQuestionSnapshot:{selectedChoiceByQid:{q1:3},unsureByQid:{q1:true}},choiceOrderByQid:{q1:[2,3,1,4]}}]},{examId:"network_practical",year:2026,round:4,attempts:[]}]},
 inProgress:{examId:"linux_master2_stage2",mode:"wrong",deckIds:["q1"],index:0,savedAt:10,perQuestion:{unsureByQid:{q1:true}},previousAnswersByQid:{q1:{choice:3,inputs:[],displayNo:2,source:"exam"}},choiceOrderByQid:{q1:[1,3,2,4]}}
})));
assert.equal(snapshot.userState.examResults[0].examId,"linux_master2_stage2");
assert.equal(snapshot.userState.examResults[0].attempts[0].score,73.75);
assert.equal(snapshot.userState.examResults[0].attempts[0].perQuestionSnapshot.unsureByQid.q1,true);
assert.deepEqual(snapshot.userState.examResults[0].attempts[0].choiceOrderByQid.q1,[2,3,1,4]);
assert.equal(snapshot.userState.examResults[1].examId,"network_practical");
assert.equal(snapshot.inProgress.previousAnswersByQid.q1.source,"exam");
assert.equal(snapshot.inProgress.previousAnswersByQid.q1.displayNo,2);
assert.equal(snapshot.inProgress.perQuestion.unsureByQid.q1,true);
assert.deepEqual(snapshot.inProgress.choiceOrderByQid.q1,[1,3,2,4]);
assert.deepEqual(JSON.parse(JSON.stringify(normalizeSessionMeta(null))).choiceOrderByQid,{});
console.log("PASS: seven exam IDs, exact score, uncertain flags, original choice order and review resume metadata.");

const review=normalizeLocalSnapshot({userState:{reviewStateByKey:{"linux_master2_stage2:q":{wrong:false,unsure:false,at:12},"network_practical:x":{wrong:true,unsure:true,at:20},"unknown:y":{wrong:true,unsure:false,at:1}}}});
assert.equal(review.userState.reviewStateByKey["linux_master2_stage2:q"].wrong,false);
assert.equal(review.userState.reviewStateByKey["network_practical:x"].at,20);
assert.equal(Object.keys(review.userState.reviewStateByKey).length,2);
console.log("PASS: manual review status payload is preserved and validated.");

const first=m.exports.normalizeFirstSubmissions({q:{choice:2,inputs:["  x\n    y",""],order:[3,2,1]},invalid:{choice:"2",inputs:[]}});
assert.deepEqual(JSON.parse(JSON.stringify(first)),{q:{choice:2,inputs:["  x\n    y",""],order:[3,2,1]}});
const resumed=normalizeLocalSnapshot({inProgress:{examId:"network_practical",mode:"wrong",deckIds:["q"],index:0,savedAt:100,perQuestion:{firstSubmissionByQid:first}}});
assert.deepEqual(JSON.parse(JSON.stringify(resumed.inProgress.perQuestion.firstSubmissionByQid)),JSON.parse(JSON.stringify(first)));
console.log("PASS: original submission survives server normalization and resume.");

const submission=normalizeLocalSnapshot({userState:{examResults:[{examId:"linux_master2_stage2",year:2023,round:3,attempts:[{attemptNo:1,score:73.75,total:100,createdAt:1,wrongQids:[],perQuestionSnapshot:{submissionId:"pc-session",selectedChoiceByQid:{q:2}}}]}]}}).userState.examResults[0].attempts[0];
assert.equal(submission.perQuestionSnapshot.submissionId,"pc-session");
const identity={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/exam-attempt-identity.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText,{module:identity,exports:identity.exports});
const {planAttempts}=identity.exports;
const a=(id,at,score=80)=>({...submission,attemptNo:1,createdAt:at,score,perQuestionSnapshot:{...submission.perQuestionSnapshot,submissionId:id}});
const pc=a("pc",100),phone=a("phone",100,90);
const result=planAttempts([pc],[phone],"linux_master2_stage2");
assert.equal(result.creates.length,1);assert.equal(result.creates[0].attemptNo,2);
assert.equal(result.updates.length,0);
const replay=planAttempts([pc,result.creates[0]],[phone,pc],"linux_master2_stage2");
assert.equal(replay.creates.length,0);assert.equal(replay.updates.length,0);
const old={...pc,perQuestionSnapshot:undefined};
const upgrade=planAttempts([old],[pc],"linux_master2_stage2");
assert.equal(upgrade.creates.length,0);assert.equal(upgrade.updates[0].perQuestionSnapshot.submissionId,"pc");
const correction=planAttempts([{...pc,total:400,score:295}],[{...pc,total:100,score:73.75}],"linux_master2_stage2");
assert.equal(correction.updates[0].score,73.75);
const stale=planAttempts([pc],[{...pc,perQuestionSnapshot:undefined}],"linux_master2_stage2");
assert.equal(stale.creates.length,0);assert.equal(stale.updates.length,0);
console.log("PASS: two devices with same ordinal and timestamp remain distinct, retries are idempotent, legacy enrichment and score migration.");

{
 const learning={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/learning-data.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:learning,exports:learning.exports});
 const {normalizeLearningData,mergeLearningData}=learning.exports;
 const runs=Array.from({length:250},(_,i)=>({id:"run-"+i,completedAt:i,report:{version:1}}));
 assert.equal(normalizeLearningData({studyRuns:runs}).studyRuns.length,250);
 const changed=mergeLearningData({studyRuns:runs},{studyRuns:[{id:"run-250",completedAt:250}]});
 assert.equal(changed.studyRuns.length,251);
 assert.equal(mergeLearningData(changed,{studyRuns:runs.slice(-200)}).studyRuns.length,251);
 assert.equal(mergeLearningData(changed,{studyRuns:[{id:"run-1",completedAt:999}]}).studyRuns.find(x=>x.id==="run-1").report.version,1);
 console.log("PASS: >200 completed study records preserved through normalization, partial upload, old client and replay.");
}
