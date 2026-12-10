import { NextResponse } from "next/server";
import { db } from "@/db";
import { worksheets, worksheetMarks } from "@/db/schema";

export const dynamic = "force-dynamic";

// استيراد درجات أوراق العمل (للمعلم فقط — المسار محمي بتسجيل الدخول)
// يرصد في الخانات الفارغة فقط ولا يغيّر أي درجة مرصودة
// body: { items: [{ studentId, num, score }] }
export async function POST(req: Request) {
  let body: { items?: { studentId?: number; num?: number; score?: number }[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const sheets = await db.select({ id: worksheets.id, num: worksheets.num }).from(worksheets);
  const byNum = new Map(sheets.map((s) => [s.num, s.id]));
  let added = 0;
  let skipped = 0;
  for (const it of Array.isArray(body.items) ? body.items : []) {
    const studentId = Math.round(Number(it.studentId));
    const wsId = byNum.get(Math.round(Number(it.num)));
    const score = Number(it.score);
    if (!studentId || !wsId || !Number.isFinite(score) || score < 0 || score > 10) {
      skipped++;
      continue;
    }
    const ins = await db
      .insert(worksheetMarks)
      .values({ studentId, worksheetId: wsId, score })
      .onConflictDoNothing({ target: [worksheetMarks.studentId, worksheetMarks.worksheetId] })
      .returning({ id: worksheetMarks.id });
    if (ins.length) added++;
    else skipped++;
  }
  return NextResponse.json({ ok: true, added, skipped });
}
