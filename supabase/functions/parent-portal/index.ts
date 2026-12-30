import { createClient } from "npm:@supabase/supabase-js@2";
const H={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json"};
const out=(b:any,s=200)=>new Response(JSON.stringify(b),{status:s,headers:H});
class Fail extends Error{}
const T=(v:any)=>String(v??"").trim().slice(0,500);
const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
const sha=async(v:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));
const derive=async(pw:string,salt:string)=>{const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveBits"]);return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:new TextEncoder().encode(salt),iterations:100000},k,256))};
const key=()=>{try{const k=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default;if(k)return k}catch{}return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!};
const day=(n=0)=>new Date(Date.now()+7*36e5-n*864e5).toISOString().slice(0,10);
const q=async(p:any)=>{const{data,error}=await p;if(error)throw error;return data};

async function verify(s:any,nis:string,pw:string){
 if(!await q(s.rpc("parent_try",{p:nis})))throw new Fail("Terlalu banyak percobaan. Coba lagi 15 menit lagi.");
 const st=await q(s.from("students").select("id").eq("nis",nis).limit(2));
 let ok=false,first=false,id="";
 if(st.length===1){
  id=st[0].id;
  const c=await q(s.from("parent_credentials").select("*").eq("student_id",id).maybeSingle());
  if(c)ok=await derive(pw,c.salt)===c.hash;
  else{const p=await q(s.from("parent_pins").select("pin").eq("student_id",id).maybeSingle());ok=first=!!p&&pw===p.pin;}
 }
 if(!ok)throw new Fail("NIS atau password salah.");
 await q(s.from("parent_attempts").delete().eq("nis",nis));
 return{id,first};
}
async function setPw(s:any,id:string,pw:string){const salt=crypto.randomUUID();await q(s.from("parent_credentials").upsert({student_id:id,salt,hash:await derive(pw,salt)}));await q(s.from("parent_pins").delete().eq("student_id",id));}

async function view(s:any,ids:string[],id:string){
 const kids=await q(s.from("students").select("id,full_name").in("id",ids));
 const en=await q(s.from("student_enrollments").select("classes(name)").eq("student_id",id).eq("is_active",true).limit(1));
 const att=(await s.from("morning_talk_attendance").select("status,morning_talk_sessions!inner(attendance_date)").eq("student_id",id).eq("morning_talk_sessions.attendance_date",day()).limit(1)).data||[];
 const bad=await q(s.from("discipline_incidents").select("incident_date,violation_name,points").eq("student_id",id).eq("is_deleted",false).order("incident_date",{ascending:false}).limit(10));
 const good=await q(s.from("student_rewards").select("reward_date,reward_name,points").eq("student_id",id).eq("is_deleted",false).eq("is_verified",true).order("reward_date",{ascending:false}).limit(10));
 const home=await q(s.from("parent_home_reports").select("report_date").eq("student_id",id).gte("report_date",day(60)));
 const msg=await q(s.from("parent_messages").select("id,kind,data,status").eq("student_id",id).order("id",{ascending:false}).limit(30));
 return{kids,id,kelas:en[0]?.classes?.name||"",hadir:att[0]?.status||"Belum dicatat",bad,good,terisi:home.map((x:any)=>x.report_date),msg};
}

Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:H});
 try{
  const b=await req.json(),s=createClient(Deno.env.get("SUPABASE_URL")!,key(),{auth:{persistSession:false}});
  if(b.action==="login"){
   const v=await verify(s,T(b.nis),T(b.pw)),token=crypto.randomUUID()+crypto.randomUUID();
   await q(s.from("parent_sessions").insert({token_hash:await sha(token),student_ids:[v.id,...(await q(s.from("parent_links").select("linked_id").eq("student_id",v.id))).map((x:any)=>x.linked_id)],must_change:v.first,expires_at:new Date(Date.now()+30*864e5).toISOString()}));
   return out({token,must_change:v.first});
  }
  const th=await sha(T(b.token)==""?"-":String(b.token));
  const ses=await q(s.from("parent_sessions").select("*").eq("token_hash",th).gt("expires_at",new Date().toISOString()).maybeSingle());
  if(!ses)return out({error:"Silakan masuk lagi.",relogin:true},401);
  const ids:string[]=ses.student_ids;
  if(b.action==="keluar"){await q(s.from("parent_sessions").delete().eq("token_hash",th));return out({ok:true});}
  if(b.action==="ganti"){
   if(!ses.must_change)throw new Fail("Tidak diizinkan.");
   const pw=T(b.baru);if(pw.length<8||/^\d{8}$/.test(pw))throw new Fail("Minimal 8 karakter dan jangan tanggal lahir.");
   for(const i of ids)await setPw(s,i,pw);
   await q(s.from("parent_sessions").delete().overlaps("student_ids",ids).neq("token_hash",th));
   await q(s.from("parent_sessions").update({must_change:false}).eq("token_hash",th));
   return out({ok:true});
  }
  if(ses.must_change)throw new Fail("Ganti password dulu.");
  if(b.action==="ubah"){
   const c=await q(s.from("parent_credentials").select("*").eq("student_id",ids[0]).single()),pw=T(b.baru);
   const nis=(await q(s.from("students").select("nis").eq("id",ids[0]).single())).nis;
   if(!await q(s.rpc("parent_try",{p:nis})))throw new Fail("Terlalu banyak percobaan. Coba lagi nanti.");
   if(await derive(T(b.lama),c.salt)!==c.hash)throw new Fail("Kata sandi lama salah.");
   await q(s.from("parent_attempts").delete().eq("nis",nis));
   if(pw.length<8||/^\d{8}$/.test(pw))throw new Fail("Minimal 8 karakter dan jangan tanggal lahir.");
   for(const i of ids)await setPw(s,i,pw);
   await q(s.from("parent_sessions").delete().overlaps("student_ids",ids).neq("token_hash",th));
   return out({ok:true});
  }
  if(b.action==="tambah"){
   const v=await verify(s,T(b.nis),T(b.pw));
   if(v.first){const c=await q(s.from("parent_credentials").select("salt,hash").eq("student_id",ids[0]).single());await q(s.from("parent_credentials").upsert({student_id:v.id,...c}));await q(s.from("parent_pins").delete().eq("student_id",v.id));}
   if(!ids.includes(v.id)){await q(s.from("parent_links").upsert(ids.flatMap(i=>[{student_id:i,linked_id:v.id},{student_id:v.id,linked_id:i}])));ids.push(v.id);}
   await q(s.from("parent_sessions").update({student_ids:ids}).eq("token_hash",th));
   return out(await view(s,ids,v.id));
  }
  const id=b.student_id||ids[0];
  if(!ids.includes(id))throw new Fail("Tidak diizinkan.");
  if(b.action==="isi"){
   const late=new Date(Date.now()+7*36e5).getUTCHours()<9;
   if(!(b.date===day()||(late&&b.date===day(1))))throw new Fail("Batas pengisian sudah lewat.");
   if(JSON.stringify(b.data).length>5000)throw new Fail("Isian terlalu panjang.");
   await q(s.from("parent_home_reports").upsert({student_id:id,report_date:b.date,data:b.data,updated_at:new Date().toISOString()}));
  }
  if(b.action==="hapus")await q(s.from("parent_messages").delete().eq("id",Number(b.id)||0).eq("student_id",id).eq("kind","jemput"));
  if((b.action==="isi"||b.action==="kirim")&&(!b.data||typeof b.data!=="object"))throw new Fail("Data tidak sah.");
  if(b.action==="kirim"){
   if(!["izin","lapor","jemput"].includes(b.kind)||JSON.stringify(b.data).length>2000)throw new Fail("Data tidak sah.");
   await q(s.from("parent_messages").insert({student_id:id,kind:b.kind,data:b.data}));
  }
  return out(await view(s,ids,id));
 }catch(e){if(e instanceof Fail)return out({error:e.message},400);console.error(e);return out({error:"Terjadi gangguan. Coba lagi."},500);}
});
