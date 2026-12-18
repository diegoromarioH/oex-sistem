// Standalone so the same parser can run inside the authorized Global Connection tab.
export function leerDetalleLogisticoGlobal(doc) {
  const norm = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[:.]$/, "");
  const text = cell => String(cell?.textContent || "").trim();
  const field = (...labels) => {
    for (const el of doc.querySelectorAll("td,th,label")) {
      if (!labels.some(label => norm(text(el)) === norm(label))) continue;
      const cell = el.closest("td,th");
      if (!cell) continue;
      let next = cell.nextElementSibling;
      for (let i = 0; next && i < 2; i++, next = next.nextElementSibling) {
        const input = next.querySelector("input:not([type=hidden]),textarea,select");
        if (input) {
          const value = String(input.selectedOptions?.[0]?.text || input.value || "").trim();
          if (value) return value;
        } else if (text(next) && i === 0) break;
      }
    }
    return null;
  };
  const number = (value, pattern) => {
    const m = String(value || "").match(pattern);
    if (!m) return null;
    const n = Number(m[1].replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const rows = [];
  for (const table of doc.querySelectorAll("table")) {
    const trs = [...table.rows];
    for (let i = 0; i < trs.length; i++) {
      const heads = [...trs[i].cells].map(c => norm(text(c)));
      const index = {
        b: heads.findIndex(h => ["bultos", "pieces", "bundles"].includes(h)),
        d: heads.findIndex(h => ["medidas", "dimensions"].includes(h)),
        w: heads.findIndex(h => ["peso", "weight"].includes(h)),
        v: heads.findIndex(h => ["volumen", "volume"].includes(h)),
        u: heads.findIndex(h => ["unid", "unidades", "units"].includes(h)),
        s: heads.findIndex(h => ["estado", "status"].includes(h)),
      };
      if ([index.b,index.d,index.w,index.v,index.u].some(n => n < 0)) continue;
      for (const tr of trs.slice(i+1)) {
        const cells = [...tr.cells];
        if (cells.length <= Math.max(index.b,index.d,index.w,index.v,index.u)) break;
        const bultos = text(cells[index.b]);
        const medidas = text(cells[index.d]);
        const peso = number(text(cells[index.w]), /^(\d+(?:[.,]\d+)?)\s*(?:LB|LBS|POUNDS?)\b/i);
        const volumen = number(text(cells[index.v]), /^(\d+(?:[.,]\d+)?)\s*(?:CF|FT³|FT3|CUBIC FEET)\b/i);
        const unidades = number(text(cells[index.u]), /^(\d+)$/);
        const cantidad = number(bultos, /^(\d+)(?:\s|$)/);
        if (cantidad === null && peso === null && !medidas) break;
        if (cantidad === null && peso === null) break;
        const d = medidas.match(/^\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(?:in|")?\s*$/i);
        const dimensiones = d ? d.slice(1).map(v => Number(v.replace(",", "."))) : null;
        const embalaje = /\b(box(?:es)?|caja[s]?)\b/i.test(bultos) ? 1 : /\b(bag[s]?|bolsa[s]?)\b/i.test(bultos) ? 2 : null;
        rows.push({ bultos: cantidad, peso_lb: peso, volumen_cf: volumen, unidades, medidas, dimensiones, embalaje, estado: text(cells[index.s]) || null });
      }
      if (rows.length) break;
    }
    if (rows.length) break;
  }
  return {
    descripcion: field("Descripción", "Description"),
    transportista: field("Carrier", "Transportista"),
    instrucciones: field("Instrucciones", "Instructions"),
    filas: rows,
  };
}

export function normalizarLogisticaGlobal(value) {
  if (!value || typeof value !== "object") return null;
  const text = v => typeof v === "string" ? v.trim().slice(0, 500) || null : null;
  const num = v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  const filas = Array.isArray(value.filas) ? value.filas.slice(0, 100).filter(v => v && typeof v === "object").map(v => ({
    bultos: num(v.bultos), peso_lb: num(v.peso_lb), volumen_cf: num(v.volumen_cf), unidades: num(v.unidades),
    medidas: text(v.medidas), dimensiones: Array.isArray(v.dimensiones) && v.dimensiones.length === 3 && v.dimensiones.every(n => num(n) !== null && n > 0) ? v.dimensiones : null,
    embalaje: [1, 2].includes(v.embalaje) ? v.embalaje : null, estado: text(v.estado),
  })) : [];
  const result = { descripcion: text(value.descripcion), transportista: text(value.transportista), instrucciones: text(value.instrucciones), filas };
  return filas.length || result.descripcion || result.transportista || result.instrucciones ? result : null;
}

export function combinarLogisticaGlobal(anterior, lectura) {
  const nuevo = normalizarLogisticaGlobal(lectura);
  if (!nuevo) return anterior || undefined;
  return {
    ...anterior,
    ...Object.fromEntries(Object.entries(nuevo).filter(([k, v]) => k === "filas" ? v.length > 0 : v !== null)),
  };
}
