import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.116.0";
const cors={"Access-Control-Allow-Origin":"https://sistema.oexni.com","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const norm=(v:unknown)=>String(v??"").trim().toUpperCase();
const positiveInt=(n:unknown)=>Number.isInteger(Number(n))&&Number(n)>0?Number(n):null;
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Método inválido"},405);
 try{
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return json({error:"Configuración de Supabase incompleta"},500);
 const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return json({error:"Sesión requerida"},401);
 const db=createClient(url,key,{auth:{persistSession:false}});
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return json({error:"Sesión inválida"},401);
 const {data:profile,error:profileError}=await db.from("usuarios").select("rol").eq("id",auth.user.id).maybeSingle();
 if(profileError||profile?.rol!=="admin")return json({error:"Acceso reservado a administración"},403);
 const email=Deno.env.get("DARIO_EMAIL"),password=Deno.env.get("DARIO_PASSWORD"),firebaseKey=Deno.env.get("DARIO_FIREBASE_API_KEY");
 if(!email||!password||!firebaseKey)return json({error:"Faltan credenciales configuradas para Darío"},503);
 const login=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(firebaseKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password,returnSecureToken:true}),signal:AbortSignal.timeout(12000)});
 const loginData=await login.json();
 if(!login.ok||!loginData?.idToken)return json({error:"No fue posible autenticar con Darío"},502);
 const guias=new Set<string>(),trackings=new Set<string>(),pagesSeen=new Set<string>();
 let count=0,complete=false,expectedPages:number|null=null;
 for(let page=1;page<=50;page++){
 const response=await fetch("https://dario-import-gl-api-production.up.railway.app/api/v1/Packages/GetByLocker/84?pageNumber="+page+"&pageSize=100&filter=",{headers:{Authorization:"Bearer "+loginData.idToken},signal:AbortSignal.timeout(12000)});
 if(!response.ok)return json({error:"Darío rechazó la consulta; no se actualizó ninguna verificación",page},502);
 const data=await response.json();
 const rows=Array.isArray(data?.data)?data.data:Array.isArray(data?.items)?data.items:Array.isArray(data)?data:null;
 if(!rows)return json({error:"Formato de respuesta de Darío no reconocido"},502);
 const declared=positiveInt(data?.totalPages??data?.pagination?.totalPages);
 if(declared){if(expectedPages&&expectedPages!==declared)return json({error:"El listado cambió durante la consulta; intenta nuevamente"},409);expectedPages=declared;}
 if(!rows.length){if(page===1&&!expectedPages)return json({error:"Darío devolvió un listado vacío sin confirmar su totalidad"},502);complete=!expectedPages||page>expectedPages;break;}
 const fingerprint=rows.map((p:any)=>String(p?.idPackage??"")+":"+norm(p?.guideNumber)+":"+norm(p?.trackingId)).join("|");
 if(pagesSeen.has(fingerprint))return json({error:"Darío repitió una página; no se verificaron ausencias"},502);
 pagesSeen.add(fingerprint);
 for(const p of rows){const g=norm(p?.guideNumber),t=norm(p?.trackingId);if(!g||!t)return json({error:"El listado de Darío contiene identificadores incompletos; no se verificaron ausencias"},502);guias.add(g);trackings.add(t);count++;}
 if(expectedPages&&page===expectedPages){complete=true;break;}
 }
 if(!complete)return json({error:"No fue posible confirmar el listado completo de Darío"},502);
 const recepciones:any[]=[];
 for(let from=0;;from+=500){const {data,error}=await db.from("global_connection_recepciones").select("id,almacen_id,tracking").order("id").range(from,from+499);if(error)throw error;recepciones.push(...(data||[]));if(!data||data.length<500)break;}
 const timestamp=new Date().toISOString();
 const rows=recepciones.filter(r=>norm(r.almacen_id)&&norm(r.tracking)).map(r=>{const byGuide=guias.has(norm(r.almacen_id)),byTracking=trackings.has(norm(r.tracking));return {recepcion_id:r.id,almacen_id:r.almacen_id,tracking:r.tracking,estado:byGuide||byTracking?"registrado":"no_encontrado",verificado_en:timestamp,fuente:"api",detalle:byGuide?"Guía encontrada en Darío":byTracking?"Tracking encontrado en Darío":"No encontrado en listado completo de Darío"};});
 // Positive matches from previous checks are retained if a provider list ever omits them.
 const previous=new Map();
 for(let from=0;;from+=500){const {data,error}=await db.from("global_connection_dario_verificaciones").select("recepcion_id,almacen_id,tracking,estado").order("recepcion_id").range(from,from+499);if(error)throw error;for(const r of data||[])previous.set(r.recepcion_id,r);if(!data||data.length<500)break;}
 const updates=rows.filter(r=>{const old=previous.get(r.recepcion_id);return !(r.estado==="no_encontrado"&&old?.estado==="registrado"&&norm(old.almacen_id)===norm(r.almacen_id)&&norm(old.tracking)===norm(r.tracking));});
 // One upsert preserves all-or-nothing behavior for this bounded reception set.
 if(updates.length>5000)return json({error:"Demasiadas recepciones para una sola verificación"},413);
 if(updates.length){const {error}=await db.from("global_connection_dario_verificaciones").upsert(updates,{onConflict:"recepcion_id"});if(error)throw error;}
 return json({ok:true,totalDario:count,verificadas:updates.length,registrados:updates.filter(r=>r.estado==="registrado").length,noEncontrados:updates.filter(r=>r.estado==="no_encontrado").length,conservados:rows.length-updates.length,verificadoEn:timestamp});
 }catch(e){console.error("Error en verificación Darío",e instanceof Error?e.name:"Error");return json({error:"No se pudo completar la verificación con Darío. Se mantienen las verificaciones anteriores."},502);}
});