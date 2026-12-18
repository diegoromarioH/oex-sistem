import template from "./globalConnectionTemplate.js";

export const COLUMNAS_GLOBAL = ["GuideNumber","TrackingId","Carrier","Description","ShipmentTypeCode","PackageTypeCode","Bundles","VolumenCf","WeightLb","LengthIn","HeightIn","WidthIn","Units","Amount"];
const positive = n => typeof n === "number" && Number.isFinite(n) && n > 0;
const sum = (rows, key) => rows.length && rows.every(r => typeof r[key] === "number" && Number.isFinite(r[key])) ? rows.reduce((n,r)=>n+r[key],0) : "";
export function datosExportacionGlobal(r, tipoEditado) {
  const l = r.detalle?.logistica_global || {};
  const rows = l.filas || [];
  const single = rows.length === 1 ? rows[0] : null;
  const t = r.tracking_registro || {};
  const tipo = String(l.instrucciones || r.detalle?.instrucciones_global || t.tipo_envio || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  const peso = sum(rows,"peso_lb");
  const embalajes = rows.map(row=>row.embalaje).filter(code=>[1,2].includes(code));
  // Bolsa por defecto cuando el proveedor no identifica el embalaje.
  // Si hay embalajes explícitos pero discrepantes o parciales, revisar manualmente.
  const embalaje = !embalajes.length ? 2 : embalajes.length===rows.length && new Set(embalajes).size===1 ? embalajes[0] : "";
  const nombre = [r.detalle?.referencia_global, r.nombre_global, r.cliente_nombre, l.descripcion].find(v=>typeof v==="string" && v.trim())?.trim() || "";
  const tipoEnvio = tipoEditado ?? (/AEREO|AIR/.test(tipo) ? 2 : /MARITIMO|SEA|OCEAN/.test(tipo) ? 1 : "");
  const modalidad = Number(tipoEnvio)===2 ? "AÉREO" : Number(tipoEnvio)===1 ? "MARÍTIMO" : "";
  const descripcion = [nombre, modalidad].filter(Boolean).join(" - ");
  const courier = [l.transportista, t.courier].map(v=>typeof v==="string"?v.trim():"").find(v=>v&&!/^(?:n\/?a|—|-|sin datos|sin courier)$/i.test(v)) || "N/A";
  return {
    GuideNumber: r.almacen_id || "", TrackingId: r.tracking || "",
    Carrier: courier, Description: descripcion,
    ShipmentTypeCode: tipoEnvio,
    PackageTypeCode: embalaje,
    Bundles: sum(rows,"bultos"), VolumenCf: sum(rows,"volumen_cf") === "" ? 0 : sum(rows,"volumen_cf"),
    WeightLb: positive(peso) ? peso : positive(Number(t.peso)) ? Number(t.peso) : "",
    LengthIn: single?.dimensiones?.[0] ?? "", HeightIn: single?.dimensiones?.[2] ?? "", WidthIn: single?.dimensiones?.[1] ?? "",
    Units: sum(rows,"unidades"), Amount: 0,
  };
}

const numeric = new Set(COLUMNAS_GLOBAL.slice(4));
const integer = new Set(["ShipmentTypeCode","PackageTypeCode","Bundles","Units"]);
export function erroresExportacionGlobal(row) {
  const errors=[];
  if (!String(row.GuideNumber ?? "").trim() || !/^\d+$/.test(String(row.GuideNumber).trim())) errors.push("GuideNumber");
  if (!String(row.TrackingId ?? "").trim()) errors.push("TrackingId");
  for (const key of numeric) {
    const val=row[key], n=Number(val);
    const optionalZero=["VolumenCf","Amount"].includes(key);
    if (val==="" || val===null || val===undefined || !Number.isFinite(n) || (optionalZero ? n<0 : n<=0) || (integer.has(key) && !Number.isInteger(n)) || (["ShipmentTypeCode","PackageTypeCode"].includes(key) && ![1,2].includes(n))) errors.push(key);
  }
  return errors;
}
const escapeXml = value => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");

// Preserve every original template part, including the Instructions sheet,
// styles, workbook and relationships, replacing only the sample data rows.
function worksheet(rows) {
  const original=template["xl/worksheets/sheet1.xml"];
  const header=original.match(/<x:row r="1">[\s\S]*?<\/x:row>/)[0];
  const data=rows.map((row,i)=>{
    const rowNo=i+2;
    return '<x:row r="'+rowNo+'">'+COLUMNAS_GLOBAL.map((key,col)=>{
      const ref=String.fromCharCode(65+col)+rowNo;
      const value=key==="Carrier" ? String(row[key]??"").trim()||"N/A" : row[key];
      // Preserve long identifiers exactly. Numeric GuideNumber follows the supplied
      // template only when it can be represented without losing digits/leading zeroes.
      const isNumber=numeric.has(key) || (key==="GuideNumber" && /^(0|[1-9]\d{0,14})$/.test(String(value)));
      return '<x:c r="'+ref+'" t="'+(isNumber?'n':'str')+'" s="2"><x:v>'+escapeXml(isNumber?Number(value):value)+'</x:v></x:c>';
    }).join("")+'</x:row>';
  }).join("");
  return original.replace(/<x:sheetData>[\s\S]*?<\/x:sheetData>/,()=>'<x:sheetData>'+header+data+'</x:sheetData>').replace(/A1:N2/g,'A1:N'+(rows.length+1));
}

// Small ZIP "store" encoder: XLSX is a ZIP of XML files. No new dependency.
const crcTable=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
function zipStore(parts) {
  const encoder=new TextEncoder(), chunks=[], directory=[];
  let offset=0, centralSize=0;
  for(const [name,content] of Object.entries(parts)){
    const filename=encoder.encode(name), bytes=encoder.encode(content), crc=crc32(bytes);
    const local=new Uint8Array(30+filename.length), l=new DataView(local.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,bytes.length,true);l.setUint32(22,bytes.length,true);l.setUint16(26,filename.length,true);local.set(filename,30);
    const central=new Uint8Array(46+filename.length), c=new DataView(central.buffer);
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(14,33,true);c.setUint32(16,crc,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);c.setUint16(28,filename.length,true);c.setUint32(42,offset,true);central.set(filename,46);
    chunks.push(local,bytes);directory.push(central);offset+=local.length+bytes.length;centralSize+=central.length;
  }
  const end=new Uint8Array(22), e=new DataView(end.buffer);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,directory.length,true);e.setUint16(10,directory.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...chunks,...directory,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
export function generarExcelGlobal(rows) {
  if(!rows.length) throw new Error("Selecciona al menos un paquete.");
  if(rows.some(r=>erroresExportacionGlobal(r).length)) throw new Error("Completa los datos pendientes de los paquetes seleccionados.");
  const ids=rows.map(r=>String(r.GuideNumber).trim());
  if(new Set(ids).size!==ids.length) throw new Error("Hay números de guía repetidos.");
  return zipStore({...template,"xl/worksheets/sheet1.xml":worksheet(rows)});
}
export function descargarExcelGlobal(rows) {
  const blob=generarExcelGlobal(rows), url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url;a.download="Plantilla_Carga_Masiva_OEX_"+new Date().toISOString().slice(0,10)+".xlsx";
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
