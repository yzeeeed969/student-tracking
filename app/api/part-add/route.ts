import { NextResponse } from "next/server";
import { db } from "@/db";
import { participation } from "@/db/schema";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

// إضافة نقاط مشاركة دفعة واحدة (للمعلم فقط — المسار محمي بتسجيل الدخول)
// body: { items: [{ studentId, points }] }
export async function POST(req: Request) {
  let body: { items?: { studentId?: number; points?: number }[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const rows = (Array.isArray(body.items) ? body.items : [])
    .map((i) => ({ studentId: Math.round(Number(i.studentId)), points: Number(i.points) }))
    .filter((i) => i.studentId > 0 && Number.isFinite(i.points) && i.points > 0 && i.points <= 20);
  if (!rows.length) return NextResponse.json({ error: "no items" }, { status: 400 });
  const when = new Date();
  await db.insert(participation).values(rows.map((r) => ({ ...r, date: when })));
  revalidatePath("/participation");
  revalidatePath("/grades");
  return NextResponse.json({ ok: true, added: rows.length });
}
