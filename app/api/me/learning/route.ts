import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail } from "@/lib/http";

import { normalizeLearningData, mergeLearningData } from "@/lib/learning-data";

export async function GET(request:Request) {
  try {
    const {user}=await requireUser(request);
    const row=await prisma.user.findUnique({where:{id:user.id},select:{learningData:true}});
    return Response.json({ok:true,data:normalizeLearningData(row?.learningData)});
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
      const data=mergeLearningData(row?.learningData,body.data);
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
