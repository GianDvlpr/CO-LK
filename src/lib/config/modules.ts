export type AppModule = {
  key: string;
  label: string;
  href: string;
  description: string;
  permission: string;
  phase: number;
};

export const appModules = [
  {
    key: "dashboard",
    label: "Analítica",
    href: "/dashboard",
    description: "Indicadores operativos, alertas y compromisos.",
    permission: "dashboard.read",
    phase: 1,
  },
  {
    key: "purchases",
    label: "Compras",
    href: "/dashboard/purchases",
    description: "Recepciones, aprobación, documentos e ingreso al kardex.",
    permission: "purchases.read",
    phase: 3,
  },
  {
    key: "inventory",
    label: "Almacén",
    href: "/dashboard/inventory",
    description: "Ítems, saldos, lotes, mínimos y movimientos.",
    permission: "inventory.read",
    phase: 2,
  },
  {
    key: "recipes",
    label: "Recetas",
    href: "/dashboard/recipes",
    description: "Versiones, rendimiento e ingredientes.",
    permission: "recipes.read",
    phase: 4,
  },
  {
    key: "costs",
    label: "Estructura de costos",
    href: "/dashboard/costs",
    description: "Costo de materiales, tarifas directas y costo unitario por receta.",
    permission: "costs.read",
    phase: 4,
  },
  {
    key: "production",
    label: "Producción",
    href: "/dashboard/production",
    description: "Órdenes, reservas, consumos y terminaciones.",
    permission: "production.read",
    phase: 4,
  },
  {
    key: "machinery",
    label: "Maquinaria",
    href: "/dashboard/machinery",
    description: "Equipos, mantenimientos, reparaciones y costos.",
    permission: "machinery.read",
    phase: 4,
  },
  {
    key: "products",
    label: "Productos",
    href: "/dashboard/products",
    description: "Productos de calzado, tallas, colores y SKU.",
    permission: "products.read",
    phase: 2,
  },
  {
    key: "quotations",
    label: "Cotizaciones",
    href: "/dashboard/quotations",
    description: "Propuestas comerciales, vigencia, aprobación y conversión a pedido.",
    permission: "quotations.read",
    phase: 5,
  },
  {
    key: "orders",
    label: "Pedidos",
    href: "/dashboard/orders",
    description: "Pedidos, reservas, faltantes y despacho.",
    permission: "orders.read",
    phase: 5,
  },
  {
    key: "sales",
    label: "Ventas",
    href: "/dashboard/sales",
    description: "Documentos comerciales, pagos, saldos y trazabilidad de pedidos despachados.",
    permission: "sales.read",
    phase: 5,
  },
  {
    key: "ai-assistant",
    label: "Asistente IA",
    href: "/dashboard/ai-assistant",
    description: "Consulta ventas, comprobantes y guías usando OpenAI o Claude.",
    permission: "sales.read",
    phase: 5,
  },
  {
    key: "electronic-billing",
    label: "Comprobantes SUNAT",
    href: "/dashboard/electronic-billing",
    description: "Facturas, boletas, notas, guías, retenciones, percepciones y liquidaciones electrónicas.",
    permission: "sales.read",
    phase: 5,
  },
  {
    key: "pick-pack",
    label: "Pick & Pack",
    href: "/dashboard/pick-pack",
    description: "Preparación, empaque, formato imprimible y despacho.",
    permission: "pick_pack.read",
    phase: 5,
  },
  {
    key: "calendar",
    label: "Calendario",
    href: "/dashboard/calendar",
    description: "Agenda operativa, vencimientos y recordatorios.",
    permission: "calendar.read",
    phase: 5,
  },
  {
    key: "whiteboard",
    label: "Pizarra",
    href: "/dashboard/whiteboard",
    description: "Notas, dibujos, imágenes y capturas compartidas por el equipo.",
    permission: "whiteboard.read",
    phase: 5,
  },
  {
    key: "catalogs",
    label: "Catálogos",
    href: "/dashboard/catalogs",
    description: "Proveedores, clientes, unidades, monedas y almacenes.",
    permission: "catalogs.read",
    phase: 2,
  },
] satisfies AppModule[];

export const administrationModules = [
  {
    key: "users",
    label: "Usuarios",
    href: "/dashboard/users",
    description: "Cuentas, estado y asignación de roles.",
    permission: "users.read",
    phase: 1,
  },
  {
    key: "roles",
    label: "Roles y permisos",
    href: "/dashboard/roles",
    description: "Matriz RBAC y permisos atómicos.",
    permission: "roles.read",
    phase: 1,
  },
  {
    key: "sessions",
    label: "Sesiones",
    href: "/dashboard/sessions",
    description: "Accesos, actividad, duración y cierre remoto de sesiones.",
    permission: "sessions.read",
    phase: 1,
  },
  {
    key: "audit",
    label: "Auditoría",
    href: "/dashboard/audit",
    description: "Trazabilidad de accesos y operaciones de usuarios.",
    permission: "audit.read",
    phase: 1,
  },
  {
    key: "imports",
    label: "Importaciones",
    href: "/dashboard/imports",
    description: "Historial, previsualizaciones y errores de Excel.",
    permission: "imports.read",
    phase: 6,
  },
] satisfies AppModule[];

export const helpModules = [
  {
    key: "guide",
    label: "Guía",
    href: "/dashboard/guide",
    description: "Orden recomendado, dependencias y campos obligatorios.",
    permission: "dashboard.read",
    phase: 1,
  },
] satisfies AppModule[];

export const allModules = [...appModules, ...administrationModules, ...helpModules];

export const standaloneNavigationModuleKeys = ["dashboard", "guide"] as const;

export const moduleNavigationGroups = [
  {
    key: "operations",
    label: "Operaciones",
    moduleKeys: ["purchases", "inventory", "pick-pack"],
  },
  {
    key: "production",
    label: "Producción",
    moduleKeys: ["products", "recipes", "costs", "production", "machinery"],
  },
  {
    key: "commercial",
    label: "Comercial",
    moduleKeys: ["quotations", "orders", "sales", "electronic-billing", "ai-assistant"],
  },
  {
    key: "management",
    label: "Gestión",
    moduleKeys: ["calendar", "whiteboard"],
  },
  {
    key: "master-data",
    label: "Datos maestros",
    moduleKeys: ["catalogs", "imports"],
  },
  {
    key: "administration",
    label: "Administración",
    moduleKeys: ["users", "roles", "sessions", "audit"],
  },
] as const;

export function findModuleByHref(href: string) {
  return allModules.find((module) => module.href === href);
}
