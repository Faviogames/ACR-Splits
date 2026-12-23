# Ensayo privado de ACR Splits

La rama incluye un adaptador de ejemplo para el servidor y la web. El repositorio público contiene el cliente. Nadie ha desplegado esta propuesta en el servicio real desde aquí. Antes de activarla, comparar el contrato con el trabajo que ya exista en el servidor privado. Mantener las claves, los tokens, las trazas y los datos reales fuera del repositorio.

## Rally Weekend nativo · siguiente decisión

El cliente de ensayo ya puede lanzar un calendario completo desde **Rallies** sin iniciar sesión. Usa [esta versión del adaptador](https://github.com/generaljudas/acr-quick-drive/commit/dab0881c7f3fc01f198aa048985deef91b5d1a81). En dos pruebas reales con Gold Hill, **Siguiente tramo** cargó el segundo tramo sin pasar por el menú. ACR guardó los dos resultados como `DefaultRally`. La clasificación local del juego incluye un rival de IA. Solo el piloto real debe figurar en la web.

**El protocolo v1 de abajo sigue usando Práctica libre.** ACR puede avanzar en el calendario nativo antes de que llegue un recibo de Internet. Para activar Rally Weekend en línea, propongo revisar juntos lo siguiente.

- Reservar una única participación con el calendario completo bloqueado antes de lanzar. Vincular cada resultado al piloto, a esa participación y al número de tramo, incluso si se repite la carretera.
- Guardar entregas pendientes de forma duradera, aceptar reenvíos sin duplicados y mantener los resultados en orden. Decidir qué hacer si el piloto pierde conexión, reinicia, abandona o se pasa la hora de cierre.
- Confirmar la convención de tiempo. En una de las dos pruebas, redondear los milisegundos del guardado dio 1 ms más que la pantalla del juego. Mantener el mismo criterio en el cliente y en la web.
- Completar un ensayo de dos PC y dos carreteras diferentes. Activar el modo en línea con una señal de versión propia solo tras validar las reglas.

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
