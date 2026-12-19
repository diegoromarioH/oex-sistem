import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, PackageSearch, CheckCircle2, AlertTriangle, History } from "lucide-react";
import { importarLecturaGlobalConnection, listarRecepcionesGlobal, listarRunsGlobal, sincronizarGlobalConnection } from "../../services/globalConnectionService";
import { conexionGlobalEntrante, lectorGlobal, recibirLecturaGlobal } from "../../utils/globalConnectionBrowser";
import "../../styles/GlobalConnection.css";
import GlobalConnectionExport from "./GlobalConnectionExport";
import GlobalConnectionRegister from "./GlobalConnectionRegister";

export default function GlobalConnection({clientes=[],auth,mostrarToast,cargarDatos}){
 const [recepciones,setRecepciones]=useState([]),[runs,setRuns]=useState([]),[cargando,setCargando]=useState(true),[sync,setSync]=useState(false);
 const [progreso,setProgreso]=useState(null);
 const [lectura,setLectura]=useState("");
 const [importando,setImportando]=useState(false);
 const [copiado,setCopiado]=useState(false);
 const [ultimoResultado,setUltimoResultado]=useState(null);
 const [ultimaImportacion,setUltimaImportacion]=useState(()=>localStorage.getItem("oex_global_ultima_importacion")||"");
 const [lecturaDirecta, setLecturaDirecta] = useState(null);
 const [esperandoLectura, setEsperandoLectura] = useState(() => Boolean(conexionGlobalEntrante()));
 const importandoRef = useRef(false);
 useEffect(() => {
   if (!conexionGlobalEntrante()) return;
   return recibirLecturaGlobal((items) => {
     setLecturaDirecta(items);
     setEsperandoLectura(false);
   });
 }, []);

 const copiarLector=async()=>{try{await navigator.clipboard.writeText(lectorGlobal());localStorage.setItem("oex_global_lector_version","2026-12-18-logistica-v3");setCopiado(true);mostrarToast?.("Lector copiado. Ahora créalo como marcador en Chrome.","success");setTimeout(()=>setCopiado(false),2500)}catch{mostrarToast?.("Chrome no permitió copiar el lector.","error")}};
 const importarLectura = async (itemsDirectos) => {
   if (importandoRef.current) return;
   importandoRef.current = true;
   setImportando(true);
   try {
     const raw = lectura.trim();
     if (!itemsDirectos && (/^javascript:/i.test(raw) || raw.includes("OEX Sync"))) {
       throw new Error("Pegaste el lector. Ejecuta el marcador OEX Sync en Global Connection y luego pega la lectura.");
     }
     const items = itemsDirectos || JSON.parse(raw);
     const resultado = await importarLecturaGlobalConnection(items, auth);
     setUltimoResultado(resultado);
     const importadoEn = new Date().toISOString();
     setUltimaImportacion(importadoEn);
     localStorage.setItem("oex_global_ultima_importacion", importadoEn);
     const cambios = (resultado.detalle || []).filter((d) => String(d.accion || "").includes("_a_"));
     mostrarToast?.(cambios.length
       ? `Importación lista: ${cambios.length} cambiaron de estado. Revisa el detalle abajo.`
       : `Lectura importada: sin cambios de estado · ${resultado.nuevos} nuevos`, "success");
     if (itemsDirectos) setLecturaDirecta(null);
     else setLectura("");
     await Promise.all([cargar(), cargarDatos?.()]);
   } catch (error) {
     mostrarToast?.(error.message || "Lectura inválida.", "error");
   } finally {
     importandoRef.current = false;
     setImportando(false);
   }
 };

 const cargar=async()=>{setCargando(true);try{const [r,h]=await Promise.all([listarRecepcionesGlobal(),listarRunsGlobal()]);setRecepciones(r);setRuns(h)}catch(e){mostrarToast?.(e.message,"error")}finally{setCargando(false)}};
 useEffect(()=>{cargar()},[]);
 const pendientes=useMemo(()=>recepciones.filter(x=>x.estado==="sin_asignar"),[recepciones]);
 const sincronizar=async()=>{setSync(true);setProgreso({procesados:0,total:0,lote:0});try{const r=await sincronizarGlobalConnection({onProgress:setProgreso});mostrarToast?.(`Global Connect: ${r.prealertasConfirmadas} prealertas confirmadas · ${r.sinAsignarNuevos} nuevos sin asignar`,"success");await Promise.all([cargar(),cargarDatos?.()])}catch(e){mostrarToast?.(e.message,"error")}finally{setSync(false);setProgreso(null)}};
 const last=runs[0];
 return <div className="gc-page">
  <section className="gc-hero"><div><span className="gc-eyebrow">Recepción Miami</span><h2>Global Connection</h2><p>Confirma prealertas recibidas y organiza paquetes que todavía no tienen cliente asignado.</p></div></section>
  {last&&<section className="gc-summary"><div><CheckCircle2 size={18}/><span>Última sincronización</span></div><strong>{last.total_detectados} detectados</strong><span>{last.prealertas_confirmadas} prealertas confirmadas</span><span>{last.sin_asignar_nuevos} nuevos sin asignar</span><span>{last.actualizados_sin_regresion} sin retroceder estado</span>{last.errores>0&&<span className="gc-warning">{last.errores} errores</span>}</section>}
  <div className="gc-kpis"><div><PackageSearch/><span>Por asignar</span><strong>{pendientes.length}</strong></div><div><CheckCircle2/><span>Coincidencias</span><strong>{recepciones.filter(x=>x.estado==="coincidencia").length}</strong></div><div><History/><span>Asignados manualmente</span><strong>{recepciones.filter(x=>x.estado==="asignado").length}</strong></div></div>
  <section className="gc-panel">
    <h3>Enviar paquetes desde Global Connection</h3>
    {ultimaImportacion && <p>Última importación: {new Date(ultimaImportacion).toLocaleString()}</p>}
    <p>Actualiza el marcador de Chrome para extraer peso, medidas, bultos y volumen. Después, abre Almacén y pulsa el marcador.</p>
    <div className="gc-export-actions"><a className="btn btn-secondary" href="https://gc.cargotrack.net/appl2.0/agent/whs.asp" target="_blank" rel="noopener noreferrer">Abrir Global Connection</a></div>
    <a
      className="btn btn-secondary"
      draggable
      ref={(link) => link?.setAttribute("href", lectorGlobal(window.location.origin))}
      onClick={(event) => event.preventDefault()}
    >Enviar a OEX</a>
    {esperandoLectura && <p role="status">Esperando los paquetes de Global Connection…</p>}
    {lecturaDirecta && (
      <div className="gc-history mt-8">
        <h4>Vista previa · {lecturaDirecta.length} paquetes</h4>
        {lecturaDirecta.map((item) => (
          <div className="gc-detail" key={item.almacen_id}>
            <code>{item.tracking}</code>
            <span>Almacén {item.almacen_id} · Miami: {item.fecha_miami || "Sin fecha"} · {item.instrucciones_global || "Sin instrucciones"}{item.logistica_global?.filas?.length ? ` · ${item.logistica_global.filas.length} detalle(s) logísticos` : " · Sin detalle logístico"}</span>
          </div>
        ))}
        <div className="gc-assign">
          <button type="button" className="btn btn-primary" disabled={importando} onClick={() => importarLectura(lecturaDirecta)}>
            {importando ? "Importando…" : "Importar paquetes"}
          </button>
          <button type="button" className="btn btn-ghost" disabled={importando} onClick={() => setLecturaDirecta(null)}>Descartar</button>
        </div>
      </div>
    )}
    <details className="mt-8">
      <summary>Importar manualmente</summary>
      <p>Copia el lector y guárdalo como marcador OEX Sync. Ejecútalo en Almacén y pega aquí el resultado.</p>
      <div className="gc-assign">
        <button className="btn btn-secondary" type="button" onClick={copiarLector}>{copiado ? "✓ Lector copiado" : "Copiar lector OEX"}</button>
        <textarea value={lectura} onChange={(event) => setLectura(event.target.value)} placeholder="Pega aquí la lectura de OEX Sync…" rows={3} />
        <button className="btn btn-primary" type="button" onClick={() => importarLectura()} disabled={!lectura.trim() || importando}>Importar lectura</button>
      </div>
    </details>
  </section>
  {ultimoResultado&&<section className="gc-panel"><div className="gc-panel-head"><div><h3>Resultado de la última importación</h3><p>{ultimoResultado.total} leídos · {ultimoResultado.nuevos} nuevos · {ultimoResultado.actualizados||0} avanzaron · {ultimoResultado.sinCambios||0} sin cambios · {ultimoResultado.finalizados||0} finalizados · {ultimoResultado.errores} errores</p></div></div><div className="gc-history">{(ultimoResultado.detalle||[]).filter(d=>String(d.accion||"").includes("_a_")).length>0&&<div className="gc-state-changes"><b>Cambios de estado realizados</b>{(ultimoResultado.detalle||[]).filter(d=>String(d.accion||"").includes("_a_")).map((d,i)=><div className="gc-detail" key={`cambio-${i}`}><code>{d.tracking||"—"}</code><span>{d.anterior||"—"} → {d.final||"—"} · Almacén {d.almacenId||"—"}</span></div>)}</div>}{(ultimoResultado.detalle||[]).map((d,i)=><div className="gc-detail" key={i}><code>{d.tracking||"—"}</code><span>Almacén {d.almacenId||"—"}{d.cliente?` · Cliente: ${d.cliente}`:""} · Global: {d.statusGlobal||"Sin estado"} · OEX: {d.anterior?d.anterior+" → ":""}{d.final||"—"}{d.error?` · Error: ${d.error}`:""}</span></div>)}</div></section>}
  <GlobalConnectionExport recepciones={recepciones} cargando={cargando} mostrarToast={mostrarToast}/>
  <GlobalConnectionRegister recepciones={recepciones} clientes={clientes} auth={auth} cargando={cargando} mostrarToast={mostrarToast} onRegistered={()=>Promise.all([cargar(),cargarDatos?.()])}/>
  <section className="gc-panel"><div className="gc-panel-head"><div><h3>Historial de sincronización</h3><p>Resumen de lo que OEX hizo en Global Connect.</p></div></div><div className="gc-history">{runs.map(r=><details key={r.id}><summary><span>{new Date(r.creado_en).toLocaleString()}</span><b>{r.total_detectados} detectados · {r.prealertas_confirmadas} confirmados · {r.sin_asignar_nuevos} nuevos</b></summary><div className="gc-detail">{(r.detalle||[]).map((d,i)=><div key={i}><code>{d.tracking||d.almacenId||"—"}</code><span>{String(d.accion||"").replaceAll("_"," ")}</span></div>)}</div></details>)}</div>
  </section>
 </div>
}
