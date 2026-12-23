# Ensayo privado de ACR Splits

## Rally Weekend nativo · v2

El proyecto Supabase de ACR Splits ya tiene [la función v2](native-weekend.sql). **No vuelvas a ejecutar la migración en ese proyecto.** La función usa los pilotos, organizadores e inscripciones del sitio. El calendario y los resultados provisionales se guardan por separado. Los récords personales quedan intactos.

1. Un organizador de ACR Splits crea un campeonato de un solo coche en la web. Usar el identificador exacto del coche o su nombre de catálogo, por ejemplo `SkodaFabiaRSRally2` o `Skoda Fabia RS Rally2`. Aprobar la inscripción de cada piloto, incluido el organizador si compite. Ser miembro de GitHub o de Supabase no da ese permiso de organizador.
2. En el cliente de ensayo, entrar con Discord, elegir **Rallies → Nuevo rally** y preparar de 2 a 12 tramos Contour. Para Gold Hill usar mañana despejada y tarde con lluvia ligera al 50% de humedad. Con el recorrido local seleccionado, elegir **Publicar calendario** y confirmar el campeonato correcto. Solo su propietario con rol de organizador puede hacerlo. El calendario queda fijo. El plazo dura 168 horas desde la salida programada. Para cambiarlo se necesita otro campeonato.
3. En ambos PC abrir **Rallies → Rallies en línea → Correr en línea**. Revisar y aceptar el envío de tiempos. La app compara la instalación y las condiciones de cada tramo con el calendario. **Iniciar rally** reserva todos los tramos de una vez. Seguir en ACR con **Siguiente tramo** y al final **Resultado del rally**. Mantener Splits abierto. Las descargas e instalaciones se coordinan directamente entre los dos.
4. Revisar los recibos por tramo y abrir **Clasificación**. Solo aparecen pilotos aprobados que terminaron todo el recorrido. Al perder conexión se conservan los tiempos en el PC. **Reenviar tiempo** recupera el mismo recibo sin repetir el tramo. El servidor debe recibir cada tiempo nuevo antes del cierre. Un recibo ya emitido se puede recuperar después.

### Conexión de la web

En el detalle del campeonato, usar el cliente de Supabase de la sesión del piloto. [El componente](standings.mjs) está listo para integrar en la web privada. La instalación de SQL por sí sola no cambia la página.

```js
import { showNativeStandings } from "./standings.mjs"
await showNativeStandings(contenedor, campeonato.id, supabase)
```

La función `acr_weekend_v2` solo acepta sesiones autenticadas. El cliente envía `{payload: {version: 2, action, event, ...}}`. El servidor deriva el piloto de la sesión y comprueba la inscripción en cada solicitud. Las operaciones son `publish`, `list`, `route`, `reserve`, `finish` y `standings`. No colocar claves privadas en la app, la web ni este repositorio.

### Pruebas y límites

Con Node 22+, `@electric-sql/pglite@0.3.14` y Python de desarrollo, ejecutar desde la raíz en Windows. Las pruebas usan una base temporal y datos simulados.

```powershell
node integration/test-native.mjs
python -B integration/test_native_client.py
```

Los tiempos oficiales incluyen penalizaciones. Los resultados son provisionales. El servidor comprueba orden, coche, etapa, tiempos y duplicados. Las pruebas del guardado y de las condiciones proceden del cliente. Falta la validación independiente del recorrido y de los reinicios. Verificar con dos cuentas antes de abrir el evento.

## Práctica libre · propuesta v1 independiente

Lo siguiente solo corresponde al modo anterior. El lanzamiento nativo no necesita este controlador ni el indicador `rally_protocol: 1`.

## Preparar el ensayo

1. Crear un campeonato privado con dos pilotos aprobados, incluido el organizador si va a correr. Usar el mismo coche. Ambos pilotos deben tener la misma versión de la etapa y de ACR. Las descargas e instalaciones se coordinan directamente entre los dos.
2. En un entorno de pruebas, ejecutar [rally.sql](rally.sql) una vez con una cuenta de servidor. Usar una conexión privada a PostgreSQL. Mantener `rally_v1` fuera de los esquemas expuestos. Dar al proceso únicamente lectura de rutas y clasificación, y lectura, inserción y actualización de salidas. Reservar la creación de rutas para el organizador autorizado.
3. Desde el cliente de ensayo, ejecutar `rally.cmd preview docs/examples/gold-hill.json`. Tomar de la respuesta `title` y el array completo `stages`. Fijar el UUID del campeonato y las fechas con zona horaria. Insertar con parámetros desde una herramienta de administración. Para cambiar un tramo, crear un evento nuevo.

```sql
insert into rally_v1.routes(event,title,stages,opens,closes)
values ($1,$2,$3::jsonb,$4::timestamptz,$5::timestamptz);
```

## Conectar el controlador de campeonatos

En el POST de `/api/championships`, manejar solo `op === "rally"` con [rally.mjs](rally.mjs). Conservar las demás operaciones. Adaptar las siguientes dependencias a los servicios privados. Aplicar los límites de peticiones y tamaño antes de procesar el JSON. Permitir hasta 8.001 puntos por tramo y limitar la petición a 2 MiB.

```js
const result = await rally(body, {
  db, // cliente PostgreSQL con query(sql, valores)
  authorize: event => approvedPilotFromSession(request, event),
  validateRun: ({ event, ss, stage, run }) => validateAgainstReference(event, ss, stage, run)
})
```

- `authorize` valida la sesión de Supabase, el nombre y la inscripción para ese evento en **cada** operación. Devuelve `{id, name, approved: true}` con el UUID de usuario y el nombre público. Validar también el coche permitido. Rechazar usuarios sin plaza. El cliente nunca decide el piloto.
- `validateRun` usa el validador de ruta del servidor, sin publicar un récord personal. Devolver `true` solo si la referencia de la etapa y las muestras concuerdan. Comprobar la referencia de Gold Hill antes de habilitar el ensayo. Falta de referencia, dudas o rechazo deben impedir el recibo.
- Devolver el objeto resultante como JSON. Usar errores HTTP genéricos para los rechazos. Mantener los detalles de SQL y autenticación fuera del cliente.
- `route` entrega el itinerario. `reserve` exige la etapa exacta y la llegada anterior aceptada. `finish` devuelve un recibo por salida. El mismo intento y resultado devuelve el mismo recibo incluso tras el cierre. La ventana incluye la apertura y excluye el cierre. Una llegada nueva debe recibirse antes del cierre.
- En la vista web del campeonato, importar [standings.mjs](standings.mjs) y llamar a `showStandings(contenedor, id, postCampeonatos)`. El tercer parámetro hace el POST autenticado y devuelve JSON. La general de este ensayo solo muestra pilotos que terminaron todos los tramos. La vista usa los tiempos oficiales con las penalizaciones ya incluidas.
- Al estar todo conectado, incluir `rally_protocol: 1` en cada evento compatible del listado autenticado y en la respuesta `{"ready":true,"rally_protocol":1}` del GET público `/api/championships?ready=1`. Sin estas señales la app no ofrece la salida online normal.

## Comprobar antes de abrir

- Ejecutar `node integration/test-rally.mjs` con Node 22+ y `@electric-sql/pglite@0.3.14` disponibles en un entorno de desarrollo. Usa PostgreSQL en memoria y dobles de autenticación y validación. No contacta al servidor.
- En ambos PC, comprobar `rally.cmd website`, entrar con Discord y elegir **Campeonatos → Correr en línea**. Volver a **Parque de asistencia** después de cada llegada. Comparar los recibos de los dos tramos y la clasificación en la web. Probar también una pérdida de conexión y un reenvío.
- Sigue pendiente integrar las reglas de reinicio y DNF de [la lista del rally](../CHRISTMAS-RALLY.md), revisar tiempos anómalos y probar dos equipos. El servidor recibe las condiciones reservadas. La comprobación real del parque de asistencia se hace en el cliente. Esto todavía no garantiza que el juego permanezca sin cambios durante el tramo.
