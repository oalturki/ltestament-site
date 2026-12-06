// The development set read by the study tool (.github/workflows/tasmee-study.yml) only: the admin's tasmee pages
// (tasmee_clips) with a link to each page's sound that lasts 15 minutes. The caller proves itself with the token of
// the Hugging Face account «ltestament» (the one that runs the tasmee service) — no one else gets anything.
// The sound is heard on the study's machine and let go there; only numbers are kept.
import { createClient } from "jsr:@supabase/supabase-js@2";

const OWNER = "ltestament";

Deno.serve(async (req: Request) => {
  const tok = req.headers.get("x-hf-token") || "";
  if (!tok) return new Response("no", { status: 403 });
  const who = await fetch("https://huggingface.co/api/whoami-v2", { headers: { Authorization: `Bearer ${tok}` } });
  if (!who.ok) return new Response("no", { status: 403 });
  const w = await who.json();
  const names = [w.name, ...((w.orgs || []) as { name: string }[]).map((o) => o.name)];
  if (!names.includes(OWNER)) return new Response(JSON.stringify({ denied: true }), { status: 403 });
  const body = await req.json().catch(() => ({}));
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let q = sb.from("tasmee_clips")
    .select("id,session,surah,ayah,ayah_to,page,seconds,raw_mic,deliberate,words,path,version,created_at")
    .order("created_at");
  if (body.session) q = q.eq("session", body.session);
  const { data, error } = await q;
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  const out = [];
  for (const r of data || []) {
    const s = await sb.storage.from("recitations").createSignedUrl(r.path, 900);
    out.push({ ...r, url: s.data?.signedUrl || null });
  }
  return new Response(JSON.stringify({ clips: out }), { headers: { "Content-Type": "application/json" } });
});
