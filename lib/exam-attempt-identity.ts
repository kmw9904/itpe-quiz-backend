import type { ExamAttemptInput, ExamResultInput } from "./local-data";
export function canonicalJson(value:unknown):string{
  if(value===null||typeof value!=="object")return JSON.stringify(value)??"null";
  if(Array.isArray(value))return "["+value.map(canonicalJson).join(",")+"]";
  const v=value as Record<string,unknown>;
  return "{"+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+canonicalJson(v[k])).join(",")+"}";
}
export function legacyKey(a:ExamAttemptInput):string{
  return a.createdAt+":"+JSON.stringify([...(a.wrongQids??[])].sort());
}
export function submissionKey(a:ExamAttemptInput):string{
  return a.perQuestionSnapshot?.submissionId?"id:"+a.perQuestionSnapshot.submissionId:"legacy:"+legacyKey(a);
}
export function mergeAttempt(prior:ExamAttemptInput,incoming:ExamAttemptInput,examId:ExamResultInput["examId"]):ExamAttemptInput{
  // Same submission, not a new attempt. Existing answered values are immutable.
  const a=prior.perQuestionSnapshot,b=incoming.perQuestionSnapshot;
  const snapshot=a&&b?{
    ...b,...a,
    submissionId:a.submissionId??b.submissionId,
    inputsByQid:{...b.inputsByQid,...a.inputsByQid},
    isCheckedByQid:{...b.isCheckedByQid,...a.isCheckedByQid},
    isCorrectByQid:{...b.isCorrectByQid,...a.isCorrectByQid},
    selectedChoiceByQid:{...b.selectedChoiceByQid,...a.selectedChoiceByQid},
    choiceCheckedByQid:{...b.choiceCheckedByQid,...a.choiceCheckedByQid},
    eliminatedChoiceNosByQid:{...b.eliminatedChoiceNosByQid,...a.eliminatedChoiceNosByQid},
    unsureByQid:{...b.unsureByQid,...a.unsureByQid},
    firstSubmissionByQid:{...b.firstSubmissionByQid,...a.firstSubmissionByQid},
  }:a??b;
  const corrected=examId==="linux_master2_stage2"&&prior.total!==100&&incoming.total===100?incoming:prior;
  return {...corrected,attemptNo:prior.attemptNo,createdAt:prior.createdAt,
    subjectScores:corrected.subjectScores??incoming.subjectScores,
    perQuestionSnapshot:snapshot,choiceOrderByQid:{...incoming.choiceOrderByQid,...prior.choiceOrderByQid}};
}
/** Existing server sequence stays stable. Retry and PC/mobile collisions do not replace other attempts. */
export function planAttempts<T extends ExamAttemptInput>(existing:T[],incoming:ExamAttemptInput[],examId:ExamResultInput["examId"]){
  const byKey=new Map<string,ExamAttemptInput>();
  const legacy=new Map<string,ExamAttemptInput[]>();
  const initial=new Map<number,T>();
  let nextNo=0;
  function index(a:ExamAttemptInput){
    byKey.set(submissionKey(a),a);
    const k=legacyKey(a),list=legacy.get(k)??[];
    const at=list.findIndex(x=>x.attemptNo===a.attemptNo);
    if(at<0)list.push(a);else list[at]=a;
    legacy.set(k,list);
  }
  for(const a of existing){initial.set(a.attemptNo,a);nextNo=Math.max(nextNo,a.attemptNo);index(a);}
  const result=new Map<number,ExamAttemptInput>();
  for(const a of incoming){
    const id=a.perQuestionSnapshot?.submissionId;
    const candidates=legacy.get(legacyKey(a))??[];
    const fallback=id?candidates.filter(x=>!x.perQuestionSnapshot?.submissionId):candidates;
    const prior=byKey.get(submissionKey(a))??(fallback.length===1?fallback[0]:undefined);
    const merged=prior?mergeAttempt(prior,a,examId):{...a,attemptNo:++nextNo};
    index(merged);result.set(merged.attemptNo,merged);
  }
  const creates:ExamAttemptInput[]=[],updates:ExamAttemptInput[]=[];
  for(const a of result.values()){
    const prev=initial.get(a.attemptNo);
    if(!prev)creates.push(a);
    else{
      // Compare only persisted fields (not Prisma row id or metadata).
      const clean=(x:ExamAttemptInput)=>({attemptNo:x.attemptNo,score:x.score,total:x.total,passed:x.passed,wrongQids:x.wrongQids,
        createdAt:x.createdAt,subjectScores:x.subjectScores,perQuestionSnapshot:x.perQuestionSnapshot,choiceOrderByQid:x.choiceOrderByQid??{}});
      if(canonicalJson(clean(prev))!==canonicalJson(clean(a)))updates.push(a);
    }
  }
  return {creates,updates,matched:[...result.values()]};
}
