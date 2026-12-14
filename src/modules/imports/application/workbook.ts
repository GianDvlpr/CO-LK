import ExcelJS from "exceljs";
import { isBlankNumericCell, isNumericCell } from "../domain/numeric-cell";
import { componentMaterials, productMaterials } from "@/modules/products/domain/product-material";

export const importModules = ["purchases", "inventory", "inventory-formulas", "recipes", "products", "orders"] as const;
export type ImportModule = (typeof importModules)[number];
export type WorkbookData = Record<string, (string | number | Date | null | undefined)[][]>;
export type ParsedWorkbookRow = { rowNumber: number; values: Record<string, string> };
export type WorkbookIssue = {
  rowNumber: number;
  sheet?: string;
  field?: string;
  column?: string;
  value?: string;
  code: string;
  message: string;
  suggestion?: string;
  rawData?: Record<string, string>;
};
export type WorkbookFileKind = "TEMPLATE" | "REPORT";
export type WorkbookOptions = {
  reportPeriod?: { from: string; to: string };
  fileKind?: WorkbookFileKind;
  warehouses?: { code: string; name: string }[];
  suppliers?: { name: string }[];
  currencies?: { code: string; name: string }[];
};

type SheetSpec = { name: string; columns: string[]; required: string[]; uniqueBy: string[][]; optionalHeaders?: string[]; numeric?: string[] };
type ModuleSpec = { label: string; permission: string; file: string; sheets: SheetSpec[] };

export const workbookSpecs: Record<ImportModule, ModuleSpec> = {
  purchases: {
    label: "Compras", permission: "purchases.read", file: "compras",
    sheets: [
      { name: "Compras", columns: ["codigo_compra", "referencia_orden_origen", "secuencia_recepcion", "fecha_recepcion", "proveedor_codigo", "tipo_documento", "serie_documento", "numero_documento", "moneda", "tipo_cambio_pen", "estado", "observaciones", "linea_numero", "lote_linea_numero", "material_codigo", "lote_proveedor", "fecha_vencimiento", "cantidad_presentaciones", "tipo_presentacion", "contenido_por_presentacion", "unidad_contenido", "precio_neto_unidad_base", "cantidad_base", "precio_unitario_con_igv", "subtotal_neto", "igv", "total_linea"], required: ["fecha_recepcion", "proveedor_codigo", "numero_documento", "moneda", "estado", "linea_numero", "material_codigo", "cantidad_presentaciones", "tipo_presentacion", "contenido_por_presentacion", "unidad_contenido", "precio_neto_unidad_base"], uniqueBy: [["codigo_compra", "linea_numero", "lote_linea_numero"], ["proveedor_codigo", "numero_documento", "secuencia_recepcion", "linea_numero", "lote_linea_numero"]], numeric: ["secuencia_recepcion", "tipo_cambio_pen", "linea_numero", "lote_linea_numero", "cantidad_presentaciones", "contenido_por_presentacion", "precio_neto_unidad_base", "cantidad_base"] },
    ],
  },
  inventory: {
    label: "Almacén", permission: "inventory.read", file: "almacen",
    sheets: [
      { name: "Almacén", columns: ["codigo", "sigla", "nombre", "tipo_item", "proveedor_nombre", "codigo_producto_proveedor", "moneda", "precio_neto", "tasa_igv", "costo_total", "unidad_base", "tipo_presentacion", "contenido_por_presentacion", "modo_lote", "stock_minimo", "activo", "almacen_codigo", "stock_inicial", "costo_unitario_pen", "lote", "fecha_inicial", "observaciones", "material_componente"], required: ["nombre", "tipo_item", "unidad_base"], uniqueBy: [["codigo"], ["nombre", "unidad_base", "almacen_codigo", "lote"]], optionalHeaders: ["codigo_producto_proveedor", "precio_neto", "tasa_igv", "costo_total", "tipo_presentacion", "contenido_por_presentacion", "material_componente"], numeric: ["precio_neto", "tasa_igv", "contenido_por_presentacion", "stock_minimo", "stock_inicial", "costo_unitario_pen"] },
    ],
  },
  "inventory-formulas": {
    label: "Fórmulas de insumos", permission: "inventory.read", file: "formulas-insumos",
    sheets: [
      { name: "FórmulasInsumos", columns: ["formula_codigo", "nombre_formula", "insumo_resultante_codigo", "rendimiento", "notas", "componente_codigo", "cantidad_componente", "activo"], required: ["nombre_formula", "insumo_resultante_codigo", "rendimiento", "componente_codigo", "cantidad_componente"], uniqueBy: [["formula_codigo", "componente_codigo"], ["nombre_formula", "insumo_resultante_codigo", "componente_codigo"]], numeric: ["rendimiento", "cantidad_componente"] },
    ],
  },
  recipes: {
    label: "Recetas", permission: "recipes.read", file: "recetas",
    sheets: [
      { name: "Recetas", columns: ["referencia_carga", "receta_codigo", "tipo_resultado", "resultado_codigo", "producto_codigo", "variante_sku", "version", "rendimiento", "unidad_salida", "estado", "material_codigo", "cantidad", "unidad", "costo_manual"], required: ["referencia_carga", "tipo_resultado", "resultado_codigo", "version", "rendimiento", "material_codigo", "cantidad"], uniqueBy: [["referencia_carga", "version", "material_codigo"], ["receta_codigo", "version", "material_codigo"]], numeric: ["version", "rendimiento", "cantidad", "costo_manual"] },
    ],
  },
  products: {
    label: "Productos", permission: "products.read", file: "productos",
    sheets: [
      { name: "Productos", columns: ["referencia_carga", "producto_codigo", "codigo_matriz", "nombre", "categoria", "descripcion", "producto_activo", "sku", "talla", "color", "color_secundario", "unidad", "stock_minimo", "precio_venta", "variante_activa", "material", "precio_mayorista", "precio_semimayorista", "precio_minorista", "tipos_planta", "inserto_variante", "nombre_variante", "pulido_talon", "presentacion_variante"], required: ["referencia_carga", "codigo_matriz", "nombre", "talla", "color", "unidad"], uniqueBy: [["sku"], ["codigo_matriz", "talla", "color", "color_secundario", "inserto_variante", "pulido_talon", "presentacion_variante"]], optionalHeaders: ["material", "precio_mayorista", "precio_semimayorista", "precio_minorista", "tipos_planta", "inserto_variante", "nombre_variante", "pulido_talon", "presentacion_variante"], numeric: ["stock_minimo", "precio_mayorista", "precio_semimayorista", "precio_minorista"] },
    ],
  },
  orders: {
    label: "Pedidos", permission: "orders.read", file: "pedidos",
    sheets: [
      { name: "Pedidos", columns: ["referencia_carga", "numero_pedido", "cliente_codigo", "marca_cliente", "fecha", "fecha_requerida", "moneda", "tipo_cambio_pen", "estado", "atencion", "observaciones", "linea_numero", "sku", "cerco_codigo", "inserto_punta_codigo", "inserto_talon_codigo", "cantidad", "precio_neto_unitario", "tasa_igv", "subtotal_neto", "igv", "total_linea"], required: ["referencia_carga", "cliente_codigo", "fecha", "linea_numero", "sku", "cantidad", "precio_neto_unitario"], uniqueBy: [["referencia_carga", "sku"], ["referencia_carga", "linea_numero"], ["numero_pedido", "sku"], ["numero_pedido", "linea_numero"]], numeric: ["linea_numero", "cantidad", "precio_neto_unitario"], optionalHeaders: ["atencion"] },
    ],
  },
};

export function isImportModule(value: string): value is ImportModule {
  return importModules.includes(value as ImportModule);
}

function exampleValue(column: string): string | number {
  const examples: Record<string, string | number> = {
    referencia_carga: "REGISTRO-1", compra_referencia: "REGISTRO-1", item_referencia: "REGISTRO-1", receta_referencia: "REGISTRO-1", producto_referencia: "REGISTRO-1", pedido_referencia: "REGISTRO-1",
    codigo_compra: "(se genera)", referencia_orden_origen: "OC-0001", secuencia_recepcion: 1,
    fecha_recepcion: "2026-10-13", proveedor_codigo: "PROV-000001", tipo_documento: "FACTURA", serie_documento: "F001",
    numero_documento: "00001234", moneda: "PEN", tipo_cambio_pen: 1, fecha_tipo_cambio: "2026-10-13",
    fuente_tipo_cambio: "SUNAT", estado: "PENDIENTE", observaciones: "Registro de ejemplo", linea_numero: 1,
    lote_linea_numero: 1, material_codigo: "MP-000001", lote_proveedor: "LOTE-2026-01", fecha_vencimiento: "2027-10-13",
    cantidad_presentaciones: 25, tipo_presentacion: "SACO", contenido_por_presentacion: 20, unidad_contenido: "KG",
    cantidad_base: 500, precio_neto_unidad_base: 4.5, tasa_igv: 18, precio_unitario_con_igv: 5.31,
    subtotal_neto: 2250, igv: 405, total_linea: 2655, codigo: "(se genera)", sigla: "PVC", nombre: "PVC", proveedor_nombre: "Polímeros Andinos SAC",
    tipo_item: "MATERIA_PRIMA", material_componente: "EXP", unidad_base: "KG", modo_lote: "OPTIONAL", almacen_codigo: "PRINCIPAL",
    stock_minimo: 10, activo: "SI", producto_activo: "SI", variante_activa: "SI", stock_inicial: 100, fecha_inicial: "2026-10-13", item_codigo: "MP-000001", lote: "LOTE-2026-01", fecha: "2026-10-13",
    cantidad: 100, costo_unitario_pen: 4.5, receta_codigo: "(se genera)", tipo_resultado: "ALMACEN", resultado_codigo: "IE-000001", producto_codigo: "(se genera)",
    costo_manual: 25.5,
    codigo_producto_proveedor: "PVC-450S", precio_neto: 4.5, costo_total: 5.31,
    variante_sku: "ZAP-001-NEG-D40", version: 1, rendimiento: 1, unidad_salida: "PAR",
    unidad: "KG", categoria: "Calzado", tipos_planta: "CASUAL; URBANO", descripcion: "Suela urbana", codigo_matriz: "I0034", sku: "(se genera)",
    talla: "D39", color: "NEG", color_secundario: "ROJ", material: "EXP", precio_venta: 120, precio_mayorista: 8, precio_semimayorista: 10, precio_minorista: 12, numero_pedido: "(se genera)", cliente_codigo: "CLI-000001", marca_cliente: "Paso Firme",
    cerco_codigo: "COMP-000001", inserto_punta_codigo: "COMP-000003", inserto_talon_codigo: "COMP-000002",
    fecha_requerida: "2026-10-20", precio_neto_unitario: 100, atencion: "STOCK",
    formula_codigo: "(se genera)", nombre_formula: "Compuesto PVC negro", insumo_resultante_codigo: "IE-000001", componente_codigo: "MP-000001", cantidad_componente: 80,
  };
  return examples[column] ?? (column.includes("fecha") ? "2026-10-13" : column.includes("codigo") ? "COD-001" : "Ejemplo");
}

const columnDescriptions: Record<string, string> = {
  referencia_carga: "Identificador temporal que tú eliges para relacionar el registro principal con sus detalles dentro de este mismo Excel. No se guarda como código oficial. Ejemplo: COMPRA-1.",
  compra_referencia: "Debe repetir la Referencia temporal de la compra a la que pertenece esta línea.",
  item_referencia: "Debe repetir la Referencia temporal del ítem al que pertenece este movimiento inicial.",
  receta_referencia: "Debe repetir la Referencia temporal de la receta a la que pertenece este ingrediente.",
  producto_referencia: "Debe repetir la Referencia temporal del producto al que pertenece esta variante.",
  pedido_referencia: "Debe repetir la Referencia temporal del pedido al que pertenece esta línea.",
  codigo_compra: "Código oficial de la compra. Déjalo vacío al crear; el sistema lo genera. Consérvalo al reimportar un reporte para reconocer registros existentes.",
  referencia_orden_origen: "Número o código de la orden de compra externa que originó la recepción, si existe.",
  secuencia_recepcion: "Número correlativo cuando una misma orden se recibe en varias entregas.",
  fecha_recepcion: "Fecha en que la mercadería fue recibida físicamente.",
  proveedor_codigo: "Código del proveedor registrado en el sistema.",
  tipo_documento: "Tipo de comprobante o guía entregado por el proveedor, por ejemplo FACTURA o GUIA.",
  serie_documento: "Serie del documento del proveedor, por ejemplo F001.",
  numero_documento: "Número del documento o guía del proveedor.",
  moneda: "Código o nombre de una moneda registrada en el sistema, por ejemplo PEN o USD.",
  tipo_cambio_pen: "Valor en soles de una unidad de la moneda de la operación. Para PEN usa 1.",
  fecha_tipo_cambio: "Fecha del tipo de cambio utilizado.",
  fuente_tipo_cambio: "Origen del tipo de cambio, por ejemplo SUNAT.",
  estado: "Estado operativo del registro. Usa uno de los valores admitidos para el módulo, por ejemplo PENDIENTE, APROBADO o RECHAZADO.",
  observaciones: "Comentario adicional o aclaración del registro.",
  linea_numero: "Número correlativo de la línea dentro de la compra o pedido. Empieza normalmente en 1.",
  lote_linea_numero: "Número correlativo del lote dentro de una línea de compra cuando una línea contiene más de un lote.",
  material_codigo: "Código oficial de la materia prima o material ya registrado en Almacén.",
  lote_proveedor: "Código de lote indicado por el proveedor. Puede dejarse vacío si el material no controla lote.",
  fecha_vencimiento: "Fecha de vencimiento del lote, cuando corresponda.",
  cantidad_presentaciones: "Número de bultos o envases recibidos, por ejemplo 25 sacos.",
  tipo_presentacion: "Tipo de empaque recibido, por ejemplo SACO, BOTELLA o CILINDRO.",
  contenido_por_presentacion: "Contenido de cada presentación, por ejemplo 20 si cada saco contiene 20 kg.",
  unidad_contenido: "Unidad del contenido de cada presentación, por ejemplo KG o L.",
  cantidad_base: "Cantidad total recibida en la unidad base: cantidad_presentaciones × contenido_por_presentacion. El sistema la recalcula.",
  precio_neto_unidad_base: "Precio sin IGV por cada unidad base, por ejemplo precio por kilogramo.",
  tasa_igv: "Porcentaje de IGV. Para una tasa de 18 %, escribe 18.",
  precio_unitario_con_igv: "Precio unitario incluido IGV. Es informativo y el sistema lo recalcula.",
  subtotal_neto: "Importe total sin IGV de la línea. Es informativo y el sistema lo recalcula.",
  igv: "Importe del IGV de la línea. Es informativo y el sistema lo recalcula.",
  total_linea: "Precio final de la línea incluido IGV. Es informativo y el sistema lo recalcula.",
  codigo: "Código oficial del ítem de Almacén. Déjalo vacío para crear uno nuevo; si informas un código existente, el sistema actualiza ese ítem.",
  sigla: "Abreviatura usada para identificar rápidamente el material, por ejemplo PVC, TR, RB o EVA.",
  nombre: "Nombre descriptivo del ítem o producto.",
  tipo_item: "Clasificación: MATERIA_PRIMA para insumos transformados, COMPONENTE para piezas incorporadas al pedido, INSUMO_ELABORADO para mezclas internas, MERMA para sobrantes y PRODUCTO_TERMINADO para variantes de Productos.",
  material_componente: "Material base opcional del componente (EXP, TR, PU o EVA). En productos terminados es informativo y se mantiene desde Productos.",
  material: "Material base opcional del producto terminado. Usa EXP (Expanso), TR, PU, EVA o RB. Los archivos anteriores pueden usar PVC para Expanso.",
  formula_codigo: "Código oficial de la fórmula. Déjalo vacío para crearla; conserva el código del reporte para registrar una nueva versión.",
  nombre_formula: "Nombre reconocible de la mezcla o insumo elaborado.",
  insumo_resultante_codigo: "Código del ítem de tipo INSUMO_ELABORADO que se obtendrá al ejecutar la transformación.",
  componente_codigo: "Código de una materia prima, merma o insumo elaborado que forma parte de la mezcla.",
  cantidad_componente: "Cantidad del componente necesaria para obtener el rendimiento indicado. Usa una fila por componente.",
  proveedor_nombre: "Proveedor predeterminado opcional. Si se informa, debe coincidir con un proveedor activo; la compra puede usar otro proveedor.",
  unidad_base: "Unidad en la que se controla el stock del ítem, por ejemplo KG, L, UND o PAR.",
  modo_lote: "Define el control por lote: REQUIRED, OPTIONAL o NONE.",
  almacen_codigo: "Sector o almacén del ítem. En materia prima y componente se usa PRINCIPAL si se deja vacío; con stock inicial también determina el almacén del movimiento.",
  stock_minimo: "Cantidad mínima deseada antes de generar una alerta de reposición.",
  activo: "Indica si el registro está habilitado. Usa SI o NO.",
  producto_activo: "Indica si el producto está habilitado. Usa SI o NO.",
  variante_activa: "Indica si la variante está habilitada. Usa SI o NO.",
  stock_inicial: "Cantidad existente al comenzar a utilizar el sistema. Déjala vacía o en cero si el artículo inicia sin stock.",
  fecha_inicial: "Fecha a la que corresponde el stock inicial. Es obligatoria cuando informas una cantidad inicial.",
  item_codigo: "Código oficial del ítem existente en Almacén. Para un ítem nuevo también puedes vincularlo mediante su Referencia temporal.",
  lote: "Código del lote del movimiento inicial, si el ítem controla lotes.",
  fecha: "Fecha del movimiento o del pedido.",
  cantidad: "Cantidad del movimiento, ingrediente o pedido, expresada en la unidad indicada.",
  costo_unitario_pen: "Costo por cada unidad base, con IGV incluido, utilizado para valorar el saldo inicial del ítem.",
  codigo_producto_proveedor: "Código o referencia con la que el proveedor identifica este producto. Se usa al hacer pedidos de compra. Es opcional.",
  precio_neto: "Precio de referencia sin IGV por cada unidad base, expresado en la moneda del ítem. Es opcional.",
  costo_total: "Costo total por unidad base incluido IGV. Es informativo y el sistema lo recalcula: precio_neto × (1 + IGV/100).",
  receta_codigo: "Código oficial de la receta. Déjalo vacío para crear una nueva; si informas un código existente, el sistema crea la actualización correspondiente.",
  tipo_resultado: "Destino de la receta: PRODUCCION para fabricar un producto final o ALMACEN para obtener un insumo elaborado y aumentar su stock.",
  resultado_codigo: "Código del producto final cuando el destino es PRODUCCION, o código del insumo elaborado cuando el destino es ALMACEN.",
  producto_codigo: "Código oficial del producto. En Productos puede dejarse vacío al crear; en Recetas identifica el producto ya registrado.",
  codigo_matriz: "Código interno de la matriz conocido por la fábrica. Se usa para generar el SKU: MATRIZ-C1-C2-TALLA.",
  variante_sku: "SKU de la variante específica que producirá la receta. Déjalo vacío si la receta aplica al producto en general.",
  version: "Número de versión de la receta. Permite conservar cambios históricos sin reemplazar versiones anteriores.",
  rendimiento: "En PRODUCCION, cantidad entera de pares que se obtiene con los materiales indicados. En ALMACEN, cantidad de insumo resultante por ejecución.",
  unidad_salida: "Unidad del rendimiento de la receta, por ejemplo PAR o UND.",
  unidad: "Unidad de medida de la cantidad del ingrediente o de la variante, según la hoja.",
  categoria: "Categoría comercial informativa de los archivos anteriores.",
  presentacion_variante: "Código opcional para distinguir presentaciones de la misma talla y colores. Una celda vacía conserva el valor al actualizar por SKU.",
  pulido_talon: "Indica SI para acabado con pulido de talón o NO para una variante sin pulido. Una celda vacía conserva el valor al actualizar por SKU.",
  inserto_variante: "Código opcional de hasta 16 letras o números. Distingue variantes con la misma talla y colores.",
  nombre_variante: "Nombre opcional de la variante. Conserva el nombre existente si se deja vacío.",
  tipos_planta: "Nombres registrados en Catálogos → Tipos de planta. Si eliges varios, sepáralos con punto y coma. Una celda vacía conserva los tipos existentes.",
  descripcion: "Descripción ampliada del producto.",
  sku: "Código autogenerado de la variante. En registros nuevos déjalo vacío; en reportes permite identificar una variante existente.",
  color_secundario: "Código del color secundario C2. Es opcional y solo se usa cuando la suela es bicolor.",
  talla: "Código registrado en Catálogos → Tallas, por ejemplo B20, N33, J38, D40 o C44. Un mismo producto puede usar varios grupos.",
  color: "Color de la variante del producto.",
  precio_mayorista: "Tarifa mayorista por unidad en soles, sin IGV. Vacío conserva el precio registrado.",
  precio_semimayorista: "Tarifa semimayorista por unidad en soles, sin IGV. Vacío conserva el precio registrado.",
  precio_minorista: "Tarifa minorista por unidad en soles, sin IGV. Vacío conserva el precio registrado.",
  precio_venta: "Campo histórico informativo.",
  numero_pedido: "Código oficial del pedido. Déjalo vacío al crear; el sistema lo genera y lo incluye en los reportes.",
  cliente_codigo: "Código del cliente registrado en el sistema.",
  marca_cliente: "Nombre de una marca activa registrada para el cliente. Es opcional y se aplica a todo el pedido.",
  fecha_requerida: "Fecha en la que el cliente necesita recibir el pedido.",
  precio_neto_unitario: "Precio de venta por unidad sin IGV.",
  cerco_codigo: "Código del COMPONENTE activo de Almacén que se adiciona como cerco o vira a esta línea del pedido.",
  inserto_punta_codigo: "Código del COMPONENTE activo de Almacén que se adiciona como inserto de punta a esta línea del pedido.",
  inserto_talon_codigo: "Código del COMPONENTE activo de Almacén que se adiciona como inserto de talón a esta línea del pedido.",
  notas: "Observación opcional de la fórmula o registro.",
};

function describeColumn(sheet: string, column: string) {
  const contextual: Record<string, string> = {
    "Almacén.tipo_presentacion": "Presentación habitual informativa del ítem, por ejemplo BOLSA, SACO o BOTELLA. Debe completarse junto con Contenido por presentación.",
    "Almacén.contenido_por_presentacion": "Capacidad de la presentación habitual expresada en la unidad base. Ejemplo: 50 para una bolsa de 50 KG. No modifica el stock ni el kardex.",
    "Recetas.estado": "Estado de la receta, por ejemplo BORRADOR, ACTIVA o INACTIVA.",
    "Recetas.cantidad": "Cantidad del material necesaria para obtener el rendimiento indicado. Se interpreta en la unidad registrada para ese material (kg, L, und., etc.).",
    "Recetas.costo_manual": "Costo opcional de la receta ingresado por el usuario. El costo calculado se obtiene siempre en el sistema a partir de los materiales y no se importa.",
    "Pedidos.estado": "Estado del pedido, por ejemplo BORRADOR, CONFIRMADO, EN_PROCESO, ATENDIDO o CANCELADO.",
    "Pedidos.atencion": "Modo de atención del pedido: STOCK se atiende desde existencias y PRODUCCION se produce al recibirlo. Vacío equivale a STOCK.",
  };
  return contextual[`${sheet}.${column}`] ?? columnDescriptions[column] ?? "Dato utilizado por el módulo para registrar o relacionar este campo.";
}

const friendlyLabels: Record<string, string> = {
  referencia_carga: "Referencia temporal",
  compra_referencia: "Referencia de compra",
  item_referencia: "Referencia del ítem",
  receta_referencia: "Referencia de receta",
  producto_referencia: "Referencia de producto",
  pedido_referencia: "Referencia de pedido",
  codigo_compra: "Código de compra",
  referencia_orden_origen: "Orden de compra de origen",
  secuencia_recepcion: "N.º de recepción",
  fecha_recepcion: "Fecha de recepción",
  proveedor_codigo: "Código de proveedor",
  tipo_documento: "Tipo de documento",
  serie_documento: "Serie del documento",
  numero_documento: "Número del documento",
  moneda: "Moneda",
  tipo_cambio_pen: "Tipo de cambio a PEN",
  fecha_tipo_cambio: "Fecha del tipo de cambio",
  fuente_tipo_cambio: "Fuente del tipo de cambio",
  estado: "Estado",
  observaciones: "Observaciones",
  linea_numero: "N.º de línea",
  lote_linea_numero: "N.º de lote en la línea",
  material_codigo: "Código de material",
  lote_proveedor: "Lote del proveedor",
  fecha_vencimiento: "Fecha de vencimiento",
  cantidad_presentaciones: "Cantidad de presentaciones",
  tipo_presentacion: "Tipo de presentación",
  contenido_por_presentacion: "Contenido por presentación",
  unidad_contenido: "Unidad del contenido",
  cantidad_base: "Cantidad total",
  precio_neto_unidad_base: "Precio sin IGV por unidad",
  tasa_igv: "IGV (%)",
  precio_unitario_con_igv: "Precio unitario con IGV",
  subtotal_neto: "Subtotal sin IGV",
  igv: "Importe de IGV",
  total_linea: "Total de la línea",
  codigo: "Código",
  sigla: "Sigla",
  nombre: "Nombre",
  tipo_item: "Tipo de ítem",
  material_componente: "Material del componente",
  material: "Material",
  formula_codigo: "Código de fórmula",
  nombre_formula: "Nombre de fórmula",
  insumo_resultante_codigo: "Código del insumo resultante",
  componente_codigo: "Código del componente",
  cantidad_componente: "Cantidad del componente",
  notas: "Notas",
  proveedor_nombre: "Proveedor",
  unidad_base: "Unidad de medida",
  modo_lote: "Control de lote",
  almacen_codigo: "Almacén",
  stock_minimo: "Stock mínimo",
  activo: "Activo",
  producto_activo: "Producto activo",
  variante_activa: "Variante activa",
  item_codigo: "Código del ítem",
  lote: "Lote",
  fecha: "Fecha",
  cantidad: "Cantidad",
  costo_unitario_pen: "Costo unitario",
  codigo_producto_proveedor: "Código de producto del proveedor",
  precio_neto: "Precio neto",
  costo_total: "Costo total",
  stock_inicial: "Stock inicial",
  fecha_inicial: "Fecha del stock inicial",
  receta_codigo: "Código de receta",
  tipo_resultado: "Destino del resultado",
  resultado_codigo: "Código del resultado",
  producto_codigo: "Código de producto",
  codigo_matriz: "Código de matriz",
  variante_sku: "SKU de variante",
  version: "Versión",
  rendimiento: "Rendimiento",
  unidad_salida: "Unidad de salida",
  unidad: "Unidad de medida",
  categoria: "Categoría",
  tipos_planta: "Tipos de planta",
  inserto_variante: "Inserto de variante",
  pulido_talon: "Pulido de talón",
  presentacion_variante: "Código de presentación",
  nombre_variante: "Nombre de variante",
  descripcion: "Descripción",
  sku: "SKU",
  color_secundario: "Color secundario C2",
  talla: "Talla",
  color: "Color",
  precio_mayorista: "Mayorista sin IGV (S/)", precio_semimayorista: "Semimayorista sin IGV (S/)", precio_minorista: "Minorista sin IGV (S/)",
  precio_venta: "Precio de venta",
  numero_pedido: "Número de pedido",
  cliente_codigo: "Código de cliente",
  marca_cliente: "Marca del cliente",
  fecha_requerida: "Fecha requerida",
  atencion: "Atención",
  precio_neto_unitario: "Precio unitario sin IGV",
  cerco_codigo: "Código de cerco / vira",
  inserto_punta_codigo: "Código de inserto de punta",
  inserto_talon_codigo: "Código de inserto de talón",
};

export function workbookColumnLabel(sheet: string, column: string) {
  const contextual: Record<string, string> = {
    "MovimientosIniciales.fecha": "Fecha del movimiento",
    "MovimientosIniciales.cantidad": "Cantidad inicial",
    "Ingredientes.cantidad": "Cantidad requerida",
    "Pedidos.fecha": "Fecha del pedido",
    "DetallePedido.cantidad": "Cantidad solicitada",
  };
  return contextual[`${sheet}.${column}`] ?? friendlyLabels[column] ?? column;
}

const friendlyLabel = workbookColumnLabel;

function issueSuggestion(code: string) {
  const suggestions: Record<string, string> = {
    MISSING_SHEET: "Descarga la plantilla vigente y conserva el nombre de la hoja.",
    UNKNOWN_HEADER: "Usa el encabezado de la plantilla sin cambiar su nombre.",
    DUPLICATE_HEADER: "Deja una sola columna con ese encabezado.",
    MISSING_HEADER: "Agrega la columna faltante o descarga una plantilla nueva.",
    REQUIRED_FIELD: "Completa esta celda antes de volver a validar.",
    INVALID_NUMBER: "Ingresa solo un número; no incluyas texto ni símbolos de moneda.",
    DUPLICATE_CONFLICT: "Conserva una sola fila por código o clave, o iguala sus datos.",
    EMPTY_FILE: "Agrega al menos una fila de datos debajo de los encabezados.",
    ROW_LIMIT_EXCEEDED: "Divide la carga en archivos de hasta 1,000 filas.",
    DUPLICATE_IDENTICAL_SKIPPED: "No necesitas corregirla; la fila repetida será omitida.",
  };
  return suggestions[code];
}

function displayIssueValue(rawData: Record<string, string> | undefined, field: string | undefined) {
  if (!rawData || !field) return undefined;
  const fields = field.split(",").map((item) => item.trim()).filter(Boolean);
  if (!fields.length) return undefined;
  return fields.map((item) => rawData[item] ?? "").join(" | ").slice(0, 240);
}

function workbookIssue(issue: WorkbookIssue): WorkbookIssue {
  return {
    ...issue,
    column: issue.column ?? (issue.sheet && issue.field
      ? issue.field.split(",").map((field) => workbookColumnLabel(issue.sheet!, field.trim())).join(" + ")
      : undefined),
    value: issue.value ?? displayIssueValue(issue.rawData, issue.field),
    suggestion: issue.suggestion ?? issueSuggestion(issue.code),
  };
}

function normalizeHeader(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function resolveHeader(sheet: string, columns: string[], value: string) {
  const normalized = normalizeHeader(value);
  return columns.find((column) => normalizeHeader(column) === normalized || normalizeHeader(friendlyLabel(sheet, column)) === normalized);
}

const integerColumns = new Set(["secuencia_recepcion", "linea_numero", "lote_linea_numero", "cantidad_presentaciones", "version"]);
const quantityColumns = new Set(["contenido_por_presentacion", "cantidad_base", "stock_minimo", "stock_inicial", "rendimiento", "cantidad", "cantidad_componente"]);
const unitCostColumns = new Set(["tipo_cambio_pen", "costo_unitario_pen", "precio_neto_unidad_base", "precio_unitario_con_igv", "precio_neto", "costo_total"]);
const percentageColumns = new Set(["tasa_igv"]);
const commercialUnitPriceColumns = new Set(["precio_neto_unitario", "precio_mayorista", "precio_semimayorista", "precio_minorista", "precio_venta"]);
const moneyColumns = new Set(["subtotal_neto", "igv", "total_linea", "costo_manual"]);

function excelNumberFormat(column: string) {
  if (integerColumns.has(column)) return "0";
  if (commercialUnitPriceColumns.has(column)) return "0.00000";
  if (quantityColumns.has(column) || unitCostColumns.has(column)) return "0.###";
  if (percentageColumns.has(column)) return "0.##";
  if (moneyColumns.has(column)) return "0.00";
  return undefined;
}

export async function createWorkbook(module: ImportModule, data: WorkbookData = {}, options: WorkbookOptions = {}) {
  const spec = workbookSpecs[module];
  const fileKind = options.fileKind ?? (Object.keys(data).length ? "REPORT" : "TEMPLATE");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "LK INNOVACION";
  workbook.created = new Date();
  workbook.modified = new Date();

  const instructions = workbook.addWorksheet("Instrucciones", { views: [{ showGridLines: false }] });
  instructions.columns = [{ width: 34 }, { width: 78 }, { width: 18 }, { width: 28 }];
  instructions.addRows([
    ["LK INNOVACION", `Formato de ${spec.label}`],
    ["Versión", "2.0"],
    ["Tipo de archivo", fileKind],
    ["Modo al importar", fileKind === "REPORT" ? "SOLO_NUEVOS: los registros existentes se omiten y nunca se actualizan." : "Un código vacío crea un registro; un código existente actualiza el registro correspondiente."],
    ["Uso", "No cambie los nombres de las hojas ni los encabezados. Complete una fila por registro y conserve los códigos tal como aparecen en el sistema."],
    ["Carga", "El sistema valida estructura y campos obligatorios antes de permitir la confirmación."],
    ["Decimales", "Cantidades físicas: hasta 3 decimales. Importes y totales: 2 decimales. Precios unitarios de venta: 5 decimales. Otros costos unitarios y tipos de cambio: hasta 3. Porcentajes: hasta 2. No agregues símbolos de moneda en las celdas numéricas."],
    ["Estructura", "Cada módulo utiliza una sola hoja de datos. Cuando un documento, producto o receta ocupa varias filas, repite sus datos principales y utiliza la misma Referencia temporal."],
    ["Códigos automáticos", "La Referencia temporal enlaza las hojas del archivo y no se guarda como código. Deja vacío el código principal al crear: el sistema lo generará. Los reportes sí incluyen el código para reconocer registros existentes."],
    ["Concepto: Referencia temporal", "Es una etiqueta temporal creada por ti para unir una fila principal con sus filas de detalle en el mismo archivo. Repite el mismo valor en la columna Referencia correspondiente de la hoja de detalle. No se guarda como código oficial."],
    ...(module === "inventory" ? [
      ["Listas registradas", "En Almacén, proveedor y moneda son opcionales. Si los informas, selecciona el proveedor por nombre, la moneda por código y el almacén por código."],
      ["Coincidencia de proveedor", "El proveedor predeterminado se busca por nombre ignorando mayúsculas, tildes y espacios repetidos. La compra puede registrarse posteriormente con cualquier proveedor."],
      ["Componentes", "Usa tipo COMPONENTE para cercos, viras e insertos que se incorporan al producto según el pedido; no forman parte de la formulación."],
      ["Material del componente", "En los COMPONENTES puedes indicar opcionalmente EXP, TR, PU o EVA. Es un dato descriptivo y no descuenta materia prima."],
      ["Insumos elaborados", "Usa tipo INSUMO_ELABORADO para resultados fabricados internamente; luego define A + B → C en la plantilla Fórmulas de insumos."],
      ["Costo de referencia", "El código de producto del proveedor, el precio neto y el IGV son datos de referencia del ítem. El IGV es un porcentaje y el costo total se recalcula como precio neto × (1 + IGV/100)."],
      ["Presentación habitual", "Tipo de presentación y Contenido por presentación son opcionales, pero deben completarse juntos. Permiten mostrar equivalencias como 3 bolsas completas + 20 KG remanentes; no alteran el stock base ni el kardex."],
    ] : []),
  ]);
  for (const sheet of spec.sheets) {
    instructions.addRow([`${sheet.name} · obligatorios`, sheet.required.map((column) => friendlyLabel(sheet.name, column)).join(", ")]);
    instructions.addRow([`${sheet.name} · opcionales`, sheet.columns.filter((column) => !sheet.required.includes(column)).map((column) => friendlyLabel(sheet.name, column)).join(", ") || "Ninguno"]);
    const sectionHeader = instructions.addRow([`${sheet.name} · campo`, "¿Para qué sirve?", "Condición", "Ejemplo"]);
    sectionHeader.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    sectionHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173D32" } };
    for (const column of sheet.columns) instructions.addRow([friendlyLabel(sheet.name, column), describeColumn(sheet.name, column), sheet.required.includes(column) ? "Obligatorio" : "Opcional", exampleValue(column)]);
  }
  if (options.reportPeriod) instructions.addRow(["Periodo del reporte", `${options.reportPeriod.from} al ${options.reportPeriod.to}, ambas fechas incluidas`]);
  instructions.getRow(1).height = 28;
  instructions.getRow(1).font = { name: "Arial", size: 14, bold: true, color: { argb: "FF173D32" } };
  instructions.getColumn(1).font = { name: "Arial", size: 10, bold: true };
  [2, 3, 4].forEach((column) => {
    instructions.getColumn(column).font = { name: "Arial", size: 10 };
    instructions.getColumn(column).alignment = { wrapText: true, vertical: "top" };
  });
  instructions.eachRow((row, rowNumber) => {
    if (rowNumber > 1 && row.height === undefined) row.height = 34;
    row.alignment = { wrapText: true, vertical: "top" };
  });

  const warehouseOptions = module === "inventory"
    ? Array.from(new Map((options.warehouses?.length ? options.warehouses : [{ code: "PRINCIPAL", name: "Almacén principal" }])
      .map((warehouse) => [warehouse.code.trim().toUpperCase(), { code: warehouse.code.trim().toUpperCase(), name: warehouse.name.trim() }])).values())
      .filter((warehouse) => warehouse.code)
    : [];
  const supplierOptions = module === "inventory"
    ? Array.from(new Map((options.suppliers ?? []).map((supplier) => [normalizeHeader(supplier.name), { name: supplier.name.trim() }])).values()).filter((supplier) => supplier.name)
    : [];
  const currencyOptions = module === "inventory"
    ? Array.from(new Map((options.currencies ?? []).map((currency) => [currency.code.trim().toUpperCase(), { code: currency.code.trim().toUpperCase(), name: currency.name.trim() }])).values()).filter((currency) => currency.code)
    : [];
  const lists = module === "inventory" ? workbook.addWorksheet("_Listas", { state: "veryHidden" }) : null;
  if (lists) {
    lists.addRow(["almacen_codigo", "almacen_nombre", "proveedor_nombre", "moneda_codigo", "moneda_nombre"]);
    const totalRows = Math.max(warehouseOptions.length, supplierOptions.length, currencyOptions.length);
    for (let index = 0; index < totalRows; index += 1) lists.addRow([
      warehouseOptions[index]?.code ?? null,
      warehouseOptions[index]?.name ?? null,
      supplierOptions[index]?.name ?? null,
      currencyOptions[index]?.code ?? null,
      currencyOptions[index]?.name ?? null,
    ]);
  }

  for (const sheetSpec of spec.sheets) {
    const sheet = workbook.addWorksheet(sheetSpec.name, { views: [{ state: "frozen", ySplit: 1, showGridLines: false }] });
    sheet.columns = sheetSpec.columns.map((column) => {
      const header = friendlyLabel(sheetSpec.name, column);
      return { header, key: column, width: Math.min(32, Math.max(14, header.length + 3)) };
    });
    const rows = data[sheetSpec.name] ?? [];
    for (const row of rows) sheet.addRow(row);
    if (!rows.length) for (let index = 0; index < 20; index += 1) sheet.addRow([]);
    const header = sheet.getRow(1);
    header.height = 30;
    header.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    header.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    sheetSpec.columns.forEach((column, index) => {
      const numberFormat = excelNumberFormat(column);
      if (numberFormat) sheet.getColumn(index + 1).numFmt = numberFormat;
      const cell = header.getCell(index + 1);
      const condition = sheetSpec.required.includes(column) ? "Obligatorio" : "Opcional";
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: sheetSpec.required.includes(column) ? "FF173D32" : "FF52606D" } };
      cell.note = `${describeColumn(sheetSpec.name, column)}\n\nCondición: ${condition}.\nEjemplo: ${exampleValue(column)}`;
      if (column === "almacen_codigo" && lists) {
        const listFormula = `'_Listas'!$A$2:$A$${warehouseOptions.length + 1}`;
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list",
            allowBlank: !sheetSpec.required.includes(column),
            formulae: [listFormula],
            showInputMessage: true,
            promptTitle: "Almacén",
            prompt: "Selecciona el código de un almacén registrado.",
            showErrorMessage: true,
            errorStyle: "stop",
            errorTitle: "Almacén no válido",
            error: "Selecciona un almacén de la lista.",
          };
        }
      }
      if (column === "proveedor_nombre" && lists && supplierOptions.length) {
        const listFormula = `'_Listas'!$C$2:$C$${supplierOptions.length + 1}`;
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list", allowBlank: false, formulae: [listFormula], showInputMessage: true,
            promptTitle: "Proveedor", prompt: "Selecciona el nombre de un proveedor activo registrado.",
            showErrorMessage: true, errorStyle: "stop", errorTitle: "Proveedor no válido", error: "Selecciona un proveedor de la lista.",
          };
        }
      }
      if (column === "moneda" && lists && currencyOptions.length) {
        const listFormula = `'_Listas'!$D$2:$D$${currencyOptions.length + 1}`;
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list", allowBlank: false, formulae: [listFormula], showInputMessage: true,
            promptTitle: "Moneda", prompt: "Selecciona el código de una moneda registrada.",
            showErrorMessage: true, errorStyle: "stop", errorTitle: "Moneda no válida", error: "Selecciona una moneda de la lista.",
          };
        }
      }
      if (column === "tipo_presentacion" && sheetSpec.name === "Almacén") {
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list", allowBlank: true, formulae: ['"BOLSA,SACO,BOTELLA,CILINDRO,TAMBOR,BIDÓN,CAJA,PAQUETE"'], showInputMessage: true,
            promptTitle: "Presentación habitual", prompt: "Selecciona una opción o escribe otro tipo de envase.",
            showErrorMessage: false,
          };
        }
      }
      if (column === "material_componente" && sheetSpec.name === "Almacén") {
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list", allowBlank: true, formulae: ['"' + componentMaterials.join(",") + '"'], showInputMessage: true,
            promptTitle: "Material del componente", prompt: "Opcional. Selecciona EXP, TR, PU o EVA solo para COMPONENTES.",
            showErrorMessage: true, errorStyle: "stop", errorTitle: "Material no válido", error: "Selecciona EXP, TR, PU o EVA.",
          };
        }
      }
      if (column === "material" && sheetSpec.name === "Productos") {
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list", allowBlank: true, formulae: ['"' + productMaterials.join(",") + '"'], showInputMessage: true,
            promptTitle: "Material", prompt: "Opcional. Selecciona EXP (Expanso), TR, PU, EVA o RB.",
            showErrorMessage: true, errorStyle: "stop", errorTitle: "Material no válido", error: "Selecciona EXP, TR, PU, EVA o RB.",
          };
        }
      }
      if (column === "tipo_resultado" && sheetSpec.name === "Recetas") {
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list", allowBlank: false, formulae: ['"PRODUCCION,ALMACEN"'], showInputMessage: true,
            promptTitle: "Destino de la receta", prompt: "PRODUCCION crea una orden; ALMACEN obtiene un insumo elaborado.",
            showErrorMessage: true, errorStyle: "stop", errorTitle: "Destino no válido", error: "Selecciona PRODUCCION o ALMACEN.",
          };
        }
      }
      if (column === "atencion" && sheetSpec.name === "Pedidos") {
        const lastRow = Math.max(1001, sheet.rowCount + 100);
        for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
          sheet.getCell(rowNumber, index + 1).dataValidation = {
            type: "list", allowBlank: true, formulae: ['"STOCK,PRODUCCION"'], showInputMessage: true,
            promptTitle: "Atención del pedido", prompt: "STOCK se atiende desde existencias; PRODUCCION se produce al recibirlo. Vacío equivale a STOCK.",
            showErrorMessage: true, errorStyle: "stop", errorTitle: "Atención no válida", error: "Selecciona STOCK o PRODUCCION.",
          };
        }
      }
    });
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheetSpec.columns.length } };
    sheet.eachRow((row, rowNumber) => {
      row.font = rowNumber === 1 ? header.font : { name: "Arial", size: 10 };
      row.alignment = { vertical: "middle" };
    });
  }
  return workbook.xlsx.writeBuffer();
}

function cellValue(value: ExcelJS.CellValue) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("result" in value) return String(value.result ?? "");
    if ("text" in value) return String(value.text ?? "");
    if ("richText" in value) return value.richText.map((part) => part.text).join("");
  }
  return String(value).trim();
}

export async function validateWorkbook(module: ImportModule, bytes: ArrayBuffer) {
  const spec = workbookSpecs[module];
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const errors: WorkbookIssue[] = [];
  const warnings: WorkbookIssue[] = [];
  const instructionSheet = workbook.getWorksheet("Instrucciones");
  let fileKind: WorkbookFileKind = "TEMPLATE";
  if (instructionSheet) for (let rowNumber = 1; rowNumber <= instructionSheet.rowCount; rowNumber += 1) {
    const row = instructionSheet.getRow(rowNumber);
    if (cellValue(row.getCell(1).value) === "Tipo de archivo" && cellValue(row.getCell(2).value).toUpperCase() === "REPORT") fileKind = "REPORT";
  }
  const preview: { sheet: string; rows: number; sample: Record<string, string>[] }[] = [];
  const data: Record<string, ParsedWorkbookRow[]> = {};
  let totalRows = 0;

  for (const sheetSpec of spec.sheets) {
    const sheet = workbook.getWorksheet(sheetSpec.name);
    if (!sheet) {
      errors.push(workbookIssue({ rowNumber: 1, sheet: sheetSpec.name, code: "MISSING_SHEET", message: `Falta la hoja “${sheetSpec.name}”.` }));
      continue;
    }
    const headerRow = sheet.getRow(1);
    const positions = new Map<string, number>();
    for (let index = 1; index <= headerRow.cellCount; index += 1) {
      const rawHeader = cellValue(headerRow.getCell(index).value);
      if (!rawHeader) continue;
      const normalizedHeader = normalizeHeader(rawHeader);
      if (sheetSpec.name === "Compras" && (normalizedHeader === "tasa igv" || rawHeader.includes("%"))) continue;
      const canonical = resolveHeader(sheetSpec.name, sheetSpec.columns, rawHeader);
      if (!canonical) {
        if (normalizedHeader === "accion") continue;
        errors.push(workbookIssue({ rowNumber: 1, sheet: sheetSpec.name, column: rawHeader, value: rawHeader, code: "UNKNOWN_HEADER", message: `La columna “${rawHeader}” no pertenece a la plantilla.` }));
        continue;
      }
      if (positions.has(canonical)) {
        errors.push(workbookIssue({ rowNumber: 1, sheet: sheetSpec.name, field: canonical, code: "DUPLICATE_HEADER", message: `La columna “${friendlyLabel(sheetSpec.name, canonical)}” está repetida.` }));
        continue;
      }
      positions.set(canonical, index);
    }
    for (const column of sheetSpec.columns) if (!positions.has(column) && !sheetSpec.optionalHeaders?.includes(column)) {
      errors.push(workbookIssue({ rowNumber: 1, sheet: sheetSpec.name, field: column, code: "MISSING_HEADER", message: `Falta la columna “${friendlyLabel(sheetSpec.name, column)}”.` }));
    }
    const sample: Record<string, string>[] = [];
    const rows: ParsedWorkbookRow[] = [];
    const uniqueValues = sheetSpec.uniqueBy.map(() => new Map<string, { rowNumber: number; signature: string }>());
    let rowCount = 0;
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const record = Object.fromEntries(sheetSpec.columns.map((column) => [column, positions.has(column) ? cellValue(row.getCell(positions.get(column)!).value) : ""]));
      if (!Object.values(record).some(Boolean)) return;
      rowCount += 1;
      totalRows += 1;
      const required = sheetSpec.required;
      for (const field of required) {
        const legacyReportReference = fileKind === "REPORT" && sheetSpec.name === "Almacén" && Boolean(record.codigo) && ["proveedor_nombre", "moneda"].includes(field);
        if (!record[field] && !legacyReportReference) errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field, code: "REQUIRED_FIELD", message: `“${friendlyLabel(sheetSpec.name, field)}” es obligatorio.`, rawData: record }));
      }
      if (sheetSpec.name === "Almacén" && Number(record.stock_inicial || 0) > 0) {
        for (const field of ["costo_unitario_pen", "fecha_inicial"]) if (!record[field]) errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field, code: "REQUIRED_FIELD", message: `“${friendlyLabel(sheetSpec.name, field)}” es obligatorio cuando existe stock inicial.`, rawData: record }));
      }
      if (sheetSpec.name === "Almacén") {
        if (!record.codigo && ["PRODUCTO_TERMINADO", "FINISHED_PRODUCT"].includes(record.tipo_item.trim().toUpperCase())) {
          errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field: "tipo_item", code: "INVALID_TYPE", message: "Crea el producto terminado y sus variantes desde Productos.", rawData: record }));
        }
        const hasPresentationType = Boolean(record.tipo_presentacion.trim());
        const hasPresentationContent = !isBlankNumericCell(record.contenido_por_presentacion);
        if (hasPresentationType !== hasPresentationContent) {
          const field = hasPresentationType ? "contenido_por_presentacion" : "tipo_presentacion";
          errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field, code: "REQUIRED_FIELD", message: "Tipo de presentación y Contenido por presentación deben completarse juntos.", rawData: record }));
        }
        if (hasPresentationContent && isNumericCell(record.contenido_por_presentacion) && Number(record.contenido_por_presentacion) <= 0) {
          errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field: "contenido_por_presentacion", code: "INVALID_NUMBER", message: "“Contenido por presentación” debe ser mayor que cero.", rawData: record }));
        }
      }
      for (const field of sheetSpec.numeric ?? []) {
        if (!isBlankNumericCell(record[field]) && !isNumericCell(record[field])) {
          errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field, code: "INVALID_NUMBER", message: `“${friendlyLabel(sheetSpec.name, field)}” debe ser numérico.`, rawData: record }));
        }
      }
      const polish = record.pulido_talon?.trim().toUpperCase();
      if (sheetSpec.name === "Productos" && polish && !["SI", "SÍ", "NO"].includes(polish)) {
        errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field: "pulido_talon", code: "INVALID_BOOLEAN", message: "Pulido de talón debe ser SI o NO.", rawData: record }));
      }
      let identicalDuplicate = false;
      const signature = JSON.stringify(record);
      sheetSpec.uniqueBy.forEach((fields, uniqueIndex) => {
        const productCombination = sheetSpec.name === "Productos" && fields.includes("codigo_matriz");
        if (fields.some((field) => !record[field] && !(productCombination && ["color_secundario", "inserto_variante", "pulido_talon", "presentacion_variante"].includes(field)))) return;
        const key = fields.map((field) => {
          if (field === "pulido_talon") {
            const sku = record.sku?.toUpperCase() ?? "";
            const baseSku = sku.replace(/-PRES-[A-Z0-9]+$/, "");
            const polishedSku = baseSku.endsWith("-PUL") && !baseSku.endsWith("-INS-PUL");
            return polish === "SI" || polish === "SÍ" || (!polish && polishedSku) ? "SI" : "NO";
          }
          if (field === "presentacion_variante" && !record[field]) return /-PRES-([A-Z0-9]+)$/.exec(record.sku?.toUpperCase() ?? "")?.[1] ?? "";
          return (record[field] ?? "").trim().toUpperCase();
        }).join("\u001F");
        const first = uniqueValues[uniqueIndex].get(key);
        if (first?.signature === signature) {
          identicalDuplicate = true;
          warnings.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field: fields.join(", "), code: "DUPLICATE_IDENTICAL_SKIPPED", message: `Fila idéntica omitida; ya aparece en la fila ${first.rowNumber}.`, rawData: record }));
        } else if (first) errors.push(workbookIssue({ rowNumber, sheet: sheetSpec.name, field: fields.join(", "), code: "DUPLICATE_CONFLICT", message: `La clave ${fields.map((field) => friendlyLabel(sheetSpec.name, field)).join(" + ")} se repite con datos diferentes (primera aparición en la fila ${first.rowNumber}).`, rawData: record }));
        else uniqueValues[uniqueIndex].set(key, { rowNumber, signature });
      });
      if (!identicalDuplicate) rows.push({ rowNumber, values: record });
      if (!identicalDuplicate && sample.length < 5) sample.push(record);
    });
    preview.push({ sheet: sheetSpec.name, rows: rowCount, sample });
    data[sheetSpec.name] = rows;
  }
  if (totalRows === 0) errors.push(workbookIssue({ rowNumber: 1, code: "EMPTY_FILE", message: "El archivo no contiene filas para procesar." }));
  if (totalRows > 1_000) errors.push(workbookIssue({ rowNumber: 1, code: "ROW_LIMIT_EXCEEDED", message: "El archivo supera el máximo de 1,000 filas." }));
  return { totalRows, errors: errors.slice(0, 200), warnings: warnings.slice(0, 200), preview, data, importMode: fileKind === "REPORT" ? "ONLY_NEW" as const : "CREATE_UPDATE" as const };
}
