"use client";

import { AuditOutlined, CheckCircleOutlined, LinkOutlined, OrderedListOutlined } from "@ant-design/icons";
import { Alert, Card, Col, Collapse, Row, Space, Steps, Table, Tabs, Timeline, Typography } from "antd";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { ColumnsType } from "antd/es/table";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { SystemDopGuide } from "@/components/guide/system-dop-guide";

type FieldRow = { key: string; field: string; required: boolean; rule: string };

const inventoryFields: FieldRow[] = [
  { key: "code", field: "Código", required: false, rule: "En Excel puede dejarse vacío: el sistema genera un correlativo. Los reportes conservan el código generado." },
  { key: "name", field: "Nombre", required: true, rule: "Nombre de la materia prima o merma recuperable." },
  { key: "type", field: "Tipo", required: true, rule: "Materia prima (MP) o Merma (MER). Los productos terminados se generan desde Productos." },
  { key: "supplier", field: "Proveedor", required: true, rule: "En el modal se selecciona un proveedor activo. En Excel debe coincidir por nombre; se ignoran mayúsculas, tildes y espacios repetidos." },
  { key: "currency", field: "Moneda", required: true, rule: "Selecciona una moneda registrada, por ejemplo PEN o USD. En Excel se admite su código o nombre." },
  { key: "unit", field: "Unidad de medida", required: true, rule: "Debe existir previamente en Catálogos: KG, L, UN, PAR, etc." },
];

const purchaseFields: FieldRow[] = [
  { key: "code", field: "Código", required: false, rule: "En Excel puede dejarse vacío: el sistema genera un correlativo. Los reportes conservan el código generado." },
  { key: "date", field: "Fecha de recepción", required: true, rule: "Fecha en la que se recibe físicamente la compra." },
  { key: "supplier", field: "Proveedor", required: true, rule: "Debe existir y estar activo en Catálogos." },
  { key: "document", field: "Documento / guía", required: true, rule: "No puede repetirse para el mismo proveedor y recepción." },
  { key: "lot", field: "Lote del proveedor", required: false, rule: "Opcional, salvo que la materia prima exija control de lote." },
  { key: "presentation", field: "Presentación", required: true, rule: "Tipo, cantidad y contenido. Ejemplo: 20 sacos de 10 kg." },
  { key: "received", field: "Cantidad recibida", required: true, rule: "Calculada: cantidad de presentaciones × contenido. Ejemplo: 20 × 10 = 200 kg." },
  { key: "price", field: "Precio", required: true, rule: "Precio neto por unidad base, mayor que cero." },
  { key: "tax", field: "IGV", required: true, rule: "18% por defecto; admite valores entre 0% y 100%." },
  { key: "status", field: "Estado", required: true, rule: "Pendiente al registrar; luego puede aprobarse o rechazarse." },
  { key: "final", field: "Precio final", required: true, rule: "Precio unitario con IGV = precio × (1 + IGV/100). Total = cantidad recibida × precio unitario con IGV." },
];

const fieldColumns: ColumnsType<FieldRow> = [
  { title: "Campo", dataIndex: "field", width: 180, render: (value) => <Typography.Text strong>{value}</Typography.Text> },
  { title: "Condición", dataIndex: "required", width: 110, render: (value) => <Tag color={value ? "red" : "default"}>{value ? "Obligatorio" : "Opcional"}</Tag> },
  { title: "Validación / ejemplo", dataIndex: "rule" },
];

const dependencies = [
  { key: "analytics", label: "Analítica", children: <p>Resume compras, inventario valorizado, producción, pedidos y alertas. Úsala para detectar stock bajo, pedidos próximos o vencidos y mantenimientos pendientes.</p> },
  { key: "catalogs", label: "Catálogos", children: <><p>Registra unidades, almacenes, monedas, proveedores, clientes, tallas y colores en Datos maestros → Catálogos. Para proveedores y clientes selecciona DNI o RUC. La consulta externa completa los datos disponibles y siempre permite revisarlos antes de guardar.</p><p>Registra vehículos y conductores en sus pestañas de Catálogos. En las guías con esos campos puedes seleccionar un registro activo para autocompletarlo o escribir los datos manualmente.</p></> },
  { key: "inventory", label: "Almacén", children: <p>Necesita unidades, almacenes, proveedores y monedas de Catálogos. Clasifica los ítems como Materia prima, Insumo elaborado o Merma; los productos terminados se generan desde Productos. Puedes registrar una presentación habitual, como BOLSA de 50 KG: es informativa y muestra la equivalencia del saldo, pero no cambia el stock ni el kardex. Para obtener un insumo C a partir de A y B, registra C con tipo Insumo elaborado y crea su composición desde Recetas. Si ese insumo también se vende, usa <strong>Publicar</strong>: el producto comercial reutilizará el mismo stock y unidad base.</p> },
  { key: "products", label: "Productos", children: <p>Registra las tallas y colores en Datos maestros → Catálogos. En Bebé, las tallas 20 a 26 se identifican como B20 a B26. Asigna uno o varios tipos de planta al modelo y registra nuevos tipos en Datos maestros → Catálogos → Tipos de planta. Puedes dar de alta una talla o un color desde el formulario de Producto. Al crear un producto puedes elegir varios grupos y seleccionar Desde y Hasta para cada rango. Usa Agregar variantes en un producto existente para crear las combinaciones nuevas con las tallas registradas y los colores seleccionados. El material es opcional e incluye RB y Expanso (EXP). Al crear un color, basta con su código y nombre. Puedes configurar los precios netos mayorista, semimayorista y minorista del producto en soles. El cliente se registra como semimayorista por defecto. Puedes cambiar el tipo en Catálogos para sugerir el precio en pedidos y cotizaciones. El producto define el modelo y sus variantes; cliente, marca, cerco e insertos se seleccionan al registrar el pedido. Cada variante admite C1 obligatorio y C2 opcional; el SKU se genera como MATRIZ-C1[-C2]-TALLA y queda vinculado al producto terminado en Almacén. Un insumo elaborado vendible, como una lámina de caucho, puede publicarse desde Almacén como producto estándar sin duplicar su existencia.</p> },
  { key: "purchases", label: "Compras", children: <p>Necesita proveedor, moneda, almacén y materias primas previamente registradas. Solo una compra aprobada incrementa el stock.</p> },
  { key: "recipes", label: "Recetas", children: <p>Concentra todas las combinaciones de materiales. El rendimiento indica cuánto se obtiene con las cantidades registradas. Crear o activar no cambia existencias. Para un insumo elaborado puedes usar Enviar a Almacén si es una transformación simple, o Crear orden de producción cuando debas controlar máquina, reserva, mano de obra, energía, agua y otros costos productivos.</p> },
  { key: "costs", label: "Estructura de costos", children: <p>Parte de la versión vigente de cada receta. El costo de materiales se toma del almacén y se suman cuatro importes directos por lote completo: tarifa de mano de obra, tarifa de energía, tarifa de agua y tarifa o costo de maquinaria. No se solicitan horas, kWh ni volumen de agua. El costo unitario es el costo total del lote dividido entre el rendimiento de la receta.</p> },
  { key: "production", label: "Producción", children: <p>Admite productos terminados e insumos elaborados. Para suelas, selecciona C1 y C2 si es bicolor, programa tallas y vincula pedidos. Para un insumo, selecciona su receta, cantidad, almacén y máquina sin pedir SKU ni tallas. Al iniciar se consumen los materiales; al finalizar se ingresa la cantidad real y el costo incluye materiales más mano de obra, energía, agua y maquinaria. Para descargar la hoja por talla de un producto terminado, pide al Asistente IA «Descarga la hoja de producción de la orden 0003» y pulsa <strong>Descargar hoja de producción (PDF)</strong>. Si el correlativo coincide con varias órdenes, usa el código completo.</p> },
  { key: "machinery", label: "Maquinaria", children: <p>Registra prensas, inyectoras y otros equipos. Mantén su estado, fechas, costos de mantenimiento y reparaciones; los vencimientos alimentan las alertas y el Calendario. En <strong>Parámetros</strong> puedes guardar fichas versionadas por máquina, estación y canal, cargar una estructura para inyectora estática o rotativa e imprimir la revisión que utilizará el operario. Registra únicamente valores confirmados por personal autorizado y conserva una nueva revisión cuando cambie el material, molde o configuración.</p> },
  { key: "quotations", label: "Cotizaciones", children: <p>Prepara una propuesta por cliente, moneda, vigencia, productos, descuento, IGV y condiciones comerciales. Mientras sea cotización no reserva ni descuenta stock. Después de aprobarla, usa Crear pedido: se genera un Pedido en borrador y la reserva recién ocurrirá cuando ese pedido sea confirmado.</p> },
  { key: "orders", label: "Pedidos", children: <><p>Necesita un cliente y variantes de Productos. Un pedido nuevo inicia con atención <strong>Para producir</strong> y puedes cambiarla antes de guardarlo. También puedes pedir al Asistente IA que prepare el borrador indicando cliente, matriz, tallas, cantidades y tarifa; el botón Plantillas permite completar bases protegidas de Cotización, Pedido, Producción o Venta, crear una copia personal y editarla sin afectar la principal. Debes revisar la tarjeta y confirmar cada creación. Para un pedido ya confirmado y pendiente puedes pedir «Prepara una orden de producción para PED-…»: el chat separa combinaciones incompatibles y crea solo un borrador, sin reservar materiales ni iniciar producción. Una vez despachado, «Prepara una venta para PED-…» toma lo realmente empacado y crea un borrador a crédito, sin volver a mover stock ni emitir a SUNAT.</p><p>Pide al Asistente IA «Muéstrame los últimos 5 pedidos de Jaguar» y pulsa <strong>Ver en Pedidos</strong> para abrir el listado con los filtros aplicados.</p></> },
  { key: "pick-pack", label: "Pick & Pack y despacho", children: <p>Necesita un pedido confirmado. Picking registra lo recogido, packing registra lo empacado y cualquier diferencia exige una incidencia. Solo al despachar se descuenta del kardex la cantidad realmente empacada.</p> },
  { key: "sales", label: "Ventas", children: <p>Se crea desde uno o varios pedidos ya despachados del mismo cliente. Usa la cantidad realmente empacada, permite registrar el documento comercial interno y pagos parciales, y no vuelve a descontar stock. También puedes pedir al Asistente IA «Prepara una venta para el pedido PED-…»; revisa cliente, cantidades, precios, documento y pago antes de confirmar el borrador. Para una venta ya creada puedes pedir «Prepara la factura para VTA-…»: el chat valida RUC, vencimiento, total y serie, y muestra una advertencia antes del botón que realmente la envía a SUNAT.</p> },
  { key: "calendar", label: "Calendario", children: <p>Se alimenta automáticamente de Pedidos, Producción, Pick & Pack y Mantenimiento. Los eventos manuales sirven para inventarios físicos, reuniones y tareas internas; en la vista Tareas pueden arrastrarse entre Pendiente, Finalizado y Cancelado.</p> },
  { key: "whiteboard", label: "Pizarra", children: <p>Es una biblioteca compartida por empresa para conservar varias pizarras con nombre. Usa Nueva pizarra para iniciar un lienzo, Guardar para confirmar o cambiar su nombre y el selector para volver a abrirla. Puedes dibujar con mouse, dedo o lápiz de tablet, pegar capturas con Ctrl+V, soltar archivos JPEG, PNG o WebP, mover y redimensionar elementos. El borrador elimina trazos completos sin afectar notas o imágenes. Los cambios se guardan automáticamente y una revisión evita sobrescribir silenciosamente el trabajo de otra persona. Exportar PNG descarga la pizarra completa y se habilita de nuevo cuando detecta un cambio.</p> },
  { key: "access", label: "Usuarios, roles, sesiones y apariencia", children: <p>El SUPERADMIN crea o edita usuarios, asigna roles, restablece contraseñas y revisa sesiones activas con hora e IP disponible. Revocar una sesión cierra el acceso de ese dispositivo. Cada usuario puede abrir el botón de tema de la barra superior y guardar su propia combinación: verde, morado, rosado o violeta, en modo claro u oscuro.</p> },
  { key: "excel", label: "Excel e importaciones", children: <p>Compras, Almacén, Recetas, Productos y Pedidos tienen plantilla, importación y reporte. En Almacén, Tipo de presentación y Contenido por presentación son opcionales, pero deben completarse juntos; el contenido usa la unidad base. En Recetas usa una fila por ingrediente: Tipo de resultado acepta PRODUCCION o ALMACEN, y Código del resultado identifica el producto final o insumo elaborado. Un código de receta existente crea una nueva versión; los repetidos de un reporte se omiten. Las cantidades admiten hasta 3 decimales, los importes 2 y los costos unitarios o tipos de cambio hasta 3.</p> },
];

const criticalRules = [
  { key: "workspace-tabs", label: "¿Cómo uso las pestañas de módulos?", children: <p>Al seleccionar un módulo en el menú lateral se abre una pestaña interna debajo de la barra superior. Una pestaña existente se reutiliza y recuerda la última subvista visitada. También puedes hacer clic derecho sobre el nombre de un módulo y elegir <strong>Abrir enlace en una pestaña nueva</strong> para trabajar con otro módulo en una pestaña del navegador. Puedes mantener hasta ocho módulos internos, cerrar una pestaña o usar el menú de opciones para cerrar las demás. Analítica permanece disponible como pestaña principal.</p> },
  { key: "stock", label: "¿Cuándo cambia el stock?", children: <p>Una compra solo ingresa stock al aprobarse. Crear o activar una receta no mueve existencias. La elaboración directa mueve stock al confirmarse; una orden de Producción consume al iniciar e ingresa el producto terminado o insumo elaborado al finalizar. Pick & Pack descuenta al despachar. Registrar o emitir una Venta no descuenta nuevamente.</p> },
  { key: "finished", label: "¿Dónde registro un producto terminado?", children: <p>Regístralo en Productos. En el Excel de Almacén, reimportar su fila conserva el SKU, el vínculo y el material de la variante. Al crear matriz, tallas y colores se genera cada SKU y su existencia terminada con stock cero.</p> },
  { key: "waste", label: "¿Cómo manejo la merma?", children: <p>Si el sobrante es medible, almacenado y reutilizable, regístralo en Almacén como tipo Merma y podrás usarlo después como ingrediente. La pérdida real del proceso se declara por material al finalizar la orden de producción, porque puede variar entre órdenes.</p> },
  { key: "intermediate", label: "¿Cómo creo un insumo con otros insumos?", children: <p>Crea C en Almacén como Insumo elaborado y con stock cero. Luego crea y activa una Receta con C como resultado y agrega A y B como ingredientes. Usa Enviar a Almacén para una transformación simple. Si intervienen máquina, mano de obra, energía o agua, usa Crear orden de producción: el sistema reservará y consumirá A/B, y al cierre ingresará C con el costo completo del proceso.</p> },
  { key: "dual-use", label: "¿Un insumo elaborado también puede venderse?", children: <p>Sí. Desde Almacén usa Publicar sobre el insumo elaborado. Se crea su ficha comercial y una variante estándar vinculada a la misma existencia. Por ejemplo, la lámina de caucho continúa medida en kg: venderla descuenta esos kg y usarla en otra receta descuenta del mismo saldo.</p> },
  { key: "production-status", label: "Estados de Producción", children: <p>Pendiente → En curso → Finalizado. El tablero permite cambiar el estado arrastrando tarjetas también en móvil; las transiciones aplican las mismas reglas de stock y Kardex.</p> },
  { key: "passwords", label: "Contraseñas y sesiones", children: <p>Las contraseñas no pueden visualizarse porque se guardan como hash. El SUPERADMIN puede asignar una contraseña temporal de al menos 6 caracteres; el usuario deberá cambiarla y sus sesiones anteriores quedarán revocadas.</p> },
  { key: "product-delete", label: "¿Cómo elimino un producto o variante?", children: <p>En Productos usa Eliminar en la fila principal o en la variante desplegada. El borrado definitivo solo procede si nunca tuvo recetas, stock, movimientos, pedidos, cotizaciones, ventas ni producción. Si ya existe historial, conserva la trazabilidad inactivando el producto desde Editar o usando Inactivar en la variante.</p> },
  { key: "decimals", label: "¿Cuántos decimales debo registrar?", children: <p>Para cantidades físicas, stock, rendimiento y merma usa hasta 3 decimales: por ejemplo 9.1 kg o 0.125 kg. Pares, presentaciones y otros conteos discretos son enteros. Los importes monetarios se muestran con 2 decimales; costos unitarios y tipos de cambio, con hasta 3. El sistema conserva la precisión interna necesaria para calcular costos y valorizaciones.</p> },
  { key: "taxpayer", label: "Consulta DNI/RUC", children: <p>En Catálogos o en el alta rápida, elige DNI o RUC e ingresa el número completo. La consulta carga los datos disponibles. Si solo recibes el nombre o una parte de la ubicación, completa los campos pendientes antes de guardar.</p> },
];

const systemFlowTabs = [
  {
    key: "masters",
    label: "1. Insumos y productos",
    children: <div className="guide-system-flow">
      <Steps current={-1} responsive size="small" items={[
        { title: "Catálogos", description: "Unidades, almacenes, proveedores, monedas, clientes, tallas y colores." },
        { title: "Almacén", description: "Registra materias primas, insumos elaborados y mermas en su unidad base." },
        { title: "Productos", description: "Define el modelo, código de matriz, tallas y colores C1/C2." },
        { title: "Variantes y SKU", description: "Cada combinación genera su SKU y una existencia terminada con stock cero." },
        { title: "Recetas", description: "Combina ingredientes, rendimiento y un resultado: producto o insumo elaborado." },
        { title: "Costos", description: "Materiales más mano de obra, energía, agua y maquinaria por lote." },
      ]} />
      <Alert type="info" showIcon message="Dos formas de registrar existencias" description="Las materias primas, insumos elaborados y mermas se registran en Almacén. Los productos terminados nacen desde Productos al crear sus variantes; no se duplican manualmente en Almacén." />
    </div>,
  },
  {
    key: "production-flow",
    label: "2. Compras y producción",
    children: <div className="guide-system-flow">
      <Steps current={-1} responsive size="small" items={[
        { title: "Compra", description: "Proveedor, documento, presentación, cantidad, precio, moneda e IGV." },
        { title: "Aprobación", description: "La compra aprobada ingresa materias primas y actualiza el costo promedio." },
        { title: "Receta activa", description: "Define cuánto material consume una ejecución y cuál es su rendimiento." },
        { title: "Elegir proceso", description: "Transformación directa a Almacén u orden formal de Producción." },
        { title: "Reservar e iniciar", description: "La reserva no descuenta; al iniciar se consumen ingredientes y se registra Kardex." },
        { title: "Finalizar", description: "Registra cantidad buena, merma real y costos productivos." },
        { title: "Resultado", description: "Ingresa el producto terminado o insumo elaborado con su costo real." },
      ]} />
      <Alert type="warning" showIcon message="El stock cambia en momentos específicos" description="Compras ingresa stock al aprobar. Producción consume al iniciar e ingresa el resultado al finalizar. Crear o activar una receta no mueve existencias." />
    </div>,
  },
  {
    key: "commercial",
    label: "3. Pedido, despacho y venta",
    children: <div className="guide-system-flow">
      <Steps current={-1} responsive size="small" items={[
        { title: "Cotización", description: "Se envía, aprueba y convierte en pedido sin reservar stock todavía." },
        { title: "Pedido", description: "Al confirmar reserva productos terminados; los faltantes pueden pasar a Producción." },
        { title: "Pick & Pack", description: "Registra cantidades recogidas, empacadas, paquetes e incidencias." },
        { title: "Despacho", description: "Descuenta del Kardex únicamente lo realmente empacado." },
        { title: "Venta", description: "Consolida pedidos despachados del mismo cliente y genera el documento interno." },
        { title: "Cobranza", description: "Controla pagos pendientes, parciales o completos y el saldo por cobrar." },
      ]} />
      <Alert type="success" showIcon message="Sin doble descuento de stock" description="Ventas documenta y cobra lo ya despachado; no vuelve a mover existencias." />
    </div>,
  },
];

export function OperationsGuide() {
  return (
    <>
      <div className="page-heading">
        <ModuleHeadingIntro title="Guía de operación" eyebrow="Ayuda" description="Consulta el orden recomendado, las dependencias entre módulos y los campos obligatorios antes de registrar información." />
      </div>

      <Alert type="info" showIcon message="Orden recomendado para iniciar" description="Configura accesos y Catálogos; registra materias primas y mermas; crea Productos y Recetas; luego opera Compras, Cotizaciones, Pedidos, Producción y Despacho." style={{ marginBottom: 18 }} />
      <Alert type="success" showIcon message="Códigos automáticos" description="Compras (CMP), materias primas (MP), mermas (MER), productos terminados (PT), recetas (REC), producción (OP), maquinaria (MAQ), cotizaciones (COT), pedidos (PED), Pick & Pack (PP), ventas (VTA), proveedores (PROV) y clientes (CLI) reciben su código al guardar. En Excel deja el código vacío para crear; conserva el código del reporte para reconocer un registro existente." style={{ marginBottom: 18 }} />
      <Alert type="info" showIcon message="Automatizaciones principales" description="Los SKU se generan desde Matriz-C1[-C2]-Talla; el stock se actualiza mediante documentos operativos; el Calendario concentra fechas y las alertas aparecen en Analítica y Notificaciones." style={{ marginBottom: 18 }} />

      <Card className="section-card guide-flow-card" title={<Space><LinkOutlined />Flujo completo del sistema</Space>}>
        <Tabs items={systemFlowTabs} defaultActiveKey="masters" />
      </Card>

      <SystemDopGuide />

      <Row gutter={[18, 18]}>
        <Col xs={24} lg={10}>
          <Card className="section-card" title={<Space><OrderedListOutlined />Flujo inicial</Space>}>
            <Timeline items={[
              { color: "green", children: <><strong>1. Accesos y Catálogos</strong><br />Usuarios, roles, unidades, almacenes, monedas y terceros.</> },
              { color: "green", children: <><strong>2. Almacén</strong><br />Materias primas y mermas con stock cero o saldo físico verificado.</> },
              { color: "green", children: <><strong>3. Productos</strong><br />Matriz, tallas, colores y SKU terminados automáticos.</> },
              { color: "green", children: <><strong>4. Compras y Recetas</strong><br />Abastece insumos y define formulaciones con rendimiento en pares.</> },
              { color: "green", children: <><strong>5. Cotizaciones, Pedidos y Producción</strong><br />Cotiza sin afectar stock; al aprobar convierte a pedido y programa por talla, colores, máquina y turnos.</> },
              { color: "blue", children: <><strong>6. Pick & Pack y Ventas</strong><br />Recoge, empaca, despacha y registra el documento comercial y sus pagos.</> },
              { color: "blue", children: <><strong>7. Control</strong><br />Supervisa Analítica, Calendario, alertas, Kardex y sesiones.</> },
            ]} />
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card className="section-card" title={<Space><LinkOutlined />Dependencias por módulo</Space>}>
            <Collapse items={dependencies} defaultActiveKey={["inventory", "products", "production"]} />
          </Card>
        </Col>
      </Row>

      <Card className="section-card guide-fields-card" title={<Space><LinkOutlined />Reglas críticas del sistema</Space>}>
        <Collapse items={criticalRules} defaultActiveKey={["stock", "finished", "waste"]} />
      </Card>

      <Card className="section-card guide-fields-card" title={<Space><AuditOutlined />Puesta en marcha del stock</Space>}>
        <Alert
          type="warning"
          showIcon
          message="No cargues cantidades antiguas si ya hubo consumo"
          description="Registra los ítems con stock cero y utiliza como saldo inicial únicamente la cantidad que resulte del conteo o pesaje físico actual."
          style={{ marginBottom: 18 }}
        />
        <Timeline items={[
          { color: "green", children: <><strong>1. Registra el catálogo en cero</strong><br />Crea materias primas y mermas sin inventar existencias. Los terminados nacen desde Productos.</> },
          { color: "green", children: <><strong>2. Define una fecha de corte</strong><br />Realiza el conteo o pesaje físico y evita movimientos mientras termina el levantamiento.</> },
          { color: "green", children: <><strong>3. Registra el saldo verificado</strong><br />En Almacén abre Más acciones → Registrar saldo inicial. Indica almacén, cantidad, costo y lote cuando corresponda.</> },
          { color: "green", children: <><strong>4. Revisa el kardex</strong><br />Confirma que cada ítem tenga la cantidad y valoración correctas antes de iniciar Compras y Producción.</> },
          { color: "blue", children: <><strong>5. Continúa con la operación normal</strong><br />Desde la fecha de corte, el stock cambia mediante compras aprobadas, consumos y terminaciones de producción.</> },
        ]} />
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          El saldo inicial se usa una sola vez por existencia. No sirve para corregir diferencias posteriores y será rechazado si el ítem o lote ya tiene movimientos.
        </Typography.Paragraph>
      </Card>

      <Card className="section-card guide-fields-card" title={<Space><CheckCircleOutlined />Campos obligatorios de Almacén</Space>}>
        <Table rowKey="key" size="small" columns={fieldColumns} dataSource={inventoryFields} pagination={false} scroll={{ x: 620 }} />
      </Card>
      <Card className="section-card guide-fields-card" title={<Space><CheckCircleOutlined />Campos de Compras</Space>}>
        <Table rowKey="key" size="small" columns={fieldColumns} dataSource={purchaseFields} pagination={false} scroll={{ x: 700 }} />
      </Card>
    </>
  );
}
