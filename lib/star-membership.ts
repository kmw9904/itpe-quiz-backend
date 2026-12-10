import {Prisma} from "@prisma/client";
import {prisma} from "@/lib/db";
import {normalizeStarState,toJson,toPrismaExamId,type ExamId,type StarStateByKey} from "@/lib/local-data";
type Grouped=Partial<Record<ExamId,string[]>>;
/** All bookmark writers share the account lock. Legacy snapshots add only
 * where there is no explicit membership; a tombstone beats stale arrays. */
export async function mergeStarMembership(userId:string,legacy:Grouped={},incoming:StarStateByKey={},direct?:{examId:ExamId;questionId:string;starred:boolean}){
 if(!direct&&!Object.keys(incoming).length&&!Object.values(legacy).some(v=>v.length))return;
 await prisma.$transaction(async tx=>{
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`);
  const account=await tx.user.findUnique({where:{id:userId},select:{starState:true}});
  const merged=normalizeStarState(account?.starState);
  const changed:StarStateByKey={};
  if(direct){const key=direct.examId+":"+direct.questionId;incoming={...incoming,[key]:{starred:direct.starred,at:Math.max(Date.now(),(merged[key]?.at??0)+1)}};}
  for(const [key,e] of Object.entries(normalizeStarState(incoming))){
   const prior=merged[key];
   if(!prior||e.at>prior.at||(e.at===prior.at&&!e.starred&&prior.starred)){merged[key]=e;changed[key]=e;}
  }
  const adds=new Map<string,{userId:string;examId:ReturnType<typeof toPrismaExamId>;questionId:string}>();
  for(const [examId,ids] of Object.entries(legacy))for(const questionId of ids??[]){
   const key=examId+":"+questionId;if(merged[key]?.starred===false)continue;
   adds.set(key,{userId,examId:toPrismaExamId(examId as ExamId),questionId});
  }
  const removes:{examId:ReturnType<typeof toPrismaExamId>;questionId:string}[]=[];
  for(const [key,e] of Object.entries(changed)){
   const colon=key.indexOf(":"),examId=toPrismaExamId(key.slice(0,colon) as ExamId),questionId=key.slice(colon+1);
   if(e.starred)adds.set(key,{userId,examId,questionId});
   else{adds.delete(key);removes.push({examId,questionId});}
  }
  if(removes.length)await tx.starredQuestion.deleteMany({where:{userId,OR:removes}});
  if(adds.size)await tx.starredQuestion.createMany({data:[...adds.values()],skipDuplicates:true});
  if(Object.keys(changed).length)await tx.user.update({where:{id:userId},data:{starState:toJson(merged)}});
 },{maxWait:10000,timeout:20000});
}
