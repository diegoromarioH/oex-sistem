// src/pages/paqueteria/PaqueteriaRecibo.jsx
import { useMemo, useState } from "react";
import { numero } from "../../utils/numero";
import { generarRecibo } from "../../services/trackingsService";
import { generarDetalleEnvio } from "../../services/pdfService";
import { perfilEstandarDestino, tarifaDesdePerfil } from "../../utils/calculosPaqueteria";
import ClienteSelector from "../../components/ClienteSelector";
import TarifaSelect from "../../components/TarifaSelect";
import { badgeEstado, esEstadoDisponibleParaRecibo } from "../../utils/estadosEnvio";
import { useFeriadosNicaragua } from "../../hooks/useFeriadosNicaragua";

export default function PaqueteriaRecibo({ prealertas, clientes, tarifas, proveedores = [], configOperativa, empresa, auth, mostrarToast, cargarDatos, onVerRecibo }) {
  const [clienteId, setClienteId] = useState(null);
  const [clienteNombre, setClienteNombre] = useState("");
  const [clienteTelefono, setClienteTelefono] = useState("");
  const [generando, setGenerando] = useState(false);
  const [reciboCreado, setReciboCreado] = useState(null);
  const feriados = useFeriadosNicaragua();

  const clienteSeleccionado = clientes.find((c) => c.id === clienteId) || null;

  const trackingsListos = useMemo(() => {
    if (!clienteSeleccionado) return [];
    return prealertas.filter((t) =>
      t.clienteId === clienteSeleccionado.id &&
      esEstadoDisponibleParaRecibo(t.estado, t.destino) &&
      numero(t.peso) > 0 &&
      !t.envioId
    );
  }, [prealertas, clienteSeleccionado]);

  const gruposPorDestino = useMemo(() => {
    const mapa = {};
    trackingsListos.forEach((t) => {
      const clave = `${t.destino}|${t.estado}`;
      if (!mapa[clave]) mapa[clave] = [];
      mapa[clave].push(t);
    });
    return mapa;
  }, [trackingsListos]);

  return (
    <div className="card recibo-formulario-nuevo">
      <h3>Generar recibo</h3>
      <p>El recibo puede generarse desde <b>Bodega OEX</b>, aunque el pago al proveedor aún esté pendiente. Debe tener peso registrado y conservará el estado actual del paquete.</p>

      {reciboCreado && (
        <div className="segment mt-16">
          <strong role="status">Recibo {reciboCreado.numero} generado.</strong>
          <button type="button" className="btn btn-primary" disabled={generando} onClick={() => onVerRecibo(reciboCreado.id)}>Ver recibo</button>
        </div>
      )}

      <ClienteSelector
        clientes={clientes} clienteId={clienteId} nombre={clienteNombre} telefono={clienteTelefono}
        onEscribirNombre={setClienteNombre} onEscribirTelefono={setClienteTelefono}
        onSeleccionar={(c) => { setClienteId(c.id); setClienteNombre(c.nombre); setClienteTelefono(c.telefono); }}
      />

      {!clienteSeleccionado && <p className="mt-16">Selecciona un cliente existente de la lista para continuar.</p>}

      {clienteSeleccionado && trackingsListos.length === 0 && (
        <p className="mt-16">{clienteSeleccionado.nombre} no tiene trackings disponibles desde Bodega OEX con peso registrado.</p>
      )}

      {clienteSeleccionado && Object.entries(gruposPorDestino).map(([clave, trackings]) => {
        const [destino, estadoActual] = clave.split("|");
        return (
        <GrupoRecibo
          key={clave}
          cliente={clienteSeleccionado}
          destino={destino}
          estadoActual={estadoActual}
          trackings={trackings}
          tarifas={tarifas}
          proveedores={proveedores}
          configOperativa={configOperativa}
          empresa={empresa}
          auth={auth}
          mostrarToast={mostrarToast}
          cargarDatos={cargarDatos}
          onReciboCreado={setReciboCreado}
          generando={generando}
          setGenerando={setGenerando}
        />
        );
      })}
    </div>
  );
}

function GrupoRecibo({ cliente, destino, estadoActual, trackings, tarifas, proveedores, configOperativa, empresa, auth, mostrarToast, cargarDatos, onReciboCreado, generando, setGenerando, feriados }) {
  const [tarifaPerfil, setTarifaPerfil] = useState(perfilEstandarDestino(destino));
  const [tarifaPersonalizada, setTarifaPersonalizada] = useState("");
  const [descuento, setDescuento] = useState("");
  const [gastosExtras, setGastosExtras] = useState("");
  const [nota, setNota] = useState("");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [seleccionados, setSeleccionados] = useState(() => new Set(trackings.map((t) => t.id)));

  const toggle = (id) => setSeleccionados((prev) => {
    const nuevo = new Set(prev);
    if (nuevo.has(id)) nuevo.delete(id); else nuevo.add(id);
    return nuevo;
  });

  const trackingsIncluidos = trackings.filter((t) => seleccionados.has(t.id));
  const totalLibras = trackingsIncluidos.reduce((a, t) => a + numero(t.peso), 0);
  const bruto = trackingsIncluidos.reduce(
    (a, t) => a + numero(t.peso) * tarifaDesdePerfil(tarifas, tarifaPerfil, t.tipoEnvio, tarifaPersonalizada),
    0
  );
  const total = Math.max(bruto - numero(descuento), 0);

  const [errorRecibo, setErrorRecibo] = useState("");

  const generar = async () => {
    setErrorRecibo("");
    if (trackingsIncluidos.length === 0) {
      setErrorRecibo("Selecciona al menos un tracking.");
      return;
    }
    setGenerando(true);
    try {
      const { numeroRecibo, envio } = await generarRecibo({
        cliente, trackings: trackingsIncluidos, tarifas, tarifaPerfil, tarifaPersonalizada, descuento, gastosExtras, nota, fecha, proveedores, configOperativa, auth
      });
      const envioPDF = {
        ...envio,
        numero: envio.numero_envios,
        destino: envio.lugar,
        tipoEnvio: envio.tipo_envios,
        clienteCodigo: envio.cliente_codigo,
        totalLibras: envio.total_libras,
        tarifaPerfil: envio.tarifa_perfil,
        tarifaPersonalizada: envio.tarifa_personalizada,
        gastosExtras: envio.gastos_extras,
        costoInternoTotal: envio.costo_interno_total,
        gananciaReal: envio.ganancia_real,
        fechaISO: envio.fecha,
        fechaDisponibleRetiro: envio.fecha_disponible_retiro || null,
        feriados,
        tiemposEntrega: configOperativa?.tiemposEntrega || null,
        trackings: (envio.trackings || []).map((t) => ({ ...t, codigo: t.codigo || t.tracking }))
      };
      onReciboCreado({ id: envio.id, numero: numeroRecibo });
      try {
        generarDetalleEnvio(envioPDF, tarifas, empresa);
      } catch {
        mostrarToast("El recibo se guardó. Puedes descargar el PDF desde Ver recibo.", "warning");
      }
      await cargarDatos().catch(() => {
        mostrarToast("El recibo se guardó. Recarga la página si todavía no aparece en la lista.", "warning");
      });
    } catch (err) {
      setErrorRecibo(err.message || "No se pudo generar el recibo.");
    } finally {
      setGenerando(false);
    }
  };

  return (
    <div className="mt-16" style={{ borderTop: "1px solid #D8DADD", paddingTop: 16 }}>
      <h4>{destino} — {trackings.length} tracking(s) · {estadoActual}</h4>
      <div className="mini-tracking-list">
        {trackings.map((t) => (
          <label key={t.id} className="mini-tracking-row" style={{ cursor: "pointer" }}>
            <input type="checkbox" checked={seleccionados.has(t.id)} onChange={() => toggle(t.id)} />
            <b>{t.tracking || t.almacenId || "Sin código"}</b>
            <span className="badge badge-neutral">{t.tipoEnvio}</span>
            <span>{numero(t.peso).toFixed(2)} lb</span>
            <span className={`badge ${badgeEstado(t.estado)}`}>{t.estado}</span>
            {t.nota && <small title={t.nota}>Nota: {t.nota}</small>}
          </label>
        ))}
      </div>

      <div className="form-grid mt-16">
        <label>
          <span className="field-label">Fecha del recibo</span>
          <input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
        </label>
        <TarifaSelect tarifas={tarifas} destino={destino} value={tarifaPerfil} onChange={setTarifaPerfil} />
        {tarifaPerfil === "personalizada" && (
          <label>
            <span className="field-label">Tarifa personalizada ($/lb)</span>
            <input className="input" type="number" value={tarifaPersonalizada} onChange={(e) => setTarifaPersonalizada(e.target.value)} />
          </label>
        )}
        <label>
          <span className="field-label">Descuento ($)</span>
          <input className="input" type="number" value={descuento} onChange={(e) => setDescuento(e.target.value)} />
        </label>
        <label>
          <span className="field-label">Gastos extra ($)</span>
          <input className="input" type="number" value={gastosExtras} onChange={(e) => setGastosExtras(e.target.value)} />
        </label>
      </div>
      <textarea className="input" placeholder="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />

      <div className="grid-4 mt-16">
        <div className="metric"><b>Trackings incluidos</b><span className="metric-value">{trackingsIncluidos.length}</span></div>
        <div className="metric"><b>Peso total</b><span className="metric-value">{totalLibras.toFixed(1)} lb</span></div>
        <div className="metric"><b>Total a cobrar</b><span className="metric-value">${total.toFixed(2)}</span></div>
      </div>

      <div role="alert">{errorRecibo && <p className="badge badge-danger">{errorRecibo}</p>}</div>
      <button className="btn btn-primary mt-16" disabled={generando} onClick={generar}>
        {generando ? "Generando..." : `Generar recibo (${destino})`}
      </button>
    </div>
  );
}
