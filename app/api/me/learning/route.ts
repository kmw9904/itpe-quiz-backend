import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail } from "@/lib/http";

type Item=Record<string,unknown>;
function records(value:unknown, max:number):Item[] {
  return (Array.isArray(value)?value:[])
    .filter((v):v is Item=>Boolean(v)&&typeof v==="object"&&!Array.isArray(v))
    .slice(-max);
}
const EXAM_IDS=["itpe","bigdata","bigdata_practical","gov","network","network_practical","linux_master2_stage2"];
function progressRecords(value:unknown):Record<string,Item>{
  const result:Record<string,Item>={};
  if(!value||typeof value!=="object"||Array.isArray(value))return result;
  for(const examId of EXAM_IDS){
    const record=(value as Item)[examId];
    if(!record||typeof record!=="object"||Array.isArray(record))continue;
    const r=record as Item;
    if(r.examId!==examId||typeof r.savedAt!=="number"||!Number.isFinite(r.savedAt))continue;
    if(r.deleted===true)result[examId]={examId,savedAt:r.savedAt,deleted:true};
    else if(Array.isArray(r.deckIds)&&r.deckIds.every(x=>typeof x==="string")&&typeof r.mode==="string"&&typeof r.index==="number"&&r.perQuestion&&typeof r.perQuestion==="object")result[examId]=r;
  }
  return result;
}
function mergeProgress(a:Record<string,Item>,b:Record<string,Item>){
  const out={...a};
  for(const [id,r] of Object.entries(b)){
    const current=out[id];
    if(!current){out[id]=r;continue;}
    const newer=Number(r.savedAt)>Number(current.savedAt)||(r.savedAt===current.savedAt&&r.deleted===true)?r:current;
    const older=newer===r?current:r;
    if(newer.deleted||older.deleted||typeof newer.studySessionId!=="string"||newer.studySessionId!==older.studySessionId){out[id]=newer;continue;}
    const rec=(v:unknown):Item=>v&&typeof v==="object"&&!Array.isArray(v)?v as Item:{};
    const np=rec(newer.perQuestion),op=rec(older.perQuestion);
    out[id]={...newer,
      studyFirstAnswers:{...rec(newer.studyFirstAnswers),...rec(older.studyFirstAnswers)},
      studyPreviewedIds:[...new Set([...(Array.isArray(newer.studyPreviewedIds)?newer.studyPreviewedIds:[]),...(Array.isArray(older.studyPreviewedIds)?older.studyPreviewedIds:[])])],
      perQuestion:{...np,firstSubmissionByQid:{...rec(np.firstSubmissionByQid),...rec(op.firstSubmissionByQid)}}};
  }
  return out;
}
function normalizeRemoved(value:unknown):Record<string,number>{
  if(!value||typeof value!=="object"||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).filter(([key,at])=>key.includes(":")&&typeof at==="number"&&Number.isFinite(at))) as Record<string,number>;
}
function mergeRemoved(a:Record<string,number>,b:Record<string,number>){
  const result={...a};
  for(const [key,at] of Object.entries(b))result[key]=Math.max(result[key]??0,at);
  return result;
}
function normalize(value:unknown) {
  const obj=value&&typeof value==="object"&&!Array.isArray(value)?value as Item:{};
  const removed=normalizeRemoved(obj.unsureRemovedAt);
  return {
    unsureRemovedAt:removed,
    progressByExam:progressRecords(obj.progressByExam),
    events:records(obj.events,10000).filter(e=>typeof e.id==="string"&&typeof e.at==="number"),
    unsure:records(obj.unsure,2000).filter(e=>typeof e.questionId==="string"&&Number(e.addedAt)> (removed[String(e.examId??"")+":"+e.questionId]??0)),
    wrongReasons:records(obj.wrongReasons,2000).filter(e=>typeof e.questionId==="string"),
    topicTrainings:records(obj.topicTrainings,200).filter(e=>typeof e.id==="string"),
    studyRuns:records(obj.studyRuns,200).filter(e=>typeof e.id==="string"),
  };
}
function union(a:Item[],b:Item[],key:(x:Item)=>string,at:(x:Item)=>number,max:number) {
  const map=new Map<string,Item>();
  for(const item of [...a,...b]) {
    const k=key(item);
    if(!k) continue;
    const prev=map.get(k);
    if(!prev || at(item)>=at(prev)) map.set(k,item);
  }
  return [...map.values()].sort((x,y)=>at(x)-at(y)).slice(-max);
}
function mergeStudyRuns(a:Item[],b:Item[]){
  const map=new Map<string,Item>();
  for(const item of [...a,...b]){
    if(typeof item.id!=="string")continue;
    const prev=map.get(item.id);
    if(!prev){map.set(item.id,item);continue;}
    const newer=Number(item.completedAt??0)>=Number(prev.completedAt??0)?item:prev;
    const report=prev.report??item.report;
    map.set(item.id,report?{...newer,report}:newer);
  }
  return [...map.values()].sort((x,y)=>Number(x.completedAt??0)-Number(y.completedAt??0)).slice(-200);
}
function merge(a:unknown,b:unknown) {
  const left=normalize(a),right=normalize(b);
  const time=(field:string)=>(x:Item)=>typeof x[field]==="number"?x[field] as number:0;
  const keyId=(x:Item)=>typeof x.id==="string"?x.id:"";
  const perQuestion=(x:Item)=>String(x.examId??"")+":"+String(x.questionId??"");
  const removed=mergeRemoved(left.unsureRemovedAt,right.unsureRemovedAt);
  return {
    unsureRemovedAt:removed,
    progressByExam:mergeProgress(left.progressByExam,right.progressByExam),
    events:union(left.events,right.events,keyId,time("at"),10000),
    unsure:union(left.unsure,right.unsure,perQuestion,time("addedAt"),2000).filter(e=>time("addedAt")(e)>(removed[perQuestion(e)]??0)),
    wrongReasons:union(left.wrongReasons,right.wrongReasons,perQuestion,time("updatedAt"),2000),
    topicTrainings:union(left.topicTrainings,right.topicTrainings,keyId,time("completedAt"),200),
    studyRuns:mergeStudyRuns(left.studyRuns,right.studyRuns),
  };
}
export async function GET(request:Request) {
  try {
    const {user}=await requireUser(request);
    const row=await prisma.user.findUnique({where:{id:user.id},select:{learningData:true}});
    return Response.json({ok:true,data:normalize(row?.learningData)});
  } catch(error) {
    if(error instanceof Error && error.message==="UNAUTHORIZED")return fail(401,"로그인이 필요합니다.");
    console.error("[GET /api/me/learning]",error);
    return fail(500,"학습 기록 조회에 실패했습니다.");
  }
}
export async function PUT(request:Request) {
  try {
    const {user}=await requireUser(request);
    const body=await request.json();
    if(!body||typeof body!=="object"||!("data" in body))
      return fail(400,"data가 필요합니다.");
    // A newer client must never replace previously uploaded learning events.
    const saved=await prisma.$transaction(async(tx)=>{
      // Serialize read/merge/write so concurrent devices cannot discard a completed report.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${user.id} FOR UPDATE`;
      const row=await tx.user.findUnique({where:{id:user.id},select:{learningData:true}});
      const data=merge(row?.learningData,body.data);
      await tx.user.update({where:{id:user.id},data:{learningData:data as unknown as Prisma.InputJsonValue}});
      return data;
    });
    return Response.json({ok:true,data:saved});
  } catch(error) {
    if(error instanceof Error && error.message==="UNAUTHORIZED")return fail(401,"로그인이 필요합니다.");
    console.error("[PUT /api/me/learning]",error);
    return fail(500,"학습 기록 저장에 실패했습니다.");
  }
}
export const maxDuration=30;
