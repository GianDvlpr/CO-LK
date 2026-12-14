# Campos de importación y reportes Excel

Actualizado el 12/12/2026.

## Regla general

Todas las columnas deben permanecer en la plantilla y conservar exactamente su encabezado. Esto permite que plantilla, importación y reporte usen el mismo formato. Sin embargo, no todas las celdas son obligatorias.

Las plantillas identifican los campos obligatorios en verde oscuro y los opcionales en gris. La hoja `Instrucciones` enumera ambos grupos por hoja.

La misma hoja también incluye un ejemplo concreto por cada campo (códigos, fechas, cantidades, moneda, estados y valores SI/NO). Los ejemplos son orientativos: deben reemplazarse por datos reales antes de cargar el archivo.

## Campos obligatorios

| Módulo | Hoja | Campos obligatorios |
| --- | --- | --- |
| Compras | Compras | `fecha_recepcion`, `proveedor_codigo`, `numero_documento`, `moneda`, `estado`, `linea_numero`, `material_codigo`, `cantidad_presentaciones`, `tipo_presentacion`, `contenido_por_presentacion`, `unidad_contenido`, `precio_neto_unidad_base` |
| Almacén | Almacén | `nombre`, `tipo_item`, `unidad_base` |
| Recetas | Recetas | `referencia_carga`, `tipo_resultado`, `resultado_codigo`, `version`, `rendimiento`, `material_codigo`, `cantidad` |
| Productos | Productos | `referencia_carga`, `codigo_matriz`, `nombre`, `talla`, `color`, `unidad` |
| Pedidos | Pedidos | `referencia_carga`, `cliente_codigo`, `fecha`, `linea_numero`, `sku`, `cantidad`, `precio_neto_unitario` |

Los demás campos pueden quedar vacíos. Algunos reciben valores predeterminados: IGV configurable por empresa (18 % por defecto), tipo de cambio 1, stock mínimo 0, activo `SI`, modo de lote `NONE` y secuencias automáticas cuando corresponde. En Recetas, `tipo_resultado` admite `PRODUCCION` o `ALMACEN`; `resultado_codigo` contiene el código del producto final o del insumo elaborado. Se usa una fila por ingrediente. La merma real se registra al ejecutar la receta, no al definirla en Excel.

En Productos, `precio_mayorista`, `precio_semimayorista` y `precio_minorista`, y en Pedidos, `precio_neto_unitario`, admiten y conservan 5 decimales. Los subtotales, el IGV y los totales se presentan con 2 decimales.

En Pedidos, la columna opcional `atencion` admite `STOCK` o `PRODUCCION`; vacía equivale a `STOCK`.

En Compras ya no se solicita la tasa de IGV por línea: la importación usa el IGV configurado en Catálogos → Configuración general. Los archivos anteriores que todavía traen la columna `IGV (%)` siguen siendo válidos; esa columna se ignora.

En Almacén, `proveedor_nombre` y `moneda` son opcionales. Si se informan, `proveedor_nombre` hace match contra un proveedor activo ignorando mayúsculas, tildes y espacios repetidos, y `moneda` acepta el código o nombre de una moneda registrada. El proveedor del ítem es solo una referencia predeterminada; cada compra define obligatoriamente su propio proveedor y moneda.

El encabezado visible es `Costo unitario`; la moneda se registra por separado en la columna `Moneda`. El identificador técnico interno `costo_unitario_pen` se conserva únicamente para mantener compatibilidad con archivos generados anteriormente.

El ítem también puede registrar datos de referencia para sus pedidos al proveedor: `codigo_producto_proveedor` (código con el que el proveedor identifica el producto), `precio_neto` y `tasa_igv` (porcentaje). El `costo_total` se recalcula como `precio_neto × (1 + IGV/100)` y usa el IGV configurado por empresa (18 % por defecto). Estos valores no modifican la valorización del saldo inicial ni generan movimientos. Las cuatro columnas son opcionales: los archivos generados con versiones anteriores siguen siendo válidos y una celda vacía conserva el valor ya registrado en el ítem.

La presentación habitual del ítem se registra con `tipo_presentacion` y `contenido_por_presentacion`. Ambas columnas son opcionales, pero si se completa una también debe completarse la otra; el contenido debe ser mayor que cero y queda expresado en `unidad_base`. Ejemplo: `BOLSA` + `50` + `KG`. Sirven para mostrar equivalencias calculadas del stock (170 KG = 3 bolsas completas + 20 KG remanentes), sin crear movimientos ni llevar trazabilidad física de cada envase. En una actualización Excel, dejar ambas celdas vacías conserva la presentación existente.

## Códigos automáticos

Los códigos oficiales no se escriben al crear registros desde la aplicación. Se generan dentro de la misma transacción de guardado, por empresa, sin reutilizar números y con bloqueo para evitar duplicados concurrentes.

| Registro | Formato | Ejemplo |
| --- | --- | --- |
| Compra | `CMP-AÑO-######` | `CMP-2026-000001` |
| Materia prima | `MP-######` | `MP-000001` |
| Producto terminado de almacén | `PT-######` | `PT-000001` |
| Producto (modelo) | `PROD-AÑO-######` | `PROD-2026-000001` |
| Receta | `REC-######` | `REC-000001` |
| Orden de producción | `OP-AÑO-######` | `OP-2026-000001` |
| Maquinaria | `MAQ-######` | `MAQ-000001` |
| Pedido | `PED-AÑO-######` | `PED-2026-000001` |
| Pick & Pack | `PP-AÑO-######` | `PP-2026-000001` |
| Proveedor | `PROV-######` | `PROV-000001` |
| Cliente | `CLI-######` | `CLI-000001` |

En una plantilla Excel, un código vacío significa “crear” y el sistema asigna el siguiente correlativo. Un código informado significa “registro existente” y permite reconocer una fila proveniente de un reporte. Los reportes siempre incluyen el código oficial.

## Columnas informativas o calculadas

Esta sección aclara qué columnas son solo informativas y cuáles tienen un tratamiento especial durante la importación:

- Compras: `tipo_documento`, `fecha_tipo_cambio`, `fuente_tipo_cambio`, `estado`, `observaciones`, `tipo_presentacion`, `unidad_contenido`, `precio_unitario_con_igv`, `subtotal_neto`, `igv` y `total_linea`.
- Almacén: `tipo_item` acepta `MATERIA_PRIMA`, `COMPONENTE`, `INSUMO_ELABORADO`, `MERMA` y `PRODUCTO_TERMINADO`. `COMPONENTE` se usa para cercos, viras e insertos; `material_componente` es opcional y acepta `EXP`, `TR`, `PU` o `EVA` como campo editable para ese tipo. Al reimportar una variante terminada, el material exportado o una celda vacía conservan su material. El alta, la clasificación como terminado y los cambios de nombre, material, unidad y activación de la variante se gestionan desde Productos. `almacen_codigo` define el sector del ítem (obligatorio para materia prima y componente en la aplicación; si se deja vacío al importar se usa `PRINCIPAL`) y, cuando hay stock inicial, también el almacén del movimiento. `stock_inicial`, `costo_unitario_pen`, `lote` y `fecha_inicial` pueden quedar vacíos si no hay stock inicial. `codigo_producto_proveedor`, `precio_neto` y `tasa_igv` son datos de referencia; `costo_total` se recalcula y no determina la importación.
- Recetas: `producto_codigo` se conserva por compatibilidad con archivos antiguos; `variante_sku`, `unidad_salida` y `estado` son informativos. La importación crea la receta o versión como borrador. `costo_manual` es opcional y sin IGV; el costo calculado (sin IGV) se obtiene siempre en el sistema a partir de los materiales y no se importa.
- En Productos, `material` es opcional y acepta `TR`, `PU`, `EVA`, caucho `RB` o Expanso `EXP`. Si un archivo anterior usa `PVC`, se guarda como `EXP`. Se aplica a todas las variantes del producto terminado. `precio_mayorista`, `precio_semimayorista` y `precio_minorista` son tarifas netas opcionales en soles, conservan 5 decimales y siguen disponibles en la plantilla y el reporte. Una celda vacía conserva el precio anterior y las variantes de un mismo producto deben coincidir en las tarifas informadas. Para quitar una tarifa, borra el importe en **Productos → Editar → Precios unitarios sin IGV (S/)**. `categoria` y `precio_venta` son informativas. Cliente, marca, cerco e ítems de inserto de punta y talón se seleccionan en el pedido.
- En Productos, `talla` usa el código completo registrado en **Datos maestros → Catálogos → Tallas**. Bebé usa el prefijo `B` y tiene las tallas iniciales `B20` a `B26`. El prefijo distingue hormas con el mismo número, como `B26` y `N26`. `color` (C1) y `color_secundario` (C2 opcional) usan códigos distintos del catálogo **Colores** cuando se completan ambos.
- La columna opcional **Tipos de planta** (`tipos_planta`) usa nombres del catálogo de la empresa. Para varios tipos, sepáralos con punto y coma, por ejemplo `CASUAL; URBANO`. Las filas del mismo producto que informen tipos deben indicar la misma selección. Si la columna está vacía o ausente, se conservan los tipos que ya tiene el producto. Para quitar todos los tipos, usa **Editar producto**.
- Pedidos: `marca_cliente` es opcional y debe pertenecer al cliente. `cerco_codigo`, `inserto_punta_codigo` e `inserto_talon_codigo` son adiciones opcionales por línea y deben referenciar ítems activos de tipo `COMPONENTE` en Almacén. `moneda`, `tipo_cambio_pen`, `estado`, `tasa_igv`, `subtotal_neto`, `igv` y `total_linea` son informativas. La columna opcional `atencion` acepta `STOCK` o `PRODUCCION` (vacía equivale a `STOCK`). El pedido importado queda en borrador.

## Prevención de duplicados y modo “Solo nuevos”

- Los reportes descargados quedan marcados internamente como `REPORT` y al volver a cargarlos se procesan por defecto en modo `ONLY_NEW`.
- Después de validar, el usuario puede cambiar el modo a `CREATE_UPDATE` (Crear o actualizar) para aplicar los cambios del archivo sobre los registros existentes. En Almacén y Productos se actualizan los campos modificados; en Recetas el código existente crea una nueva versión.
- En modo `ONLY_NEW`, una clave que ya existe en la base de datos se omite: no se duplica y tampoco sobrescribe el registro existente.
- Al elegir `CREATE_UPDATE` se actualizan todos los campos modificados de la fila; si el archivo es antiguo puede sobrescribir datos más recientes.
- Al actualizar un registro existente no se reaplica el `stock_inicial` del archivo: solo las filas nuevas registran saldo inicial. Los ajustes posteriores se hacen con movimientos de ajuste.
- El resultado de la confirmación separa cuántos registros nuevos fueron agregados y cuántos existentes fueron omitidos.
- La validación previa revisa campos obligatorios, encabezados y valores numéricos. En celdas numéricas, `-`, `—` y `N/A` se interpretan como vacío; un texto no numérico se informa como error por fila antes de permitir la confirmación.
- La validación previa detecta claves repetidas dentro del mismo libro, ignorando diferencias entre mayúsculas y minúsculas. Una fila completamente idéntica se omite con advertencia; la misma clave con datos diferentes es un conflicto bloqueante.
- En una plantilla de carga manual, el sistema infiere la operación: sin código crea; con código busca el registro existente.
- Compras y Pedidos no sobrescriben un código o número ya registrado.
- Almacén y Productos actualizan el registro cuando reciben un código existente.
- En Productos, usa una fila por combinación de talla, colores, inserto, pulido de talón y presentación. Las filas de un modelo nuevo comparten la misma `referencia_carga` y pueden usar varios grupos. El sistema genera cada SKU con el formato `MATRIZ-C1[-C2]-TALLA[-INS-INSERTO][-PUL][-PRES-PRESENTACIÓN]`. `inserto_variante`, `nombre_variante`, `pulido_talon` y `presentacion_variante` son opcionales. El campo `pulido_talon` acepta `SI` o `NO`. Al actualizar por SKU, una celda vacía conserva el valor existente.
- Para añadir variantes a un modelo existente desde Excel, informa su `producto_codigo` y confirma en **Crear o actualizar**. **Solo nuevos** omite el producto existente completo. En una fila nueva, deja el SKU vacío para que el sistema lo genere. Conserva el SKU de las filas exportadas que quieras actualizar.
- En Recetas, un código existente crea una nueva versión; no duplica la cabecera de receta.
- El stock inicial se rechaza cuando el ítem ya tiene movimientos.
- La confirmación es transaccional: si una fila presenta conflicto, se revierte el archivo completo.
- El mismo archivo validado no puede confirmarse dos veces; se comprueba su huella SHA-256 y el estado del trabajo de importación.

## Filtro de reportes

La vista de Importaciones y cada vista de módulo permiten seleccionar fecha inicial y final. Ambas fechas están incluidas. Desde Compras, Almacén, Recetas, Productos y Pedidos se puede descargar la plantilla, descargar el reporte filtrado, validar y confirmar la carga sin abandonar el módulo.

| Reporte | Fecha utilizada para el filtro |
| --- | --- |
| Compras | Fecha de recepción |
| Pedidos | Fecha del pedido |
| Almacén | Fecha de creación del ítem |
| Recetas | Fecha de creación de la receta |
| Productos | Fecha de creación del producto |

El periodo aparece en la hoja `Instrucciones` y en el nombre del archivo descargado.

## Panel de analítica

La opción anterior `Resumen` se denomina ahora `Analítica`. El panel muestra inventario valorizado, compras pendientes, pedidos con entrega vencida o próxima, alertas de stock mínimo/agotado, distribuciones por estado y los productos más pedidos. El rango de fechas del panel controla Compras, Pedidos y Producción; las alertas de inventario representan el saldo actual.
