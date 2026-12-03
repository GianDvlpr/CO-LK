# Consulta DNI y RUC para proveedores y clientes

## Alcance

En **Catálogos** y en el alta rápida de clientes y proveedores, la consulta comienza al completar el número del documento seleccionado. El botón **Consultar** permite reintentar.

- **DNI:** completa el nombre de la persona a partir de un número de 8 dígitos.
- **RUC:** completa los datos fiscales a partir de un número de 11 dígitos.

La consulta RUC completa los campos que informa el proveedor.

- nombre o razón social;
- estado del RUC;
- condición del domicilio;
- dirección fiscal;
- ubigeo, departamento, provincia y distrito.

Si el DNI solo devuelve el nombre, o el RUC devuelve ubicación parcial, el usuario puede completar los campos pendientes. Una nueva consulta del mismo documento conserva los campos manuales cuando la fuente los omite. El correo y el teléfono se registran manualmente porque el padrón público reducido de SUNAT no los entrega.

## Proveedor de consulta

La aplicación consulta primero la plataforma de facturación. Si falla, usa Decolecta (antes APIS.NET.PE). Si el RUC primario tiene una ubicación parcial, consulta también el respaldo y completa los campos compatibles con la ubicación principal. [Documentación de Decolecta](https://decolecta.gitbook.io/docs/servicios/integrations).

SUNAT publica el [padrón reducido del RUC](https://www.sunat.gob.pe/descargaPRR/mrc137_padron_reducido.html), pero no ofrece allí un endpoint REST oficial listo para una consulta individual desde la webapp. Por eso la integración se mantiene aislada detrás de un adaptador y puede reemplazarse en el futuro sin cambiar los formularios.

## Configuración

1. Generar dos tokens de consulta en el proveedor.
2. Agregar estas variables al entorno local y a Vercel:

```env
SUNAT_RUC_API_URL="https://api.decolecta.com/v1/sunat/ruc"
SUNAT_DNI_API_URL="https://api.decolecta.com/v1/reniec/dni"
SUNAT_RUC_API_TOKEN_1="primer-token-generado-en-el-panel"
SUNAT_RUC_API_TOKEN_2="segundo-token-generado-en-el-panel"
```

3. Reiniciar o volver a desplegar la aplicación.

Los tokens son exclusivamente de servidor: no usan el prefijo `NEXT_PUBLIC_`, no se envían al navegador y no deben subirse a Git. En cada consulta se elige aleatoriamente cuál se intenta primero. Si esa clave está limitada, no autorizada o el proveedor falla, la solicitud intenta automáticamente la segunda. La variable anterior `SUNAT_RUC_API_TOKEN` se conserva únicamente como compatibilidad cuando no se configuraron las dos nuevas.

## Reglas de uso

- El DNI debe contener exactamente 8 dígitos.
- El RUC debe contener 11 dígitos y un dígito verificador válido.
- El tipo de documento seleccionado se guarda junto con el número.
- La consulta requiere el permiso `catalogs.manage`.
- Cada consulta exitosa se registra en auditoría con usuario, fecha, fuente, estado y condición.
- Al guardar el proveedor o cliente se conserva la fuente y la fecha de la última consulta.
- Un estado distinto de `ACTIVO` o una condición distinta de `HABIDO` genera una advertencia, pero no bloquea el registro.
- Si el proveedor externo no está disponible, el usuario puede continuar registrando los datos manualmente.
