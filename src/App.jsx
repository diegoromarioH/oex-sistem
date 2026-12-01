// src/App.jsx
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./hooks/useAuth";
import { useDatosOEX } from "./hooks/useDatosOEX";
import { useTarifas } from "./hooks/useTarifas";
import { useConfiguracionOperativa } from "./hooks/useConfiguracionOperativa";
import { useEmpresa } from "./hooks/useEmpresa";
import { useToast } from "./hooks/useToast";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Paqueteria from "./pages/paqueteria/Paqueteria";
import Finanzas from "./pages/finanzas/Finanzas";
import FinanzasReportes from "./pages/finanzas/FinanzasReportes";
import Clientes from "./pages/Clientes";
import Auditoria from "./pages/Auditoria";
import Configuracion from "./pages/Configuracion";
import EventosWeb from "./pages/EventosWeb";
import Recomendaciones from "./pages/Recomendaciones";
import Toast from "./components/Toast";
import SidebarNav from "./components/SidebarNav";
import GlobalSearch from "./components/GlobalSearch";
import GlobalCreateMenu from "./components/GlobalCreateMenu";
import logo from "./assets/logo.svg";
import "./styles/sidebar.css";
import { conexionGlobalEntrante } from "./utils/globalConnectionBrowser";
import { LayoutDashboard, Package, Wallet, Users, ShieldCheck, Settings, Receipt, PackagePlus, Bell, Truck, BarChart3, TrendingUp, TrendingDown, Landmark, Calculator, FileBarChart, Activity, BookOpen, Scale, ChevronRight, RefreshCw, PackageSearch, Handshake } from "lucide-react";

const MODULOS = [
  { id: "dashboard", label: "Inicio", color: "var(--mod-dashboard)", icon: LayoutDashboard },
  { id: "paqueteria", label: "Paquetería", color: "var(--mod-paqueteria)", icon: Package, submenu: [
    { subvista: "dashboard", label: "Dashboard", descripcion: "KPIs, filtros y recibos activos", icon: LayoutDashboard },
    { subvista: "lista", label: "Recibos", descripcion: "Generar recibos y consultar el historial", icon: Receipt },
    { subvista: "registrar", label: "Registrar tracking", descripcion: "Alta manual ligada a un cliente", icon: PackagePlus },
    { subvista: "prealertas", label: "Prealertas", descripcion: "Trackings sin confirmar de la landing", icon: Bell },
    { subvista: "activos", label: "Envíos activos", descripcion: "Trackings avanzando por el pipeline", icon: Truck },
    { subvista: "dario", label: "Darío Import", descripcion: "Comparar estados y pesos del proveedor", icon: RefreshCw },
    { subvista: "global", label: "Global Connect", descripcion: "Recepción Miami y paquetes sin asignar", icon: PackageSearch }
  ]},
  { id: "finanzas", label: "Finanzas", color: "var(--mod-finanzas)", icon: Wallet, submenu: [
    { subvista: "resumen", label: "Resumen", descripcion: "KPIs, balance y costos del mes", icon: BarChart3 },
    { subvista: "ingresos", label: "Ingresos", descripcion: "Otros ingresos fuera de ventas", icon: TrendingUp },
    { subvista: "gastos", label: "Gastos", descripcion: "Gastos operativos por categoría", icon: TrendingDown },
    { subvista: "proveedores", label: "Proveedores", descripcion: "Facturas y pagos a proveedores", icon: Truck },
    { subvista: "cuentas", label: "Cuentas", descripcion: "Catálogo contable y cajas/bancos", icon: Landmark },
    { subvista: "reportes", label: "Reportes", descripcion: "Reportes, estados, libro diario y glosario", icon: FileBarChart }
  ]},
  { id: "clientes", label: "Clientes", color: "var(--mod-clientes)", icon: Users },
  { id: "recomendaciones", label: "Recomendaciones", color: "#f97316", icon: Handshake },
  { id: "eventos", label: "Eventos web", color: "var(--mod-dashboard)", icon: Activity },
  { id: "auditoria", label: "Auditoría", color: "var(--mod-auditoria)", icon: ShieldCheck },
  { id: "configuracion", label: "Configuración", color: "var(--mod-configuracion)", icon: Settings }
];
const STORAGE_NAVEGACION = { vista: "oex_vista_actual", paqueteria: "oex_subvista_paqueteria", finanzas: "oex_subvista_finanzas" };
const vistaGuardadaValida = () => { const guardada = localStorage.getItem(STORAGE_NAVEGACION.vista); return MODULOS.some(m => m.id === guardada) ? guardada : "dashboard"; };
const subvistaGuardadaValida = (moduloId, fallback) => {
  const modulo = MODULOS.find((m) => m.id === moduloId);
  const key = moduloId === "paqueteria" ? STORAGE_NAVEGACION.paqueteria : STORAGE_NAVEGACION.finanzas;
  const guardada = localStorage.getItem(key);
  if (moduloId === "paqueteria" && guardada === "nuevo") return "lista";
  return modulo?.submenu?.some((s) => s.subvista === guardada) ? guardada : fallback;
};
const detectarTemaSistema = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";

export default function App() {
  const { session, usuarioActual, rol, autorizado, errorAuth, cargandoAuth, login, logout } = useAuth();
  const datos = useDatosOEX(autorizado ? session : null); const { tarifas, setTarifas } = useTarifas(autorizado); const { empresa, setEmpresa } = useEmpresa(autorizado); const { configOperativa, setConfigOperativa } = useConfiguracionOperativa(autorizado); const { toast, mostrarToast } = useToast();
  const [registroId, setRegistroId] = useState(null);
  const [vista, setVista] = useState(() => conexionGlobalEntrante() ? "paqueteria" : vistaGuardadaValida());
  const [subvistaPaqueteria, setSubvistaPaqueteria] = useState(() => conexionGlobalEntrante() ? "global" : subvistaGuardadaValida("paqueteria", "dashboard"));
  const [subvistaFinanzas, setSubvistaFinanzas] = useState(() => subvistaGuardadaValida("finanzas", "resumen"));
  useEffect(() => { localStorage.setItem(STORAGE_NAVEGACION.vista, vista); }, [vista]);
  useEffect(() => { localStorage.setItem(STORAGE_NAVEGACION.paqueteria, subvistaPaqueteria); }, [subvistaPaqueteria]);
  useEffect(() => { localStorage.setItem(STORAGE_NAVEGACION.finanzas, subvistaFinanzas); }, [subvistaFinanzas]);
  const irAPrealertas = () => { setVista("paqueteria"); setSubvistaPaqueteria("prealertas"); };
  const navegarA = (moduloId, subvista, id = null) => { setRegistroId(id); setVista(moduloId); if (moduloId === "paqueteria") setSubvistaPaqueteria(subvista || "dashboard"); if (moduloId === "finanzas") setSubvistaFinanzas(subvista || "resumen"); setSidebarAbiertoMovil(false); };
  useEffect(() => {
    const navegarDesdeContenido = (evento) => {
      const { modulo, subvista } = evento.detail || {};
      if (modulo) navegarA(modulo, subvista);
    };
    window.addEventListener("oex:navegar", navegarDesdeContenido);
    return () => window.removeEventListener("oex:navegar", navegarDesdeContenido);
  }, []);
  const [tema, setTema] = useState(() => localStorage.getItem("oex_tema") || "system");
  const [temaSistema, setTemaSistema] = useState(detectarTemaSistema);
  useEffect(() => { const media=window.matchMedia?.("(prefers-color-scheme: dark)"); if(!media)return; const cambio=e=>setTemaSistema(e.matches?"dark":"light"); media.addEventListener?.("change",cambio); return()=>media.removeEventListener?.("change",cambio); },[]);
  const temaResuelto=tema==="system"?temaSistema:tema;
  const [sidebarColapsado, setSidebarColapsado] = useState(() => localStorage.getItem("oex_sidebar_colapsado") === "1"); const [sidebarAbiertoMovil, setSidebarAbiertoMovil] = useState(false);
  const botonMenu = useRef(null);
  const cerrarMenuMovil = () => {
    setSidebarAbiertoMovil(false);
    requestAnimationFrame(() => botonMenu.current?.focus());
  };
  useEffect(() => {
    const media = window.matchMedia("(max-width: 860px)");
    const cerrarEnEscritorio = (evento) => {
      if (!evento.matches) setSidebarAbiertoMovil(false);
    };
    media.addEventListener("change", cerrarEnEscritorio);
    return () => media.removeEventListener("change", cerrarEnEscritorio);
  }, []);
  useEffect(() => {
    if (sidebarAbiertoMovil) document.getElementById("cerrar-menu-movil")?.focus();
  }, [sidebarAbiertoMovil]);
  const toggleSidebarColapsado = () => setSidebarColapsado(actual => { const nuevo = !actual; localStorage.setItem("oex_sidebar_colapsado", nuevo ? "1" : "0"); return nuevo; });
  const cambiarTema = nuevo => { setTema(nuevo); localStorage.setItem("oex_tema", nuevo); };
  if (cargandoAuth) return <div className="page">Verificando acceso…</div>;
  if (!session) return <Login onLogin={login} />;
  if (!autorizado) return <Login bloqueado errorInicial={errorAuth} onLogout={logout} />;
  const auth = { session, usuarioActual };
  const moduloActivo = MODULOS.find((m) => m.id === vista);
  const subvistaMenuPaqueteria = subvistaPaqueteria === "nuevo" ? "lista" : subvistaPaqueteria;
  const subvistaActiva = vista === "paqueteria" ? subvistaMenuPaqueteria : vista === "finanzas" ? subvistaFinanzas : null;
  const itemActivo = moduloActivo?.submenu?.find(item => item.subvista === subvistaActiva);
  const propsFinanzas = { pedidos:datos.pedidos, envios:datos.envios, gastos:datos.gastos, ingresos:datos.ingresos, clientes:datos.clientes, prealertas:datos.prealertas, proveedores:datos.proveedores, facturasProveedor:datos.facturasProveedor, cuentasContables:datos.cuentasContables, cuentasDinero:datos.cuentasDinero, balanceApertura:datos.balanceApertura, fechaApertura:datos.fechaApertura, configOperativa, empresa, rol, auth, mostrarToast, cargarDatos:datos.cargarDatos };
  return <div className="app-shell app-shell--sidebar" data-theme={temaResuelto} style={{ "--module-color": moduloActivo?.color }}>
    {sidebarAbiertoMovil && <div className="sidebar-backdrop" onClick={cerrarMenuMovil} />}
    <SidebarNav modulos={MODULOS} vistaActiva={vista} subvistaActiva={subvistaActiva} onNavigate={navegarA} colapsado={sidebarColapsado && !sidebarAbiertoMovil} onToggleColapso={toggleSidebarColapsado} abiertoMovil={sidebarAbiertoMovil} onCloseMobile={cerrarMenuMovil} brand={<img src={logo} alt="OEX" />} brandLabel="OEX Sistema" />
    <div className="main-column" inert={sidebarAbiertoMovil}><div className="topbar-mini"><button ref={botonMenu} type="button" className="hamburger" aria-expanded={sidebarAbiertoMovil} aria-controls="menu-principal" onClick={() => setSidebarAbiertoMovil(true)} aria-label="Abrir menú"><svg width="18" height="18" viewBox="0 0 18 18"><path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></button><nav className="current-location" aria-label="Ubicación actual"><button type="button" onClick={() => navegarA(vista)}>{moduloActivo?.label}</button>{itemActivo && <><ChevronRight size={14} aria-hidden="true" /><span>{itemActivo.label}</span></>}</nav><GlobalSearch clientes={datos.clientes} prealertas={datos.prealertas} envios={datos.envios} onNavigate={navegarA} /><GlobalCreateMenu onNavigate={navegarA} /><div className="segment topbar-account"><span className="badge badge-neutral">{usuarioActual?.nombre || usuarioActual?.email} · {rol}</span><button className="btn btn-ghost" onClick={logout}>Salir</button></div></div><div className="mobile-location" aria-label="Ubicación actual"><button type="button" onClick={() => navegarA(vista)}>{moduloActivo?.label}</button>{itemActivo && <><ChevronRight size={13} aria-hidden="true" /><span>{itemActivo.label}</span></>}</div>
      {vista === "dashboard" && <Dashboard pedidos={datos.pedidos} envios={datos.envios} gastos={datos.gastos} prealertas={datos.prealertas} proveedores={datos.proveedores} facturasProveedor={datos.facturasProveedor} configOperativa={configOperativa} empresa={empresa} cuentasDinero={datos.cuentasDinero} auth={auth} mostrarToast={mostrarToast} cargarDatos={datos.cargarDatos} setVista={setVista} irAPrealertas={irAPrealertas} />}
      {vista === "paqueteria" && <Paqueteria registroId={registroId} envios={datos.envios} prealertas={datos.prealertas} facturasProveedor={datos.facturasProveedor} auditLog={datos.auditLog} clientes={datos.clientes} proveedores={datos.proveedores} rol={rol} tarifas={tarifas} configOperativa={configOperativa} empresa={empresa} cuentasDinero={datos.cuentasDinero} auth={auth} mostrarToast={mostrarToast} cargarDatos={datos.cargarDatos} vistaInicial={subvistaPaqueteria} onNavigate={navegarA} />}
      {vista === "finanzas" && (
        <Finanzas {...propsFinanzas} vistaInicial={subvistaFinanzas} onVistaChange={setSubvistaFinanzas}>
          {subvistaFinanzas === "reportes" && <FinanzasReportes {...propsFinanzas} />}
        </Finanzas>
      )}
      {vista === "clientes" && <Clientes key={registroId ?? "lista"} clienteInicialId={registroId} clientes={datos.clientes} pedidos={datos.pedidos} envios={datos.envios} empresa={empresa} tarifas={tarifas} rol={rol} auth={auth} mostrarToast={mostrarToast} cargarDatos={datos.cargarDatos} />}
      {vista === "recomendaciones" && <Recomendaciones rol={rol} auth={auth} mostrarToast={mostrarToast} />}
      {vista === "eventos" && <EventosWeb />}
      {vista === "auditoria" && <Auditoria auditLog={datos.auditLog} />}
      {vista === "configuracion" && <Configuracion tarifas={tarifas} setTarifas={setTarifas} configOperativa={configOperativa} setConfigOperativa={setConfigOperativa} empresa={empresa} setEmpresa={setEmpresa} cuentasDinero={datos.cuentasDinero} proveedores={datos.proveedores} auth={auth} rol={rol} tema={tema} setTema={cambiarTema} mostrarToast={mostrarToast} cargarDatos={datos.cargarDatos} />}
      <Toast toast={toast} />
    </div>
  </div>;
}
