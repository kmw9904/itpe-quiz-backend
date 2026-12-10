export const maxDuration=60;
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { fail } from "@/lib/http";
import { buildSnapshotForUser } from "@/lib/snapshot";
import { importLocalSnapshotSafe } from "@/lib/import-local-data";

const importSchema = z.object({
  localSnapshot: z.unknown(),
  returnSnapshot:z.boolean().optional().default(true),
});

export async function POST(request: Request) {
  try {
    const { user } = await requireUser(request);
    const body = importSchema.parse(await request.json());

    const started=Date.now();
    const imported=await importLocalSnapshotSafe(user.id, body.localSnapshot);
    const elapsed=Date.now()-started;
    console.info("[snapshot-import]",JSON.stringify({elapsedMs:elapsed,stats:Object.values(imported.userState.questionStatsByExam).reduce((n,items)=>n+Object.keys(items).length,0),attempts:imported.userState.examResults.reduce((n,r)=>n+r.attempts.length,0),returnSnapshot:body.returnSnapshot}));
    if(!body.returnSnapshot)return Response.json({ok:true,message:"변경된 학습 기록을 저장했습니다."});
    const snapshot = await buildSnapshotForUser(user.id);

    return Response.json({
      ok: true,
      message: "로컬 데이터가 계정 DB로 병합 저장되었습니다.",
      snapshot,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return fail(401, "로그인이 필요합니다.");
    }

    if (error instanceof z.ZodError) {
      return fail(400, "로컬 데이터 이관 요청 형식이 올바르지 않습니다.", {
        issues: error.issues,
      });
    }

    console.error("[POST /api/migration/import-local]", error);
    return fail(500, "로컬 데이터 이관 중 오류가 발생했습니다.");
  }
}
