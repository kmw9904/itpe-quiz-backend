import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizePerQuestionProgress, parseNumberArrayRecord, toJson, toPrismaExamId, type ExamAttemptInput, type ExamResultInput } from "@/lib/local-data";
import { planAttempts } from "./exam-attempt-identity";
const chunk=<T,>(items:T[],n:number)=>Array.from({length:Math.ceil(items.length/n)},(_,i)=>items.slice(i*n,(i+1)*n));
const roundKey=(r:{examId:string;year:number;round:number})=>r.examId+":"+r.year+":"+r.round;
function toRow(parentId:string,a:ExamAttemptInput):Prisma.ExamAttemptCreateManyInput{
  return {examResultId:parentId,attemptNo:a.attemptNo,score:Math.round(a.score),exactScore:a.score,total:a.total,passed:a.passed,
    wrongQids:a.wrongQids,createdAt:new Date(a.createdAt),subjectScores:a.subjectScores?toJson(a.subjectScores):undefined,
    perQuestionSnapshot:a.perQuestionSnapshot?toJson(a.perQuestionSnapshot):undefined,choiceOrderByQid:a.choiceOrderByQid?toJson(a.choiceOrderByQid):undefined};
}
/** Non-destructive and replay-safe; every writer of exam attempts uses this account lock. */
export async function mergeExamAttempts(userId:string,items:ExamResultInput[]){
  if(!items.length)return {examResultTotal:0,examAttemptTotal:0,matched:[] as ExamAttemptInput[]};
  const grouped=new Map<string,ExamResultInput>();
  for(const item of items){
    const key=roundKey(item),old=grouped.get(key);
    if(old){old.attempts.push(...item.attempts);old.updatedAt=Math.max(old.updatedAt,item.updatedAt);}
    else grouped.set(key,{...item,attempts:[...item.attempts]});
  }
  const all=[...grouped.values()];
  const matched:ExamAttemptInput[]=[];
  let examAttemptTotal=0;
  // Bounded transactions keep large legacy imports below the timeout and safe to retry.
  for(const batch of chunk(all,30)){
    const result=await prisma.$transaction(async tx=>{
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`);
      const where={userId,OR:batch.map(r=>({examId:toPrismaExamId(r.examId),year:r.year,round:r.round}))};
      const existing=await tx.examResult.findMany({where,include:{attempts:true}});
      const found=new Map(existing.map(r=>[roundKey(r),r]));
      const missing=batch.filter(r=>!found.has(roundKey(r)));
      if(missing.length){
        await tx.examResult.createMany({data:missing.map(r=>({userId,examId:toPrismaExamId(r.examId),year:r.year,round:r.round,updatedAt:new Date(r.updatedAt)})),skipDuplicates:true});
        const rows=await tx.examResult.findMany({where:{userId,OR:missing.map(r=>({examId:toPrismaExamId(r.examId),year:r.year,round:r.round}))},include:{attempts:true}});
        for(const row of rows)found.set(roundKey(row),row);
      }
      const creates:Prisma.ExamAttemptCreateManyInput[]=[],updates:{id:string;data:Prisma.ExamAttemptCreateManyInput}[]=[];
      const dates:{id:string;at:Date}[]=[],accepted:ExamAttemptInput[]=[];
      for(const item of batch){
        const parent=found.get(roundKey(item));if(!parent)throw new Error("Exam result parent missing");
        const stored=parent.attempts.map(a=>({attemptNo:a.attemptNo,score:a.exactScore??a.score,total:a.total,passed:a.passed,wrongQids:a.wrongQids,createdAt:a.createdAt.getTime(),
          subjectScores:(a.subjectScores??undefined) as ExamAttemptInput["subjectScores"],
          perQuestionSnapshot:a.perQuestionSnapshot?normalizePerQuestionProgress(a.perQuestionSnapshot):undefined,
          choiceOrderByQid:parseNumberArrayRecord(a.choiceOrderByQid)}));
        const plan=planAttempts(stored,item.attempts,item.examId),byNo=new Map(parent.attempts.map(a=>[a.attemptNo,a.id]));
        creates.push(...plan.creates.map(a=>toRow(parent.id,a)));
        for(const a of plan.updates){const id=byNo.get(a.attemptNo);if(id)updates.push({id,data:toRow(parent.id,a)});}
        if(item.updatedAt>parent.updatedAt.getTime())dates.push({id:parent.id,at:new Date(item.updatedAt)});
        accepted.push(...plan.matched);
      }
      for(const rows of chunk(creates,100))await tx.examAttempt.createMany({data:rows});
      // Only changed historic rows are patched; unchanged retries perform no attempt writes.
      for(const {id,data} of updates){const {examResultId,attemptNo,...patch}=data;await tx.examAttempt.update({where:{id},data:patch});}
      if(dates.length)await tx.$executeRaw(Prisma.sql`UPDATE "ExamResult" AS target SET "updatedAt"=GREATEST(target."updatedAt",incoming.at) FROM (VALUES ${Prisma.join(dates.map(d=>Prisma.sql`(${d.id},${d.at}::timestamp)`))}) AS incoming(id,at) WHERE target.id=incoming.id`);
      return accepted;
    },{maxWait:10000,timeout:25000});
    matched.push(...result);examAttemptTotal+=result.length;
  }
  return {examResultTotal:all.length,examAttemptTotal,matched};
}
