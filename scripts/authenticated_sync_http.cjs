const assert=require("node:assert/strict");
const {PrismaClient}=require("@prisma/client");
if(process.env.DATABASE_URL!=="postgresql://qa:qa@127.0.0.1:5432/itpe_qa")throw Error("Isolated database only");
const db=new PrismaClient(),origin="http://127.0.0.1:4174/api";
async function request(path,method="GET",body,token,status=200){
 const r=await fetch(origin+path,{method,headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const result=await r.json();assert.equal(r.status,status,path+": "+(result.message??""));return result;
}
(async()=>{
 const emails=["http-qa-"+Date.now()+"@example.test","http-qa-other-"+Date.now()+"@example.test"];
 try{
  const password="qa-only-test-password",signup=await request("/auth/signup","POST",{email:emails[0],password,nickname:"QA"},undefined,200);
  const other=await request("/auth/signup","POST",{email:emails[1],password,nickname:"Other QA"});
  const login=await request("/auth/login","POST",{email:emails[0],password});
  const t=login.accessToken;
  assert.equal((await request("/auth/me","GET",undefined,t)).user.id,signup.user.id);
  await request("/me/snapshot","GET",undefined,undefined,401);
  const examId="linux_master2_stage2",now=Date.now();
  const attempt={attemptNo:1,score:73.75,total:100,passed:true,wrongQids:["q1"],createdAt:now,perQuestionSnapshot:{submissionId:"http-attempt",selectedChoiceByQid:{q1:1}},choiceOrderByQid:{q1:[2,1]}};
  const result={examId,year:2023,round:3,updatedAt:now,attempts:[attempt]};
  const payload={userState:{examResults:[result]},inProgress:null};
  const ack=await request("/migration/import-local","POST",{localSnapshot:payload,returnSnapshot:false},t);
  assert.equal(ack.ok,true);assert.equal("snapshot" in ack,false);
  await request("/migration/import-local","POST",{localSnapshot:payload,returnSnapshot:false},t);
  const start=Date.now();
  for(let i=0;i<10;i++){
   const stats=Object.fromEntries(Array.from({length:200},(_,j)=>["q"+(i*200+j),{solvedCount:1,wrongCount:0,correctStreak:1,lastSolvedAt:now,year:2023,round:3,type:"multiple"}]));
   await request("/migration/import-local","POST",{localSnapshot:{userState:{questionStatsByExam:{[examId]:stats}},inProgress:null},returnSnapshot:false},t);
  }
  const saved=await request("/me/snapshot","GET",undefined,t);
  assert.equal(saved.snapshot.userState.examResults[0].attempts.length,1);
  assert.equal(saved.snapshot.userState.examResults[0].attempts[0].score,73.75);
  assert.equal(Object.keys(saved.snapshot.userState.questionStatsByExam[examId]).length,2000);
  const otherSaved=await request("/me/snapshot","GET",undefined,other.accessToken);
  assert.equal(otherSaved.snapshot.userState.examResults.length,0);
  assert.equal(Object.keys(otherSaved.snapshot.userState.questionStatsByExam[examId]).length,0);
  const studyRuns=Array.from({length:251},(_,i)=>({id:"http-study-"+i,examId,completedAt:now+i,score:80,total:10,correct:8}));
  await request("/me/learning","PUT",{data:{studyRuns}},t);
  await request("/me/learning","PUT",{data:{studyRuns:[studyRuns[250]]}},t);
  const learning=await request("/me/learning","GET",undefined,t);
  assert.equal(learning.data.studyRuns.length,251);
  const refreshed=await request("/auth/refresh","POST",{refreshToken:login.refreshToken});
  assert.equal((await request("/me/snapshot","GET",undefined,refreshed.accessToken)).snapshot.userState.examResults[0].attempts[0].score,73.75);
  console.log("PASS: actual Next HTTP signup/login/refresh, private account isolation, idempotent bounded import, 2000 stats, exact score and 251 study runs. Local HTTP import+read "+(Date.now()-start)+"ms");
 }finally{await db.user.deleteMany({where:{email:{in:emails}}});}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
