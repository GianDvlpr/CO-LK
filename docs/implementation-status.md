# Estado de implementación

Actualizado el 12/12/2026.

## Completado

- Tarifas comerciales por tipo de cliente implementadas en Productos, Catálogos, pedidos manuales y por foto, cotizaciones y Excel. El tipo predeterminado es semimayorista. Los precios se consultan y editan en el formulario del producto y están disponibles en Excel.
- El alta rápida y Catálogos consultan el DNI o RUC al completar el número. La ubicación recibida se puede editar. Con un RUC incompleto se intenta recuperar la ubicación mediante la fuente de respaldo.

- Asistente IA comercial flotante disponible desde todo el dashboard, con OpenAI/ChatGPT, Anthropic/Claude y DeepSeek; `SUPERADMIN` también puede evaluar una lista cerrada de endpoints experimentales de NVIDIA Build (Kimi, Mistral, Nemotron, MiniMax, GLM y Laguna). Mantiene herramientas controladas para ventas y documentos electrónicos, límites de uso, auditoría y aislamiento por empresa. También prepara cotizaciones desde cliente, matriz y cantidades por talla, resuelve registros y tarifas vigentes y exige una confirmación explícita en la interfaz antes de crear el borrador.
- Recuperación aumentada con la documentación funcional vigente de LKINNOVA: índice determinista generado durante el build, búsqueda con fuentes y secciones, y exclusión deliberada de documentos históricos de `docs/phase-0/`.
- Repositorio documental privado integrado con la API del Ubuntu: los usuarios con `sales.print` pueden archivar PDF, XML o CDR de un documento electrónico; el XML se indexa para consultas citadas desde el chat y las operaciones quedan auditadas.
- Gate de fase 0 aprobado y registrado (10/10 decisiones).
- Base Next.js, React, TypeScript, Ant Design y estructura modular.
- Navegación responsive y pantallas de referencia para todos los módulos del MVP, con pestañas internas persistentes por usuario, reutilización de módulos abiertos y límite de ocho pestañas.
- Temas persistentes por usuario con modo claro/oscuro y paletas verde, morado, rosado o violeta; la selección adapta navegación, superficies, controles y gráficos, y se conserva entre dispositivos.
- Plantillas Excel de Compras, Almacén, Recetas, Pedidos y Productos.
- Proyecto Neon vinculado a la rama `production`, variables locales descargadas y MCP configurado.
- El 12/12/2026 se verificó que Neon `production` quedó al día hasta `20261214120000_product_variant_presentation`. El catálogo inicial de 17 tipos de planta quedó registrado en ambas empresas.
- Clientes Pusher de navegador y servidor; clave pública y cluster configurados.
- Esquema Prisma inicial validado con compras, inventario/kardex, productos, recetas, producción, pedidos, usuarios, RBAC, importaciones, auditoría, notificaciones y outbox.
- Migración SQL inicial generada por el motor de Prisma.
- Migración inicial aplicada en Neon y seed idempotente ejecutado para empresa, unidades, monedas, almacén, permisos, roles `SUPERADMIN`/`ADMIN` y sus cuentas iniciales.
- Primera regla de dominio de Compras: presentación × contenido, subtotal, IGV y total con decimales exactos.
- Criterio numérico uniforme en formularios, tablas, PDF y Excel: cantidades físicas con hasta 3 decimales, importes y totales con 2, tarifas de productos y precios unitarios de cotizaciones, pedidos, ventas y comprobantes con 5, otros costos unitarios y tasas con hasta 3, sin reducir la precisión fiscal interna.
- Pedidos con modo de atención `Para producir`: al confirmar no valida ni reserva stock, queda `CONFIRMED` para vincularse a Producción; Pick & Pack usa el almacén principal y el despacho descuenta el stock producido. La plantilla Excel de Pedidos incluye la columna opcional `atencion` (`STOCK`/`PRODUCCION`).
- Caso de uso de creación de compra pendiente con validación de referencias, documentos duplicados, líneas y asignación de lotes.
- Caso de uso de aprobación transaccional: bloqueo concurrente, costo con IGV convertido a PEN, saldo global y por lote, promedio ponderado móvil, kardex valorizado, auditoría y evento outbox.
- Secuencia monotónica de contabilización y saldos con cantidad física, reservada, valor y costo promedio por ítem/almacén.
- Lanzador `npm run test:sandbox` para evitar exclusivamente la consulta `net use` que Vite intenta ejecutar en este entorno restringido.
- Autenticación exclusivamente por nombre de usuario con Argon2, cookie segura, token con HMAC, expiración, revocación, bloqueo de intentos y cambio obligatorio de contraseña temporal.
- Duración máxima uniforme de sesión de 8 horas, sin opción de prolongación; las sesiones anteriores también se recortan al nuevo límite.
- RBAC alineado con la matriz aprobada y aislamiento de empresa obtenido desde la sesión.
- Endpoints de autenticación, Compras y autorización privada de Pusher protegidos en servidor.
- Dashboard protegido por sesión y navegación filtrada por permisos.
- Navegación lateral organizada en categorías padre desplegables tipo acordeón; abre automáticamente el grupo de la vista activa y oculta categorías sin módulos permitidos.
- Barra superior con nombre y `@usuario`, tipo de cambio USD vigente e histórico compacto de compra/venta; sincronización oficial desde SUNAT con respaldo e histórico BCRP, automática una vez por empresa y día después del primer login exitoso.
- Acciones de creación ubicadas en el encabezado de sus respectivas tablas para mantener el contexto visual del módulo.
- Pantalla operativa de Compras conectada a API: listado, alta multilínea, presentaciones, lotes, cálculo de IGV/total y aprobación.
- Endpoint protegido de opciones de Compras para proveedores, almacenes, monedas, materias primas y componentes.
- Módulo operativo de Almacén: listado valorizado, disponibilidad, stock mínimo, alta de materias primas/componentes/mermas, material base opcional `EXP`/`TR`/`PU`/`EVA` para componentes, proveedor y moneda de referencia opcionales, y configuración de lotes. Cada compra conserva proveedor y moneda obligatorios en su encabezado.
- La tabla de Almacén combina búsqueda libre con filtros por tipo de ítem, proveedor, sector y unidad; permite limpiar todos los criterios y conserva un diseño adaptable a móvil.
- Mapa visual de almacenes con React Flow: sectores posicionables libremente, zoom, desplazamiento y minimapa; los almacenes se pueden desactivar solo si no tienen stock y eliminar solo si no tienen movimientos ni documentos.
- Códigos de negocio autogenerados, inmutables y seguros ante concurrencia para Compras, Almacén (`MP`/`COMP`/`IE`/`MER`/`PT`), Recetas, Producción, Maquinaria, Pedidos, Pick & Pack, Proveedores y Clientes; los correlativos anuales se reinician por empresa y año, y los continuos no reutilizan números.
- Catálogo de múltiples marcas por cliente, con selección opcional y filtrada en Pedidos manuales y pedidos creados desde foto; la asociación queda persistida y puede ser `Sin marca`.
- Registro transaccional e idempotente de stock inicial con saldo global/por lote, promedio ponderado, auditoría, outbox y secuencia de contabilización.
- Kardex valorizado con filtros por ítem y almacén, lote, cantidades, costos, valor y saldo posterior a cada movimiento.
- Ítems de Almacén con código de producto del proveedor y costo de referencia opcional (precio neto, IGV y costo total calculado), administrables desde el modal y desde Excel sin afectar la valorización.
- El tipo de un ítem puede corregirse en la edición entre materia prima, componente, insumo elaborado y merma; los productos terminados quedan bloqueados porque se gestionan desde Productos.
- Los productos terminados admiten material base opcional `TR`, `PU`, `EVA`, caucho `RB` o Expanso `EXP`. El valor se sincroniza con todas sus variantes de inventario y con Excel. El código `EXP` requiere la migración `20261212160000_finished_product_expanso`.
- Los ítems de Almacén pueden eliminarse solo si nunca tuvieron stock, movimientos ni referencias; en caso contrario se desactivan.
- El saldo inicial admite referencia opcional y la genera automáticamente como SALDO-AAAA-######.
- El IGV de una línea de compra y del costo de referencia del ítem se elige como Con IGV (tasa de la empresa) o Sin IGV (0 %), también al crear el ítem al vuelo desde otros módulos.
- Presentación habitual opcional por ítem de Almacén (tipo de envase y contenido en unidad base), administrable desde el modal y Excel; la tabla muestra la equivalencia calculada entre envases completos y remanente sin alterar stock ni kardex.
- La aprobación de compras valoriza el inventario con el IGV incluido en el costo unitario; el saldo inicial se registra con el costo total con IGV.
- Tasa de IGV configurable por empresa desde Catálogos → Configuración general, aplicada a compras (modal y Excel), costo de referencia de ítems e importaciones.
- El Excel de Compras ya no solicita la tasa de IGV por línea; los archivos anteriores con `IGV (%)` siguen siendo válidos y esa columna se ignora.
- La recepción de compras selecciona materias primas y componentes sin restringirlos al proveedor predeterminado del ítem; el documento exige su propio proveedor y moneda.
- Al aprobar una compra en la misma moneda de referencia del ítem, el ítem actualiza su precio neto y tasa de IGV con auditoría; si la moneda difiere, conserva la referencia anterior.
- **Datos maestros → Catálogos** reúne proveedores, clientes, almacenes, unidades, monedas, tallas y colores, con alta transaccional, auditoría y outbox. La pestaña **Tallas** permite filtrar por grupo y retirar tallas sin uso. **Colores** permite consultar y registrar colores con hexadecimal opcional. En móvil se elige el catálogo con un selector.
- Permiso `catalogs.manage` separado de la lectura y asignado a los roles administrativos iniciales.
- Productos permite seleccionar varios grupos y rangos por modelo y agregar variantes a productos terminados existentes. Los rangos usan tallas registradas y sus colores se eligen en el formulario. Los atajos **Nueva talla** y **Nuevo color** permiten completar el catálogo sin cerrar el formulario. Las combinaciones existentes conservan sus SKU, stock e historial.
- La clasificación **Tipos de planta** permite asignar varios tipos a un modelo, filtrar Productos por tipo y trasladar la clasificación en Excel. La migración `20261212120000_plant_types` cargó el catálogo inicial por empresa, incluido **YOGUI**.
- Las migraciones de tallas incorporaron `C44`, `J38` y `J33` al catálogo existente. Las migraciones `20261211120000_baby_size_group` y `20261211121000_baby_sizes_20_to_26` agregaron el grupo Bebé y las tallas `B20` a `B26` por empresa. En **Tallas** se pueden registrar otros números enteros del 1 al 99 para los cinco grupos.
- Las variantes pueden tener un código de inserto y un nombre propio. El código diferencia SKU con la misma talla y colores. Las variantes con pulido de talón usan el sufijo `-PUL` en su SKU y el acabado se explica en la descripción del producto. Cliente, marca, cerco, vira e ítems de inserto de punta y talón se seleccionan en el pedido.
- Los productos con un solo grupo pueden reclasificarse cuando sus tallas numéricas existen en el grupo de destino. La reclasificación conserva el número y regenera de forma transaccional las referencias, los SKU y los códigos de inventario.
- La tabla de Productos muestra los grupos, la cantidad de variantes y el stock total. Al expandir un producto se ve su tabla de variantes, con una columna SKU de 220 px y acceso al código completo al pasar el cursor o enfocar el SKU. Las recetas se consultan en Recetas y las tarifas en el formulario del producto.
- Productos y variantes admiten eliminación física segura cuando nunca fueron usados; si existe historial, la API preserva el registro y exige inactivarlo. Las variantes pueden activarse o inactivarse individualmente con sincronización de su ítem terminado, auditoría y outbox.
- Un insumo elaborado puede publicarse como producto vendible reutilizando su mismo ítem, unidad y stock; no se crea una existencia paralela.
- Gestión operativa de imágenes de producto integrada con Cloudinary: carga JPEG/PNG/WebP de hasta 5 MB, validación de firma real, límite de 8 imágenes, portada automática y eliminación auditada.
- Las imágenes conservan en PostgreSQL el identificador público, URL segura, archivo, MIME, tamaño, autor, orden y fecha; carga y eliminación requieren `products.image_manage` y aislamiento por empresa.
- Módulo operativo de Recetas como fuente única de formulaciones, con borradores, versiones, rendimiento, ingredientes y destino Producción o Almacén.
- Activación transaccional de la última versión con auditoría y outbox; crear o activar una receta no genera movimientos de inventario.
- Las recetas de producto abren una orden preseleccionada. Las recetas de insumo elaborado ofrecen dos rutas: elaboración directa hacia Almacén o una orden formal de Producción con reserva, consumo, cierre y merma real.
- Edición de recetas: los borradores se corrigen en su versión actual y una receta activa genera una versión nueva que se publica al activarla, sin interrumpir la versión vigente.
- Recetas archivables y reactivables; la eliminación solo procede cuando no tienen órdenes de producción ni transformaciones asociadas.
- Formato PDF A5 apaisado descargable por receta con su última versión, ingredientes y notas.
- En recetas con destino Almacén, el rendimiento se autocompleta con la suma de los pesos de los materiales cuando comparten la unidad del resultado, y queda editable; si las unidades difieren se muestra un aviso.
- Costo por versión de receta sin IGV: calculado automáticamente desde el precio neto de referencia de los materiales, en la moneda de los insumos (convertido a soles si hay monedas distintas), y costo manual opcional; visibles en tabla, fila expandible y PDF.
- Módulo Estructura de costos: suma al costo material cuatro tarifas directas por lote (mano de obra, energía, agua y maquinaria) y calcula el costo por unidad según el rendimiento de la receta.
- Los formularios permiten crear al vuelo el dato maestro faltante (ítem de almacén, producto, almacén, proveedor, cliente, moneda, unidad o máquina) y lo dejan seleccionado.
- Enviar a Producción y Almacén usa siempre la versión activa de la receta; los PDFs sanitizan caracteres fuera de WinAnsi para no fallar al descargarse.
- La edición tolera ingredientes desactivados sin cambios y la importación de una nueva versión conserva el estado y el nombre de la receta.
- Flujo operativo de Producción para productos terminados e insumos elaborados: crear orden, reservar materiales, iniciar consumiendo inventario y completar ingresando la salida real. El cierre capitaliza materiales más mano de obra, energía, agua y maquinaria copiados como histórico al crear la orden.
- Vista Kanban de Producción con tarjetas arrastrables, filtros por texto y máquina, columnas de estado y transiciones reales que respetan permisos, reservas, consumos y cierre con cantidad producida.
- Consumo de materias primas con costo promedio congelado y asignación FIFO automática de lotes; el costo real consumido se transfiere al producto terminado.
- Cada orden conserva la versión exacta de receta, ejecuciones, cantidades planificadas, consumidas y merma real informada al cierre, auditoría y eventos outbox.
- Documento de orden de producción en Excel y PDF A5, con un formato A5 en blanco descargable para llenar a mano.
- Módulo operativo de Pedidos con cliente, marca opcional y, por cada línea, variante SKU, cerco/vira e insertos opcionales, cantidades, precios e importes.
- Pedidos admite el flujo **Desde foto fabricada**: ChatGPT o Claude extraen cliente, fecha, material, código de producto o matriz, referencia OP y cantidades manuscritas por talla; cerco y unicolor/bicolor son opcionales. El nombre leído se contrasta con clientes activos y solo se autoselecciona ante una coincidencia suficientemente clara; de lo contrario exige revisión manual. La forma de pago inicia en Crédito, no se solicitan observaciones libres y el tipo de cambio solo aparece para USD. El usuario corrige coincidencias y precios antes de crear de forma atómica el pedido despachado, el despacho administrativo y la venta en borrador. La imagen y la decisión quedan auditadas, no se toca stock y la emisión SUNAT continúa siendo manual.
- Después de la lectura, el servidor contrasta los códigos manuscritos del flujo **Desde foto fabricada** con las matrices activas, sin enviar el catálogo completo a la IA. La secuencia numérica corrige confusiones de letra como `V0034` frente a `Y0034` cuando existe una única matriz posible; coincidencias numéricas múltiples permanecen ambiguas para revisión humana.
- El reconocimiento puede usar una referencia visual privada alojada en el Ubuntu: la API la entrega por RUC mediante autenticación `X-Api-Key`/`X-Api-Secret`, y LKINNOVA valida integridad antes de enviarla como ejemplo a ChatGPT o Claude. Una caída del repositorio no bloquea el análisis y se informa en la revisión.
- Módulo de Cotizaciones con correlativo COT, cliente, moneda y tipo de cambio, vigencia, descuento, IGV, condiciones comerciales, estados, PDF A4 y conversión única a Pedido en borrador sin afectar stock previamente.
- Los pedidos manuales permiten elegir producto, color, acabado y grupo, agregar un rango inclusivo de tallas y luego registrar cantidades, precios y componentes por variante.
- Módulo de Ventas con correlativo VTA, consolidación de pedidos despachados del mismo cliente, cantidades reales de Pick & Pack, documento comercial interno, emisión, PDF A4, pagos parciales, saldo y anulación controlada sin duplicar movimientos de stock; integra emisión electrónica individual y masiva mediante la API SUNAT.
- La baja electrónica conserva la venta emitida hasta la aceptación fiscal. Ventas muestra las solicitudes en trámite y el motivo disponible de rechazo. El Excel de Almacén protege la clasificación y los atributos de las variantes terminadas al reimportar reportes.
- Centro de facturación electrónica con sincronización completa de comprobantes remotos, detalle estructurado, pagos y cobranzas, reintentos, bajas, reversiones, resúmenes de boletas, exportación ZIP de XML/PDF y descarga individual en A4, A5 o ticket de 80/58 mm.
- Panel fiscal ampliado con evolución anual, ventas por sucursal y moneda, clientes, productos, documentos recientes, alertas, rechazos y cobranzas; incluye monitor automático del circuito SUNAT cada 60 segundos.
- Centro de reportes fiscales conectado a la API SUNAT con filtros, vista previa y descargas PDF/Excel para ventas, notas, cobranzas, documentos internos, clientes y sucursales.
- Bandeja operativa de pendientes y rechazados con prioridad, antigüedad, motivo, intentos, consulta de estado, detalle y reenvío controlado.
- Validación oficial CPE desde el detalle de facturas, boletas, liquidaciones y notas, usando los datos del documento remoto y registrando la consulta en Auditoría.
- La administración de series y sucursales está protegida en servidor y reservada a `SUPERADMIN`.
- Catálogos SUNAT y ubigeo disponibles como selecciones editables; clientes remotos sincronizables con el catálogo local y consultas RUC/DNI resueltas primero por la API SUNAT, con el proveedor anterior como respaldo.
- Confirmación transaccional de pedidos con reserva de producto terminado.
- Módulo Pick & Pack con correlativo, prioridad, picking, packing, ubicaciones, lotes, incidencias, paquetes, transportista y documento de salida.
- Flujo obligatorio `CONFIRMED → PICKING → PACKING → READY → DISPATCHED`; el despacho directo queda bloqueado.
- Pick & Pack puede crearse con el pedido confirmado, en producción o listo, de modo que el flujo Pedido → Producción → Pick & Pack → Despacho queda habilitado.
- Formato descargable en PDF A5 apaisado generado por el servidor, sin firmas, con cabecera, detalle de productos, verificación, incidencias, paquetes y observaciones.
- Despacho valorizado de las cantidades realmente empacadas, liberación de diferencias reservadas, actualización del kardex, auditoría y notificaciones Pusher.
- Calendario operativo integrado con pedidos, producción, Pick & Pack, mantenimientos y eventos manuales; incluye agenda móvil, tablero arrastrable de tareas, filtros, vencimientos y recordatorios Pusher.
- Biblioteca de pizarras compartidas por empresa con nombre, creación, guardado y reapertura; incluye notas adhesivas, dibujo libre compatible con mouse, tacto y lápiz de tablet, borrador de trazos, imágenes sin marco cargadas, arrastradas o pegadas desde el portapapeles, movimiento, redimensionado, zoom, controles adaptados al tema, exportación PNG completa habilitada solo al detectar cambios, auditoría y control de revisión concurrente.
- Maquinaria rediseñada con indicadores compactos, búsqueda, filtros por tipo/estado, vista de tarjetas o tabla, paginación, edición, historial de mantenimiento y fichas versionadas de parámetros por estación, canal y zona térmica, descargables en PDF A4.
- Módulo operativo de Usuarios con alta, asignación de múltiples roles, contraseña temporal mínima de 6 caracteres y cambio obligatorio en el primer ingreso.
- Activación y desactivación segura de usuarios; al desactivar una cuenta se revocan de inmediato todas sus sesiones y se registra la operación en auditoría.
- Foto de perfil opcional por usuario en Cloudinary, gestionada con `users.update`, visible en el módulo Usuarios y en la barra superior; las respuestas de usuarios ya no exponen el hash de contraseña.
- Módulo operativo de Roles y Permisos con creación de roles personalizados y selección de permisos atómicos agrupados por módulo.
- Módulo de Auditoría reservado inicialmente a SUPERADMIN, con filtros por fechas, usuario, módulo y acción, detalle antes/después, IP y navegador cuando están disponibles, y exportación Excel con ocultamiento de secretos.
- Registro de inicios/cierres de sesión, ingresos a módulos con deduplicación, operaciones de negocio ya auditadas, cargas masivas y descargas de plantillas, reportes y órdenes de producción.
- Las operaciones administrativas de usuarios y roles están aisladas por empresa, protegidas en servidor y reservadas al `SUPERADMIN` según la matriz RBAC.
- Centro operativo de Excel para Compras, Almacén, Recetas, Productos y Pedidos.
- Plantillas y reportes se generan dinámicamente en `.xlsx` desde el servidor y comparten exactamente las mismas hojas y encabezados por módulo.
- Plantillas Excel con campos obligatorios y opcionales diferenciados visualmente y enumerados por hoja en `Instrucciones`.
- La hoja `Instrucciones` incluye un ejemplo de registro por cada campo de cada hoja.
- Validación previa de claves duplicadas dentro del libro: filas idénticas se omiten con advertencia y una misma clave con contenido diferente bloquea la carga.
- Descarga de reportes Excel por rango inclusivo de fechas, con periodo registrado en el nombre del archivo y en la hoja `Instrucciones`.
- Los reportes se reimportan en modo `ONLY_NEW`: agregan únicamente registros nuevos, omiten existentes sin sobrescribirlos e informan ambos conteos.
- Compras, Almacén, Recetas, Productos y Pedidos exponen plantilla, reporte por rango, validación y confirmación directamente en la vista del módulo.
- Validación previa de cargas masivas con control de formato, tamaño máximo de 5 MB, hojas, encabezados, campos obligatorios, muestra de resultados e historial por empresa.
- Cada validación crea un `ImportJob`, conserva hasta 200 errores detallados y registra la operación en auditoría sin modificar datos de negocio. La interfaz identifica hoja, fila, nombre amigable de la columna, valor recibido, motivo y sugerencia de corrección; los errores de referencia detectados al confirmar usan el mismo formato.
- Confirmación transaccional e idempotente de Excel para Compras, Almacén, Recetas, Productos y Pedidos; cualquier error revierte el archivo completo.
- La validación previa rechaza valores no numéricos en campos numéricos y trata `-`, `—` y `N/A` como celdas vacías.
- Las rutas de validación y confirmación de importaciones responden siempre JSON; los errores no controlados se registran en el servidor y devuelven un mensaje estable en lugar de un 500 vacío.
- La confirmación exige el mismo archivo validado mediante huella SHA-256, bloquea reintentos concurrentes y limita cada libro a 1,000 filas.
- Compras y Pedidos importados quedan en borrador. En los módulos con código autogenerado, un código vacío crea un registro nuevo y un código informado identifica uno existente según el modo de importación; no existe columna `accion`.
- `Resumen` fue reemplazado por `Analítica`, con KPIs, estados por módulo, inventario valorizado, alertas de stock, pedidos vencidos/próximos y productos más solicitados.
- Analítica incorpora gráficos interactivos con Recharts: actividad diaria, estados por módulo, inventario valorizado por tipo y almacén, productos más pedidos y materiales más consumidos en producción, adaptados a modo claro/oscuro y móvil.
- Etiquetas de formularios acortadas con tooltips explicativos para mantener alineados los controles en los modales.
- Las tablas de los módulos muestran 8 registros por página por defecto, con selector de tamaño; el kardex conserva 30. En escritorio las cabeceras permanecen fijas bajo la barra superior al desplazarse.
- Las tablas principales incluyen búsqueda por texto y los selectores de datos maestros permiten escribir para filtrar. El tipo de presentación de Compras y Almacén usa una lista estándar compartida (SACO, BOLSA, BOTELLA, CAJA, BIDÓN, CILINDRO, ROLLO, FARDO, LÁMINA, TAMBOR, PAQUETE).
- La carga masiva permite elegir entre “Solo nuevos” y “Crear o actualizar” después de validar; en modo actualización se aplican los campos modificados de Almacén, Productos y Recetas, mientras Compras y Pedidos siguen sin sobrescribir registros existentes.
- Las fotos de perfil permiten recorte cuadrado previo con arrastre, teclado y zoom; el archivo resultante se optimiza a 512 × 512 px antes de enviarse a Cloudinary.
- Las materias primas y los componentes admiten una imagen de referencia en Cloudinary, administrable desde el modal de Almacén con el permiso `inventory.image_manage`.
- El ítem registra su sector/almacén de referencia: obligatorio para materia prima y componente, visible en la tabla y en Excel, y preseleccionado al registrar el saldo inicial.
- Las compras registradas permiten enviar la solicitud al proveedor por WhatsApp con materiales, códigos, presentaciones, cantidades y la imagen del material cuando existe.
- Acciones de cabecera reorganizadas y comportamiento móvil mejorado para botones, filtros, tablas y modales Excel.
- Modo claro/oscuro disponible desde el login y tema personal persistente disponible desde el cambio de contraseña y el dashboard.
- Procesador de outbox para Pusher con reclamo concurrente, hasta 5 intentos, backoff exponencial, registro del último error y payload deduplicable mediante `eventId`.
- Centro de notificaciones persistente en el encabezado: contador de no leídas, marcado individual/masivo, avisos emergentes y refresco automático de consultas por dominio.
- Publicación en canales privados por empresa y dominio, autorizados según permisos; procesamiento oportunista cada 15 segundos mientras el dashboard está activo y endpoint adicional protegido con `WORKER_SECRET` para ejecución programada.
- Suite de integración ejecutada contra ramas Neon temporales: 5 escenarios para rollback de compra inválida, idempotencia de stock inicial, aprobación concurrente sin doble contabilización, autenticación/bloqueo/cambio de contraseña y flujo completo Producción-Pedidos.
- Producción validada de extremo a extremo con reserva, consumo valorizado, liberación de reserva e ingreso de producto terminado; Pedidos validado con reserva, despacho y protección ante reintentos duplicados.
- Producción admite consolidar varias órdenes de pedido mediante una relación normalizada; el A5 actualizado muestra fecha de emisión en cabecera, mayor espacio en componentes y las columnas `TOTAL` y `TOTAL ESPERADO`.
- El A5 de producción (con datos, en blanco y continuación) usa letra mayor en las celdas de contenido sin agrandar cabeceras, filas más amplias para escribir y observaciones de una sola línea; el Excel A5 aplica el mismo criterio.
- Logos/marcas por cliente registrados en Catálogos (solo nombre) y seleccionables al crear la orden desde el cliente de los pedidos vinculados, con autocompletado editable del campo Logo / marca.
- Una orden conserva su logo/marca aunque la marca se desactive después; la reactivación solo se exige al elegir una nueva.
- La producción vinculada no rebaja el estado de un pedido ya despachado y la fecha programada, las fechas de pedido y los mantenimientos se muestran sin desfase de un día en PDF, Kanban y calendario.
- Lógica comprobable de credenciales y cambio de contraseña separada de la sesión/cookies de Next.js, manteniendo sin cambios el contrato de las rutas web.
- Compatibilidad corregida con el adaptador HTTP de Neon para bloqueos consultivos PostgreSQL y mapeo explícito de saldos sin campos calculados ajenos al modelo.
- Verificación visual local aprobada para el login y la redirección de visitantes anónimos.
- TypeScript, ESLint y build de producción aprobados.

## Pendiente inmediato

1. Cambiar las contraseñas temporales de las dos cuentas iniciales en su primer acceso.
2. Ejecutar `neon skills -y` desde una terminal normal.
3. Configurar `WORKER_SECRET` y un programador externo para procesar alertas aun cuando no haya usuarios conectados.
4. Ejecutar Playwright en un entorno que permita crear procesos; este sandbox bloquea sus workers con `spawn EPERM`.
5. Preparar datos UAT y ejecutar una ronda funcional con usuarios de negocio para Compras, Almacén, Recetas, Producción, Productos, Pedidos y Pick & Pack.

Nunca versionar `.env.local`, credenciales de Neon ni secretos de Pusher.
