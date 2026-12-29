# Reglas vigentes del negocio

Actualizado el 12/12/2026.

Este documento resume el comportamiento que no debe cambiarse accidentalmente. Ante duda, confirmar la implementación en el esquema, los servicios y las pruebas.

## 1. Reglas transversales

- Todos los datos operativos pertenecen a una empresa (`companyId`).
- Los identificadores internos son UUID; los usuarios ven códigos de negocio autogenerados.
- Los registros que ya participan en movimientos no se eliminan físicamente salvo que exista un flujo de limpieza expresamente aislado.
- Los cambios sensibles registran auditoría y, cuando deben notificarse, un evento outbox.
- Pusher comunica cambios; PostgreSQL conserva el estado real.
- Fechas operativas se muestran en español y contexto de Perú. Persistir instantes como `DateTime`; las fechas puras usan columnas `Date` cuando el modelo lo define.
- Las cantidades físicas (kg, litros, unidades fraccionables, stock, rendimiento y merma) se ingresan y muestran con hasta 3 decimales, sin completar ceros innecesarios. Las cantidades discretas, como pares, presentaciones o turnos, son enteras.
- Los importes monetarios y totales se muestran con 2 decimales. Las tarifas de Productos y los precios unitarios de cotizaciones, pedidos, ventas y comprobantes conservan y muestran 5 decimales; los demás costos unitarios y tipos de cambio se muestran con hasta 3 decimales; porcentajes, con hasta 2.
- La precisión visible no reduce la precisión almacenada ni la usada en cálculos: cantidades, costos, tasas, IGV y valorizaciones continúan operándose con `Decimal`. Una integración fiscal puede conservar internamente la precisión adicional exigida por su proveedor.

## 2. Usuarios, roles y sesiones

- Se inicia sesión únicamente con usuario y contraseña.
- Contraseña mínima: 6 caracteres. Las cuentas nuevas o restablecidas deben cambiar la contraseña temporal.
- Las contraseñas se almacenan con Argon2 y nunca pueden verse ni recuperarse.
- `SUPERADMIN` tiene todos los permisos. `ADMIN` no administra usuarios, roles ni sesiones.
- Un usuario sin el rol `SUPERADMIN` no puede ver cuentas superadministradoras en el módulo Usuarios, recibir el rol `SUPERADMIN` entre las opciones disponibles, ni consultar o modificar esas cuentas mediante la API.
- Un superadministrador puede restablecer la contraseña de otro usuario, pero no la propia mediante ese flujo.
- Solo `SUPERADMIN` administra los modelos del Asistente IA. La configuración guarda proveedor, identificador, nombre visible y estado por empresa, nunca claves API. Un modelo inactivo no se ofrece en el chat y también se rechaza en el servidor; NVIDIA Build continúa siendo exclusivo de `SUPERADMIN`.
- Desactivar un usuario revoca sus sesiones activas.
- Cada usuario puede tener una foto de perfil opcional, almacenada en Cloudinary y gestionada por quien tenga `users.update`; se muestra en la barra superior y en el módulo Usuarios. Antes de subirla, la interfaz permite moverla y ajustar el zoom dentro de un recorte cuadrado; el resultado se normaliza a 512 × 512 px.
- Cada cuenta conserva su propio tema. El usuario puede elegir modo claro u oscuro y las paletas verde, morado, rosado o violeta; el cambio se guarda en PostgreSQL y queda auditado como `UPDATE_THEME`.
- Las respuestas de usuarios nunca incluyen el hash de contraseña.
- Todas las sesiones vencen a las 8 horas; el usuario debe autenticarse nuevamente y no existe “mantener sesión”.
- La vista Sesiones muestra inicio, IP disponible, agente, última actividad, duración, cierre y estado; un usuario autorizado puede revocar otra sesión.

### Auditoría

- `audit.read` es un permiso sensible asignado inicialmente solo a SUPERADMIN; un rol personalizado puede recibirlo de forma explícita.
- La auditoría pertenece a una empresa y nunca mezcla eventos entre compañías.
- Registra inicios y cierres de sesión, acceso a módulos, creación, edición, eliminación o inactivación, cambios de estado, cargas y descargas cuando la operación los genera.
- Los eventos operativos se conservan como historial; la vista no permite editarlos ni eliminarlos.
- IP y navegador se muestran cuando la solicitud los proporciona. Un dato ausente se presenta como “No disponible” y no debe inferirse.
- Contraseñas, hashes, tokens, cookies y secretos se ocultan recursivamente antes de responder o exportar.
- Repetir o refrescar el mismo módulo dentro de 60 segundos no crea otro evento de acceso.
- El reporte Excel respeta los filtros activos y admite hasta 10,000 eventos por descarga.

## 3. Catálogos

Incluyen proveedores, clientes, almacenes, unidades, monedas, tallas, colores y tipos de planta.

- Vehículos y Conductores se administran por empresa desde Catálogos. Solo los registros activos se ofrecen para autocompletar una guía remitente en transporte privado o una guía transportista. Los campos de la guía se pueden ingresar o ajustar manualmente. El comprobante conserva los datos enviados en la emisión.

- Proveedores y clientes aceptan DNI o RUC.
- DNI exige 8 dígitos; RUC exige 11 y dígito verificador válido.
- La consulta externa autocompleta lo disponible, pero todos los datos pueden corregirse antes de guardar.
- Teléfono y correo se ingresan manualmente.
- Se usan dos tokens RUC en orden aleatorio y con fallback.
- Inactivar evita uso nuevo, pero conserva relaciones históricas.
- Un almacén solo se desactiva cuando no tiene stock en mano ni reservado; se elimina solo cuando no tiene movimientos ni documentos asociados.
- El mapa del almacén permite posicionar los sectores libremente con zoom y desplazamiento; la posición se guarda por almacén.
- Si no existe almacén al importar, la referencia operativa esperada es `PRINCIPAL` una vez creado por el seed.
- Después de un inicio de sesión exitoso, la aplicación intenta actualizar el tipo de cambio USD una sola vez por empresa y día de Lima. La tarea se ejecuta después de responder el login, usa SUNAT con BCRP como respaldo y un bloqueo de PostgreSQL evita consultas simultáneas. Una sincronización manual exitosa del mismo día también evita el intento automático; si la consulta falla, la transacción se revierte y otro login puede reintentarla.

## 4. Compras

Campos esenciales:

- fecha de recepción;
- proveedor;
- documento o guía;
- lote de proveedor opcional o requerido según el material;
- presentación, por ejemplo 20 sacos de 10 kg;
- cantidad base recibida = cantidad de presentaciones × contenido;
- precio neto por unidad base;
- moneda y tipo de cambio;
- IGV configurable por empresa (18 % por defecto);
- estado pendiente, aprobado o rechazado.

Reglas:

- Crear una compra no cambia stock.
- Aprobar una compra ingresa stock exactamente una vez, valoriza en PEN incluyendo el IGV en el costo unitario, actualiza balances y kardex en una transacción.
- Rechazar no mueve inventario.
- El documento no debe duplicarse para el mismo proveedor y secuencia de recepción.
- La tasa de IGV es configurable por empresa en Catálogos → Configuración general (18 % por defecto). El Excel de Compras no solicita tasa por línea y usa la configurada; los archivos anteriores con `IGV (%)` se aceptan ignorando esa columna.
- En la línea de compra el IGV se elige como Con IGV (tasa configurada de la empresa) o Sin IGV (0 %). Con IGV el precio se registra como neto y el total agrega la tasa; sin IGV el precio es el total.
- Una compra registrada puede compartirse con el proveedor por WhatsApp. El mensaje incluye materiales, código del proveedor, presentaciones y cantidades (sin precios ni totales) y la URL de la imagen del material cuando existe.
- No usar `number` para cálculos de cantidad, precio, IGV o totales.

## 5. Almacén y kardex

Tipos de ítem:

- `RAW_MATERIAL`: insumo comprado o consumido.
- `COMPONENT`: pieza comprada que se incorpora al producto según el pedido, por ejemplo cerco, vira o inserto. No forma parte de la formulación.
- Un componente puede registrar opcionalmente su material base: `EXP`, `TR`, `PU` o `EVA`. El código legado `PVC` se guarda como `EXP`. Es un dato descriptivo; no consume ni relaciona automáticamente una materia prima.
- `INTERMEDIATE`: insumo elaborado internamente.
- `WASTE`: merma o sobrante físico recuperable, medible, almacenado y potencialmente reutilizable.
- `FINISHED_PRODUCT`: existencia creada desde una variante de Productos.
- Un producto terminado puede registrar opcionalmente un material base (`TR`, `PU`, `EVA`, caucho `RB` o Expanso `EXP`). El material pertenece al producto y se replica en todas sus variantes de inventario.

Referencias de abastecimiento:

- Proveedor y moneda son referencias opcionales en el maestro del ítem. Si se informan, deben existir; el proveedor se interpreta como predeterminado, no exclusivo.
- Toda compra sí exige proveedor y moneda en su encabezado. Una materia prima o componente puede comprarse a cualquier proveedor activo aunque tenga otro proveedor predeterminado o no tenga ninguno.
- En Excel, `proveedor_nombre` y `moneda` son opcionales. Cuando se informan se validan contra los catálogos registrados.
- Los registros históricos sin estas referencias permanecen como `Sin asignar`; no se deben completar con datos inventados.

Sector e imágenes del ítem:

- Cada ítem puede tener un sector o almacén de referencia (`defaultWarehouseId`). Es obligatorio para materia prima y componente; opcional para insumo elaborado, merma y producto terminado.
- La materia prima y el componente admiten una única imagen de referencia en Cloudinary (JPEG, PNG o WebP, hasta 5 MB).
- En Excel, `almacen_codigo` registra el sector del ítem aunque no haya stock inicial; si una materia prima o componente no lo informa, se usa `PRINCIPAL`. Con stock inicial también determina el almacén del movimiento.

Datos de referencia para compras:

- Un ítem puede registrar el código con el que el proveedor identifica el producto (`supplierProductCode`).
- También puede registrar un costo de referencia opcional: precio neto y tasa de IGV en porcentaje. El costo total de referencia es `precio neto × (1 + IGV/100)`, usando el IGV configurado por empresa cuando no se informa.
- Estos datos son informativos para preparar pedidos al proveedor; no generan movimientos ni modifican la valorización del saldo inicial.
- Al aprobar una compra cuya moneda coincide con la moneda de referencia del ítem, el precio neto y la tasa IGV de la línea reemplazan la referencia del ítem en una operación auditada. Si las monedas difieren, la referencia no cambia.
- El costo de referencia del ítem puede registrarse con IGV (tasa configurada de la empresa) o sin IGV (0 %); el total se calcula acorde a la elección.

Presentación habitual:

- Un ítem puede registrar opcionalmente un tipo de presentación y su contenido por envase, por ejemplo `BOLSA` + `50` para una bolsa de 50 KG.
- Ambos campos se informan juntos y el contenido debe ser mayor que cero. La unidad es siempre la unidad base del ítem; no se duplica ni se convierte.
- La presentación es informativa. No modifica cantidades, costo promedio, kardex ni control por lote.
- La equivalencia de envases completos y remanente se calcula desde el stock base. Por ejemplo, 170 KG con bolsas de 50 KG muestra 3 bolsas completas + 20 KG remanentes; no representa trazabilidad física por envase.
- La presentación real de cada recepción continúa registrándose en Compras y puede diferir de la presentación habitual del ítem.

Distinción crítica:

- El tipo `WASTE` representa una existencia física recuperable.
- La merma real de una orden representa pérdida del proceso y se registra al cerrar Producción.
- No confundir ambas cosas ni volver a poner un porcentaje de merma en Recetas.
- El tipo de un ítem puede corregirse entre materia prima, insumo elaborado y merma aunque ya tenga movimientos. Los productos terminados se gestionan desde Productos y no cambian de tipo desde Almacén.
- Un ítem solo se elimina cuando no tiene stock, movimientos ni referencias; si ya se usó, se desactiva.
- La referencia del saldo inicial es opcional; si se omite, se genera automáticamente como `SALDO-AAAA-######`.

Stock inicial:

- Un ítem puede crearse con stock cero.
- Después de contar o pesar físicamente, se registra un saldo inicial una sola vez por existencia/lote.
- No cargar cantidades históricas que ya fueron consumidas.
- Ajustes posteriores deben usar movimientos de ajuste, no repetir saldo inicial.

El kardex es inmutable. Correcciones contables deben realizarse mediante movimientos compensatorios, nunca editando movimientos ya contabilizados.

## 6. Productos y SKU

- Cada cliente se registra como semimayorista por defecto y puede elegirse mayorista o minorista. El formulario del producto permite consultar y editar los tres **Precios unitarios sin IGV (S/)**, opcionales y compartidos por sus variantes. Pedidos, revisión de foto y Cotizaciones sugieren el precio según el cliente y permiten editarlo. En otra moneda se divide la tarifa por el tipo de cambio del documento. Sin tarifa se ingresa el precio manualmente. Los cambios de catálogo se aplican a selecciones nuevas y conservan los precios guardados.

- Producto representa el modelo de suela.
- Cada modelo puede tener varios **Tipos de planta**, como **CASUAL**, **URBANO** o **VESTIR**, o dejar el campo vacío. La clasificación se asigna en **Nuevo producto** o **Editar** y se comparte entre sus variantes. **Datos maestros → Catálogos → Tipos de planta** permite consultar y registrar tipos por empresa. **Grupo de tallas** se selecciona por separado y determina qué tallas se pueden usar en cada rango.
- `matrixCode` es el código interno de matriz conocido por la fábrica.
- Una variante combina grupo de talla, número de talla, color principal C1, color secundario C2 opcional y código de inserto opcional. El mismo número no representa la misma horma entre grupos: D40 y C40 son tallas distintas.
- Los grupos son Bebé (`B`), Niño (`N`), Juvenil (`J`), Dama (`D`) y Caballero (`C`). Cada empresa administra sus tallas en **Datos maestros → Catálogos → Tallas**. Se registra un número entero del 1 al 99 y el sistema genera el código. El catálogo inicial de Bebé incluye `B20` a `B26`. `B26` y `N26` son tallas de grupos distintos. Solo se pueden retirar tallas sin variantes asociadas.
- Los colores se consultan y registran en **Datos maestros → Catálogos → Colores** con código, nombre y hexadecimal opcional. Los formularios **Nuevo producto** y **Agregar variantes** ofrecen los atajos **Nueva talla** y **Nuevo color** para el alta con el permiso correspondiente.
- Un producto puede usar varios grupos de tallas. Sus grupos se obtienen de sus variantes. Con **Agregar rango** se seleccionan el grupo, **Desde**, **Hasta** y los colores del rango. Se generan combinaciones con las tallas registradas entre ambos extremos, incluidos los extremos. Si una talla intermedia falta en el catálogo, puede darse de alta antes de generar la variante.
- **Agregar variantes** está disponible en los productos terminados existentes. Las combinaciones que ya estaban registradas conservan su SKU, stock, estado e historial. Cada variante de producto terminado crea y enlaza un ítem `FINISHED_PRODUCT` con saldo inicial cero y el stock mínimo elegido en el formulario.
- Para un producto de un solo grupo, Editar permite reclasificar sus tallas numéricas si todas existen en el grupo de destino. La reclasificación conserva el número, cambia la referencia de talla y regenera SKU e ítem terminado dentro de una transacción.
- Cliente, marca, cerco, vira e ítems de inserto de punta y talón se seleccionan en el pedido.
- Máximo dos colores. C2 indica una suela bicolor, no una cantidad adicional de pares.
- SKU: `MATRIZ-C1[-C2]-TALLA[-INS-INSERTO][-PUL][-PRES-PRESENTACIÓN]`, por ejemplo `I0034-NEG-D39` o `A1056T-TOF-C39-INS-MAR`. El inserto opcional pertenece a la variante y distingue combinaciones de la misma talla y colores. Las presentaciones comerciales de una matriz pueden tener SKU independientes con el sufijo `-PRES-` y su código. El sufijo `-PUL` distingue variantes con pulido de talón. El acabado se detalla en la descripción del producto. El nombre propio de la variante, si existe, se muestra en Productos y se conserva al editar el modelo.
- Los productos terminados se crean desde Productos, no manualmente desde Almacén.
- Un ítem `INTERMEDIATE` que también se vende puede publicarse como producto. La variante comercial debe apuntar al mismo `InventoryItem`: no se cambia su tipo, unidad ni código de almacén y no se duplica el stock.
- Un producto o una variante solo se elimina físicamente cuando nunca tuvo recetas, stock, movimientos, pedidos, cotizaciones, ventas, producción ni otras referencias. Si ya tiene historial, debe inactivarse para conservar la trazabilidad.
- Inactivar una variante también inactiva su ítem terminado vinculado. Al inactivar la última variante activa, el producto queda inactivo; reactivar una variante vuelve a activar el producto.

## 7. Recetas

- Recetas es el único lugar donde se define la combinación de ingredientes; no se mantiene una fórmula paralela en Almacén.
- Una receta tiene un solo resultado: un producto final o un ítem `INTERMEDIATE`. El insumo elaborado puede ejecutarse directamente hacia Almacén o mediante una orden formal de Producción.
- Una versión contiene rendimiento manual: cuántos pares, unidades o kilos produce una ejecución completa.
- Sus ingredientes contienen material y cantidad estándar.
- Crear o activar una receta no descuenta stock.
- Activar congela la versión que podrá enviarse a Producción o Almacén.
- Enviar a Producción abre la creación de una orden con la receta preseleccionada; el consumo ocurre al iniciar la orden y el producto final ingresa al terminarla.
- Enviar a Almacén es el flujo directo: descuenta inmediatamente los ingredientes, registra kardex y aumenta el stock del insumo resultante con costo promedio calculado desde el valor consumido.
- Crear orden de producción para un insumo elaborado aplica el flujo Pendiente → Liberada → En curso → Finalizada. Al iniciar consume ingredientes; al finalizar ingresa la cantidad real obtenida y capitaliza materiales más las tarifas productivas copiadas desde la estructura de costos.
- Las recetas de insumos se validan contra dependencias circulares: un resultado no puede depender directa ni indirectamente de sí mismo.
- La receta no contiene merma teórica ni porcentaje de merma.
- La merma real se declara al ejecutar el destino. Una merma física recuperable puede ser ingrediente si existe como ítem `WASTE` en Almacén.
- Editar no sobrescribe la versión activa: un borrador se corrige en su versión actual; una receta activa genera una versión nueva que se publica al activarla.
- Un ingrediente desactivado después de guardar la receta se conserva en su versión; solo los ingredientes nuevos deben estar activos.
- Agregar una versión por edición o importación no cambia el estado de la receta.
- Una receta archivada deja de ofrecerse a Producción y Almacén y puede reactivarse; solo se elimina si nunca se usó en órdenes de producción o transformaciones.
- La receta se descarga como PDF A5 apaisado generado por el servidor con su última versión, ingredientes y notas.
- Cada versión registra un costo calculado no editable y sin IGV: suma de la cantidad estándar por el precio de referencia neto de cada ingrediente, en la moneda de los insumos. Si hay monedas distintas, se convierte a soles con el tipo de cambio vigente; los ítems sin precio de referencia aportan cero.
- El costo manual es opcional, sin IGV y en la misma moneda de la receta; se muestra junto al calculado en la tabla y el PDF.
- En recetas nuevas con destino Almacén, el rendimiento se autocompleta con la suma de los ingredientes que comparten la unidad del resultado, excluida la esencia de vainilla. La vainilla conserva su cantidad en el costeo y el consumo. Si los demás ingredientes usan unidades distintas, el rendimiento se ingresa manualmente. El valor es editable y la edición de una receta guardada conserva su rendimiento hasta que el usuario lo ajuste.
- Estructura de costos agrega por versión cuatro importes directos por lote: mano de obra, energía, agua y maquinaria. Son tarifas totales, no cantidades de horas, kWh o volumen. El costo unitario es `(materiales + tarifas) / rendimiento`.
- Los formularios que requieren datos maestros permiten crearlos en el momento (ítem de almacén, producto, almacén, proveedor, cliente, moneda, unidad o máquina) respetando los permisos del módulo correspondiente.

## 8. Producción

Estados vigentes:

```text
DRAFT → RELEASED → IN_PROGRESS → COMPLETED
   └──────────────→ CANCELLED, cuando el flujo autorizado lo permita
```

En la interfaz: Pendiente → En curso → Finalizado. `RELEASED` es un estado técnico de material reservado.

Reglas:

- La orden puede vincularse a un pedido.
- La formulación C1 es opcional al crear la orden: sin receta se puede programar por tallas y vincular pedidos, pero la orden no consume materiales ni registra tarifas. La formulación C2 se selecciona solo cuando la variante sea bicolor.
- Liberar una orden sin formulación activa se rechaza: la formulación (y el consumo de materiales) debe asignarse antes, desde Editar mientras la orden esté pendiente.
- Todas las tallas de una orden usan la misma combinación C1/C2.
- La programación distribuye pares por variantes registradas de talla y color.
- Las ejecuciones de receta se calculan a partir del total de pares y su rendimiento.
- Componentes opcionales se seleccionan desde Almacén y forman parte del material planificado.
- Liberar reserva materiales sin reducir el stock físico.
- El asistente consulta faltantes de materiales y el avance del pedido con los permisos de lectura correspondientes. Para liberar, iniciar o finalizar producción o para despachar, el chat presenta una acción por vez y espera la confirmación del usuario. La confirmación ejecuta las validaciones y movimientos del módulo habitual y vuelve a comprobar la vista previa dentro de la transacción.
- Iniciar consume las cantidades estándar planificadas y desactiva reservas.
- Finalizar registra por talla la cantidad buena y por material la merma real.
- La merma real debe ser mayor o igual a cero y no superar la cantidad consumida del material.
- Registrar merma al final no descuenta otra vez el stock: el material completo ya se consumió al iniciar.
- El costo consumido completo, incluida la porción declarada como merma, se distribuye entre los pares buenos terminados.
- Una orden puede producir un producto terminado por tallas o un ítem `INTERMEDIATE`. Las órdenes de insumo elaborado no usan SKU, talla, color, pedido ni formulación C2.
- Al crear una orden se copian como histórico los importes aplicables de mano de obra, energía, agua y maquinaria, escalados por las ejecuciones de receta. Cambiar después la estructura de costos no altera la orden existente.
- Al finalizar, el costo de salida es materiales consumidos más los cuatro costos productivos de la orden. Ese total se divide entre la cantidad real buena e ingresa al costo promedio del producto o insumo resultante.
- Finalizar ingresa el producto terminado al SKU correspondiente y actualiza pedido/stock.
- El documento se exporta en Excel y PDF con tamaño físico A5, pero no imprime la palabra “A5” en la cabecera.
- Además del PDF con datos, existe un formato A5 en blanco (sin valores) para llenarlo a mano.
- El formato muestra solo la sección de prensa, inyectora, ambas o ninguna según el tipo de proceso seleccionado.
- Una orden de producción puede consolidar varias órdenes de pedido. Las cantidades programadas por talla no pueden superar la suma disponible de las líneas seleccionadas.
- El A5 muestra la fecha de emisión en la cabecera, omite estado, prioridad y serie/modelo, y separa `TOTAL` de `TOTAL ESPERADO` en el control por talla.
- El A5 de producción usa letra mayor en las celdas de contenido (no en cabeceras) y el recuadro de observaciones ocupa una sola línea; el Excel conserva el mismo criterio. El PDF reduce gradualmente la letra de un SKU largo y, cuando falta Logo / marca o Color de marca, aprovecha ese espacio libre para mostrar la lista completa de SKU en todo el ancho disponible.
- Cada cliente puede registrar una lista de logos/marcas (solo nombre). Al crear la orden se selecciona uno de los logos del cliente de los pedidos vinculados; el campo Logo / marca se autocompleta y sigue siendo editable.
- Los pedidos vinculados a una orden con logo/marca registrado deben pertenecer al mismo cliente.
- Una orden conserva su logo/marca aunque la marca se desactive después; la marca activa solo se exige al elegir una nueva.

## 9. Maquinaria

- Tipos: prensa, inyectora u otra.
- Estados: operativa, en mantenimiento o fuera de servicio.
- Se registran mantenimientos preventivos, correctivos y reparaciones, fechas, próximo vencimiento, costos y observaciones.
- Una máquina fuera de servicio no debe seleccionarse para una orden nueva.
- Una máquina puede tener fichas de parámetros versionadas e imprimibles. Cada ficha conserva los valores registrados para ámbitos generales, estaciones, inyectores/canales y zonas térmicas.
- Las fichas históricas no se sobrescriben: cuando cambia el material, molde, estación o configuración se crea una revisión nueva.
- Las estructuras de inyectora estática y rotativa solo proponen nombres de campos; el sistema nunca debe inventar consignas, unidades o límites operativos.
- La ficha de parámetros se descarga como PDF A4 vertical generado por el servidor, sin depender de la impresión del navegador.
- La hoja impresa reproduce valores aprobados internamente y no sustituye manuales, bloqueo de seguridad ni capacitación del fabricante.

## 10. Cotizaciones, Pedidos, Pick & Pack y despacho

Cotización:

- El asistente consulta pedidos, cotizaciones y órdenes de producción por cliente, código, estado y periodo según los permisos de lectura de cada módulo. Para un cliente ambiguo solicita el código o la razón social. Considera pendientes los pedidos aún sin despachar ni cancelar, las cotizaciones vigentes sin convertir en borrador, enviadas o aprobadas, y las órdenes de producción aún sin completar ni cancelar. Los pedidos por producir sin asignación se consultan por separado.
- Una consulta de pedidos desde el asistente puede abrir el listado con **Ver en Pedidos**. El enlace conserva el cliente identificado, el código o correlativo, el estado, el periodo y la cantidad consultada. Los pedidos recientes se ordenan por fecha de solicitud y número, del más reciente al más antiguo.

```text
DRAFT → SENT → APPROVED → CONVERTED
   ├──────────→ REJECTED
   └──────────→ EXPIRED, al superar la vigencia
```

- Usa código automático `COT-AAAA-######`, cliente, moneda, tipo de cambio, vigencia, descuento, IGV y condiciones comerciales.
- No reserva stock, no genera producción y no crea movimientos de kardex.
- El PDF conserva la moneda y los importes de la cotización.
- El asistente IA puede preparar una cotización desde un mensaje que indique cliente, matriz y cantidades por talla. Contrasta únicamente clientes, productos, variantes, monedas y tarifas activas de la empresa de la sesión; `Clientes varios` debe existir como cliente activo y nunca se crea implícitamente. Una referencia abreviada como `924` puede resolver `A0924RB` solo cuando su parte numérica identifica una única matriz activa, ignorando ceros iniciales.
- Un rango inclusivo se expande en una línea por talla. Una talla sin prefijo, como `34`, puede resolver `J34` si dentro de la matriz existe una sola variante candidata; si puede corresponder a varios grupos, colores o SKU, el asistente no elige por aproximación y solicita el grupo, color o SKU necesario. Los precios se obtienen de la tarifa del cliente, salvo que el usuario solicite expresamente la tarifa mayorista, semimayorista o minorista, o indique un precio unitario.
- Cuando la herramienta termina de validar una cotización, el servidor responde directamente con la vista previa o los problemas encontrados. No permite que el proveedor repita la misma preparación ni consume rondas adicionales para reformular el resultado.
- El contrato de preparación normaliza diferencias inocuas entre proveedores: campos opcionales nulos, días expresados como texto numérico y nombres de tarifa en español o en su código interno. Un argumento realmente inválido informa el campo rechazado sin exponer datos internos.
- El servidor aplica la tarifa registrada cuando el importe propuesto por la IA no coincide con un precio unitario positivo escrito en el último mensaje del usuario. Para indicar un precio manual, escribe «precio unitario S/ 6.50» o «S/ 6.50 por par» y repite el importe si envías una aclaración. Si falta un precio válido, la vista previa queda bloqueada.
- El chat incluye plantillas principales protegidas para cotizaciones, pedidos, órdenes de producción desde pedido, ventas desde pedidos despachados, facturas desde ventas y guías remitente o transportista desde venta. Sus variables usan `{{nombre}}` y se completan antes de insertar el mensaje. Cada usuario puede crear plantillas personales o crear una copia editable de una principal; editar o eliminar una copia nunca modifica la plantilla base ni las plantillas de otro usuario. Las copias se aíslan por empresa y usuario y sus cambios quedan auditados.
- La herramienta de IA solo genera una vista previa. La cotización se registra como `DRAFT` después de que el usuario pulse **Confirmar y crear cotización**, y la escritura vuelve a validar permiso `quotations.create`, origen, cliente, moneda y variantes mediante el flujo normal de Cotizaciones.
- Solo una cotización aprobada puede convertirse una vez en Pedido.
- El chat prepara por separado la aprobación y la conversión a pedido mediante código completo o correlativo. Usa las mismas reglas que el módulo de Cotizaciones. Cada tarjeta requiere pulsar su propio botón y se vuelve a consultar si la cotización cambió después de la vista previa.
- La conversión crea un Pedido en borrador; si la moneda no es PEN, convierte el precio neto descontado a soles con el tipo de cambio guardado.
- La reserva de stock ocurre después, cuando se confirma el Pedido.

Pedido:

```text
DRAFT → CONFIRMED → IN_PRODUCTION/READY → DISPATCHED
  └────────────────────────────────────→ CANCELLED
```

- Confirmar reserva producto terminado disponible.
- El chat permite preparar la confirmación de un pedido en borrador mediante su código completo o correlativo, por ejemplo «confirma el pedido 0003». Solo se ejecuta al pulsar **Confirmar pedido**, con el permiso `orders.confirm` y las validaciones habituales. Si el pedido se editó después de la vista previa, se debe volver a consultarlo.
- El asistente IA puede preparar un pedido desde cliente, matriz, cantidades por talla, tarifa, fecha prometida opcional y modo de atención. La referencia abreviada, resolución de variantes y normalización de precios siguen las mismas reglas seguras de la cotización. La herramienta solo produce una vista previa y el botón **Confirmar y crear pedido** registra un `DRAFT`; nunca confirma el pedido, reserva stock, crea una orden de producción ni consume materiales.
- Si el usuario no indica el modo de atención, el pedido preparado por IA usa **Para producir**. **Desde stock** solo se selecciona cuando se solicita expresamente. Marca del cliente y adiciones de cerco o insertos no se infieren en este primer alcance y pueden completarse editando el borrador antes de confirmarlo.
- Cada pedido indica un modo de atención: **Desde stock** o **Para producir**. El formulario de nuevo pedido inicia en **Para producir**, aunque el usuario puede cambiarlo antes de guardar. Al confirmar, el modo Desde stock valida y reserva las existencias disponibles del almacén principal; el modo Para producir no valida ni reserva stock y el pedido queda `CONFIRMED` para vincularse a una o más órdenes de Producción, donde la selección de formulaciones y la programación continúan como de costumbre. El despacho de un pedido Para producir descuenta del kardex el stock ingresado por Producción sin exigir reserva previa, y su Pick & Pack usa el almacén principal.
- En el pedido manual, el formulario muestra **Observaciones** debajo de la lista de productos solicitados.
- En el pedido manual se puede agregar una variante individual o seleccionar una combinación de producto, color, acabado y grupo para incorporar un rango inclusivo de tallas. Cada talla se convierte en una línea independiente para registrar su propia cantidad, precio y componentes; nunca se mezclan grupos como Dama y Caballero aunque compartan número.
- La cuadrícula del pedido solo guarda tallas con cantidad entera mayor que cero. Dejar una talla en cero la excluye del pedido y evita líneas residuales fuera de la curva solicitada.
- Los operarios se administran como un catálogo por empresa y solo requieren nombre. Las órdenes de Producción conservan una copia del nombre seleccionado para mantener su historial aunque el operario se edite o inactive posteriormente.
- Un faltante puede atenderse mediante Producción.
- Cada línea de pedido puede vincularse a una sola orden de producción, pero una orden de producción puede atender varios pedidos.
- El asistente IA puede preparar una orden de producción a partir de un pedido `CONFIRMED` o `IN_PRODUCTION`, con atención `TO_PRODUCE` y líneas todavía no asignadas. Resuelve el pedido y el almacén dentro de la empresa de la sesión; usa `PRINCIPAL` cuando existe o el único almacén activo. Si el pedido contiene varias combinaciones incompatibles de producto, color, marca o adiciones, exige precisar matriz y color en lugar de mezclarlas.
- La vista previa de producción toma únicamente cantidades pendientes, agrupa tallas de la misma combinación y traslada cerco/vira, insertos y marca registrados en el pedido. **Confirmar y crear orden** registra una `ProductionOrder` en `DRAFT`, vinculando sus líneas; no asigna formulaciones automáticamente, reserva o consume materiales, libera la orden ni inicia producción.
- El flujo excepcional **Desde foto fabricada** recibe una imagen manuscrita y usa OpenAI/ChatGPT o Anthropic/Claude para proponer cliente, fecha, material, código del producto o matriz, referencia de producción y cantidades por talla. Cerco y unicolor/bicolor se extraen solo cuando aparecen; su ausencia no debe inventarse ni bloquear el registro.
- Las tallas agrupadas, por ejemplo `42.43` o `42-43`, se conservan literalmente. La IA no reparte una cantidad total entre tallas sin evidencia escrita; el usuario resuelve la coincidencia contra el catálogo.
- En la lectura desde foto, el código del producto o matriz acota las variantes candidatas. Un número como 40 puede corresponder a D40 y C40 incluso dentro de una misma matriz. Si ambas coinciden y la foto no aporta el prefijo u otro dato que las distinga, se exige selección manual.
- Después de la lectura de la foto, LKINNOVA contrasta el código manuscrito con las matrices activas sin enviar el catálogo completo al proveedor de IA. Cuando una letra se confunde, por ejemplo `Y` con `V`, la secuencia numérica tiene prioridad: si identifica una única matriz se usa su código registrado exacto; si varias matrices comparten los mismos números, la selección permanece ambigua y requiere revisión manual.
- Antes de analizar la foto nueva, LKINNOVA intenta descargar desde la API privada del Ubuntu una referencia visual aislada por RUC y autenticada con las credenciales de facturación. Verifica tipo, tamaño, firma y SHA-256; si falla, continúa solo con las reglas textuales y avisa al usuario.
- La referencia y su lectura validada se envían al proveedor como ejemplo visual dentro de la misma solicitud. Sus valores nunca deben copiarse al pedido nuevo.
- Al confirmar un pedido manual o detectado desde foto se puede elegir `Sin marca` o una marca activa del cliente seleccionado. La marca queda persistida en el pedido y se valida en servidor contra ese cliente.
- Cerco/vira, inserto de punta e inserto de talón son adiciones opcionales de cada línea del pedido, nunca atributos del producto. Solo pueden seleccionarse ítems activos de Almacén que no sean productos terminados; la referencia histórica se conserva si el ítem se desactiva después.
- La lectura de IA nunca crea documentos por sí sola: el usuario debe seleccionar cliente, revisar o corregir cada variante, completar precios y confirmar explícitamente.
- El nombre leído se contrasta únicamente con clientes activos de la misma empresa. La comparación tolera mayúsculas, tildes, puntuación, razón social y errores menores; una coincidencia ambigua o débil nunca autoselecciona y exige elegir manualmente un cliente registrado.
- La venta propuesta usa `Crédito` como forma de pago inicial. El flujo no solicita observaciones libres y solo muestra el tipo de cambio cuando la moneda elegida requiere conversión a soles.
- La foto representa producción terminada antes de su registro en el sistema. Al confirmar se crea un pedido `DISPATCHED`, un Pick & Pack administrativo `DISPATCHED` y una venta `DRAFT` dentro de una sola transacción, sin reservar, validar ni descontar stock y sin crear movimientos de kardex.
- El origen `IMAGE_ALREADY_PRODUCED`, la imagen original, la lectura de IA, los valores confirmados, el proveedor y la omisión intencional de inventario quedan trazados. Las adiciones seleccionadas quedan vinculadas a las líneas, pero no crean retroactivamente una orden de producción ni consumen materiales.
- La factura o boleta no se emite automáticamente. La venta generada debe revisarse y emitirse manualmente desde Ventas.

Pick & Pack:

```text
PENDING → PICKING → PACKING → READY → DISPATCHED
```

- Registra cantidades solicitadas, recogidas y empacadas, ubicación, lote, incidencias y paquetes.
- Un Pick & Pack puede crearse con el pedido confirmado, en producción o listo; después del despacho no se crea otro.
- La producción nunca rebaja el estado de un pedido ya despachado.
- No incluye responsables de pick/pack ni firmas en el formato.
- El formato se descarga como PDF A5 apaisado generado por el servidor; no usa la página de impresión del navegador.
- Despachar descuenta lo realmente empacado y libera reservas no utilizadas.
- Un reintento no debe duplicar la salida del kardex.

Venta:

```text
DRAFT → ISSUED → VOIDED, solo si no tiene pagos
```

- Se genera desde uno o varios pedidos `DISPATCHED` del mismo cliente y cada pedido solo puede pertenecer a una venta.
- Usa la cantidad realmente empacada en Pick & Pack; la cantidad no se edita en Ventas.
- Crear, emitir, pagar o anular una venta no mueve stock: el kardex ya se actualizó durante el despacho.
- Registra código automático `VTA-AAAA-######`, tipo de documento, serie, número, moneda, tipo de cambio, descuento, IGV y vencimiento.
- El formulario de nueva venta selecciona Crédito como forma de pago inicial y permite cambiarlo antes de guardar.
- El asistente IA puede preparar una venta desde uno o varios pedidos `DISPATCHED`, sin venta previa y pertenecientes al mismo cliente. Toma exclusivamente las cantidades realmente empacadas del Pick & Pack y calcula por variante el precio ponderado registrado en los pedidos; un precio cero bloquea la preparación para evitar borradores sin valor.
- La moneda base, nota de venta y pago a crédito son los valores predeterminados del chat. El usuario puede solicitar otra moneda con tipo de cambio vigente, factura, boleta u otra forma de pago. **Confirmar y crear venta** registra únicamente un `DRAFT`: no emite el documento, no registra pagos, no vuelve a mover stock y no envía nada a SUNAT. Una factura o boleta preparada por chat debe completar o revisar su serie antes de emitirse desde Ventas.
- Emitir una factura o boleta envía el comprobante a la plataforma SUNAT. Las demás ventas se emiten internamente. Una solicitud de baja mantiene la venta emitida y bloquea pagos hasta resolverse. La aceptación anula la venta y el rechazo conserva la emisión.
- El asistente IA puede preparar la factura de una venta `DRAFT`. Antes de mostrar la tarjeta valida que el cliente tenga RUC de 11 dígitos, que cantidades, precios y total sean positivos, que una venta a crédito tenga vencimiento y que la serie solicitada esté activa en la plataforma. Si existen varias ventas o series posibles, no elige silenciosamente: solicita el código o la serie exactos.
- **Emitir factura a SUNAT** es una confirmación explícita distinta de preparar la vista previa. Al confirmarla, la venta se configura como `INVOICE` con la serie seleccionada y se usa el servicio idempotente de emisión electrónica. Si la integración falla, la venta permanece en borrador de factura para corregir o reintentar y nunca se presenta como emitida.
- El asistente prepara por herramientas distintas una guía remitente `SENDER_GUIDE`/SUNAT `09` y una guía transportista `CARRIER_GUIDE`/SUNAT `31`. Nunca intercambia sus series, estructuras ni resultados. Ambas parten de una venta no anulada y toman de ella el destinatario y los bienes; el documento emitido queda vinculado a esa venta.
- La partida puede obtenerse de la sucursal principal activa y la llegada del ubigeo y domicilio fiscal del cliente. El peso y los datos de transporte nunca se inventan. La guía remitente exige transportista para modalidad pública o vehículo y conductor para privada; la transportista exige guía remitente relacionada, vehículo y conductor.
- **Emitir guía remitente** y **Emitir guía transportista** son confirmaciones explícitas distintas de la preparación. Antes del envío se vuelven a validar sesión, permiso `sales.issue`, origen, cuerpo, serie activa y esquema fiscal correspondiente; el envío usa una clave idempotente y una guía transportista no puede sincronizarse localmente como remitente.
- Una venta emitida admite pagos parciales sin superar el saldo; el estado de pago es Pendiente, Parcial o Pagada.
- Una venta con pagos registrados no puede anularse en este MVP.

## 11. Calendario y tablero

- Consolida fechas de pedidos, producción, Pick & Pack, mantenimientos y eventos manuales.
- Los eventos manuales pueden ser inventario, reunión, tarea u otro.
- El tablero de Producción permite mover tarjetas entre Pendiente, En curso y Finalizado.
- En móvil debe existir una alternativa táctil funcional; no depender solo del drag-and-drop del mouse.

## 12. Pizarra compartida

- Cada empresa puede conservar varias pizarras persistentes con nombre; nunca se mezclan elementos ni imágenes entre empresas.
- La biblioteca muestra las pizarras guardadas por última actualización y permite abrirlas para continuar editando. `Nueva pizarra` crea un lienzo vacío y `Guardar` confirma el contenido y permite cambiar su nombre sin crear una copia accidental.
- `whiteboard.read` permite verla y `whiteboard.manage` permite agregar, mover, redimensionar o eliminar elementos.
- Admite notas, dibujo libre e imágenes JPEG, PNG o WebP de hasta 5 MB mediante archivo, arrastre o pegado desde el portapapeles. El dibujo usa eventos de puntero y funciona con mouse, tacto y lápiz de tablet; el grosor configurado es fijo y no depende de la presión.
- El borrador elimina trazos completos al tocarlos o recorrerlos; no elimina notas ni imágenes.
- Las imágenes se almacenan en Cloudinary y su pertenencia a la pizarra se valida en servidor.
- Cada guardado incrementa la revisión. Si otra persona guardó primero, el servidor devuelve conflicto y obliga a recargar para no sobrescribir cambios silenciosamente.
- Las modificaciones y la gestión de imágenes quedan registradas en Auditoría; Pusher solo comunica la actualización y PostgreSQL conserva el documento real.
- La exportación PNG se genera en el navegador con todos los elementos del documento, independientemente de la zona visible y del nivel de zoom, y registra la descarga en Auditoría. Después de exportar queda inactiva hasta que cambie el contenido; la última huella exportada se recuerda localmente por pizarra.

## 13. Excel

Módulos con plantilla, importación y reporte: Compras, Almacén, Recetas, Productos y Pedidos.

- La plantilla usa encabezados amigables y una hoja de instrucciones con explicación y ejemplo por columna.
- El servidor convierte los encabezados amigables a claves internas.
- Código vacío: registro nuevo y código autogenerado.
- Código presente: identifica un registro existente proveniente de un reporte.
- No existe columna `accion`.
- `referencia_carga` solo se conserva donde agrupa varias filas nuevas sin código, como productos con variantes, recetas con ingredientes o pedidos con líneas.
- Filas idénticas repetidas se omiten con advertencia.
- La misma clave con datos distintos bloquea la carga.
- Un reporte reimportado en modo `ONLY_NEW` agrega solo registros nuevos y omite los existentes.
- Después de validar, el usuario puede elegir el modo `CREATE_UPDATE` para aplicar los cambios del archivo sobre los registros existentes (Almacén y Productos actualizan; Recetas crea una nueva versión). Compras y Pedidos no sobrescriben registros existentes.
- Validar archivo y huella antes de confirmar; la confirmación es transaccional.
- Máximo actual: 5 MB y 1,000 filas.
- En la plantilla de Recetas no existe merma; se informa al finalizar Producción.

