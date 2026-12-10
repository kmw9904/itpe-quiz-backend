const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
if(!/^postgresql:\/\/qa:qa@127\.0\.0\.1:5432\/itpe_qa$/.test(process.env.DATABASE_URL||""))throw Error("Use only the isolated CI test database.");
const cache=new Map();
function load(p){
 p=path.resolve(p);if(cache.has(p))return cache.get(p).exports;
 const m={exports:{}};cache.set(p,m);
 const code=ts.transpileModule(fs.readFileSync(p,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 new Function("require","module","exports",code)(id=>id.startsWith("@/")?load(id.slice(2)+".ts"):id.startsWith(".")?load(path.resolve(path.dirname(p),id+".ts")):require(id),m,m.exports);return m.exports;
}
const {prisma}=load("lib/db.ts");
const {mergeExamAttempts}=load("lib/merge-exam-attempts.ts");
const {saveProgressSafely,clearProgressSafely}=load("lib/safe-progress.ts");
const {normalizePerQuestionProgress,normalizeInProgress}=load("lib/local-data.ts");
const {importLocalSnapshotSafe}=load("lib/import-local-data.ts");
const {buildSnapshotForUser}=load("lib/snapshot.ts");
(async()=>{
 const u=await prisma.user.create({data:{email:"qa-"+Date.now()+"@example.test",passwordHash:"not-a-real-password"}});
 try{
  const now=Date.now(),examId="linux_master2_stage2";
  const a=(id,score,at=now)=>({attemptNo:1,score,total:100,passed:score>=60,wrongQids:["q"],createdAt:at,perQuestionSnapshot:normalizePerQuestionProgress({submissionId:id,selectedChoiceByQid:{q:1}}),choiceOrderByQid:{q:[2,1]}});
  const r=(attempts,round=3)=>({examId,year:2023,round,updatedAt:now+100,attempts});
  const pc=a("pc",73.75),phone=a("phone",85);
  await Promise.all([mergeExamAttempts(u.id,[r([pc])]),mergeExamAttempts(u.id,[r([phone])])]);
  await mergeExamAttempts(u.id,[r([pc,phone])]);
  await importLocalSnapshotSafe(u.id,{userState:{examResults:[r([pc,phone])]},inProgress:null});
  let snapshot=await buildSnapshotForUser(u.id);
  assert.equal(snapshot.userState.examResults[0].attempts.length,2);
  assert.deepEqual(snapshot.userState.examResults[0].attempts.map(x=>x.score).sort((a,b)=>a-b),[73.75,85]);
  assert.equal(snapshot.userState.examResults[0].attempts.filter(x=>x.perQuestionSnapshot.submissionId==="pc").length,1);
  const old=a("old",295,now-100);old.total=400;
  await mergeExamAttempts(u.id,[r([old],2)]);
  await mergeExamAttempts(u.id,[r([{...old,score:73.75,total:100}],2)]);
  snapshot=await buildSnapshotForUser(u.id);
  assert.equal(snapshot.userState.examResults.find(x=>x.round===2).attempts[0].score,73.75);
  // Exercise multiple round batch insertions and replay without writing real user data.
  const bulk=Array.from({length:35},(_,i)=>({examId:"network",year:2020+i,round:1,updatedAt:now,attempts:[a("batch-"+i,70,now+i)]}));
  const start=Date.now();await mergeExamAttempts(u.id,bulk);await mergeExamAttempts(u.id,bulk);
  assert.equal(await prisma.examResult.count({where:{userId:u.id}}),37);
  assert.equal(await prisma.examAttempt.count({where:{examResult:{userId:u.id}}}),38);
  console.log("PASS: batch insert + replay of 35 rounds on isolated PostgreSQL in "+(Date.now()-start)+"ms (not production latency)");
  const session=(id,at)=>normalizeInProgress({examId:id,mode:"exam",deckIds:["q"],index:0,perQuestion:{},savedAt:at});
  await saveProgressSafely(u.id,session("network",now+10));await saveProgressSafely(u.id,session(examId,now+10));
  await clearProgressSafely(u.id,examId,"exam",now+20);
  await saveProgressSafely(u.id,session(examId,now+10));
  assert.equal(await prisma.inProgressSession.count({where:{userId:u.id,examId}}),0);
  assert.equal(await prisma.inProgressSession.count({where:{userId:u.id,examId:"network"}}),1);
  await saveProgressSafely(u.id,session(examId,now+30));
  await clearProgressSafely(u.id,examId,"exam",now+20);
  assert.equal(await prisma.inProgressSession.count({where:{userId:u.id,examId}}),1);
  console.log("PASS: same ordinal concurrent attempts, retries, exact scores, migration, cross-exam and stale progress isolation");
  const stats=Object.fromEntries(Array.from({length:2000},(_,i)=>["q"+i,{solvedCount:1,wrongCount:1,correctStreak:0,lastSolvedAt:now,year:2023,round:3,type:"multiple"}]));
  const entries=Object.entries(stats),begin=Date.now();
  for(let i=0;i<entries.length;i+=200)await importLocalSnapshotSafe(u.id,{userState:{questionStatsByExam:{[examId]:Object.fromEntries(entries.slice(i,i+200))}},inProgress:null});
  const loaded=await buildSnapshotForUser(u.id);
  assert.equal(Object.keys(loaded.userState.questionStatsByExam[examId]).length,2000);
  assert.equal(loaded.userState.examResults.reduce((n,r)=>n+r.attempts.length,0),38);
  console.log("PASS: 2000 stat records split into 10 bounded imports, all scores retained, isolated DB "+(Date.now()-begin)+"ms");
 }finally{await prisma.user.delete({where:{id:u.id}});}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>prisma.$disconnect());
