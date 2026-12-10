import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizeInProgress,normalizeSessionMeta,toJson,toPrismaExamId,type ExamId } from "@/lib/local-data";
type Session=NonNullable<ReturnType<typeof normalizeInProgress>>;
type Item=Record<string,unknown>;
const asRecord=(v:unknown):Item=>v&&typeof v==="object"&&!Array.isArray(v)?v as Item:{};
function latestProgress(learning:unknown,examId:ExamId){return asRecord(asRecord(asRecord(learning).progressByExam)[examId]);}
export async function saveProgressSafely(userId:string,session:Session){
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`);
    const account=await tx.user.findUnique({where:{id:userId},select:{learningData:true}});
    const prior=latestProgress(account?.learningData,session.examId);
    if(typeof prior.savedAt==="number"&&(prior.savedAt>session.savedAt||(prior.deleted===true&&prior.savedAt>=session.savedAt)))return null;
    const where={userId_examId_mode:{userId,examId:toPrismaExamId(session.examId),mode:session.mode}};
    const existing=await tx.inProgressSession.findUnique({where});
    if(existing&&existing.savedAt.getTime()>session.savedAt)return existing;
    const data={deckIds:session.deckIds,index:session.index,activeExam:session.activeExam?toJson(session.activeExam):Prisma.DbNull,
      perQuestion:toJson(session.perQuestion),sessionMeta:toJson(normalizeSessionMeta(session)),
      examSessionWrongQids:session.examSessionWrongQids??[],savedAt:new Date(session.savedAt)};
    return tx.inProgressSession.upsert({where,create:{userId,examId:toPrismaExamId(session.examId),mode:session.mode,...data},update:data});
  },{maxWait:10000,timeout:15000});
}
export async function clearProgressSafely(userId:string,examId:ExamId,mode?:string,savedBefore=Date.now()){
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`);
    const account=await tx.user.findUnique({where:{id:userId},select:{learningData:true}});
    const learning=asRecord(account?.learningData),progress=asRecord(learning.progressByExam),prior=latestProgress(learning,examId);
    const cutoff=typeof savedBefore==="number"&&Number.isFinite(savedBefore)?savedBefore:Date.now();
    const deleted=await tx.inProgressSession.deleteMany({where:{userId,examId:toPrismaExamId(examId),...(mode?{mode}:{}),savedAt:{lte:new Date(cutoff)}}});
    if((typeof prior.savedAt!=="number"||prior.savedAt<=cutoff)&&(!mode||prior.deleted===true||typeof prior.mode!=="string"||prior.mode===mode)){
      await tx.user.update({where:{id:userId},data:{learningData:toJson({...learning,progressByExam:{...progress,[examId]:{examId,deleted:true,savedAt:cutoff}}})}});
    }
    return deleted;
  },{maxWait:10000,timeout:15000});
}
