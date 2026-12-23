# Christmas Rally · Lista de tareas

> **Descargas e instalación de etapas** — Por ahora, generaljudas y Fabio acuerdan directamente qué paquete usar y se encargan de todas las descargas y pruebas de instalación en sus PC, incluida Gold Hill. Los asistentes pueden documentar los resultados que ambos comuniquen. Esta lista no autoriza a los asistentes a descargar, instalar, actualizar ni eliminar etapas.

**Primera meta** — Completar un rally de práctica en dos PC. Cada piloto instala las mismas etapas de Contour, corre con las condiciones acordadas y ve en ACR Splits los mismos tiempos y la misma clasificación.

**Por dónde empezar** — Probar Gold Hill (unos 69 m) en el PC de Fabio (01) y recorrer la interfaz de ACR LAPS ONLINE (02). Si algo ya está resuelto, basta con anotarlo y seguir.

### Orden de trabajo para abrir el Christmas Rally

La app pública permite inscribirse por enlace, entrar en la sala y disputar tramos programados de práctica. Con la compilación de ensayo ya se verificaron dos llegadas reales de Gold Hill en Supabase y la clasificación provisional de un piloto. Quedan pendientes la comparación en dos PC, la vista web y la comprobación de reinicios. La lista de responsables se mantiene en las tablas de abajo.

| Prioridad | Tareas | Condición para avanzar |
| --- | --- | --- |
| 1 · Preparar el recorrido | 01, 04, 04a, 06 | Verificar en los dos PC el mismo paquete, sentido, coche y condiciones. El Habal – La Noria ya figura en el catálogo. Usar Gold Hill cuando se haya confirmado su identificador y validado el recorrido. |
| 2 · Preparar la práctica privada | 05, 07 | Acordar coche, hora y cierre de cada tramo. Probar una sola categoría hasta validar las divisiones. Crear un evento de prueba separado del público, con dos cuentas aprobadas. Comprobar que solo los organizadores autorizados pueden crearlo. |
| 3 · Probar las incidencias | 08, 08a, 08b | Verificar reinicio, pausa, salida tardía, pérdida de conexión y reintento de envío. Comparar el historial local con la vista del organizador. |
| 4 · Correr el rally completo | 09, 10, 10a | Usar la misma compilación de ensayo y servidor en ambos equipos. Completar dos especiales, repetir una más despacio y sumar cada penalización una sola vez. Comparar puestos y puntos con el cálculo manual. |
| 5 · Abrir inscripciones | 11, 12, 12a, 13 | Cerrar los fallos que afecten a resultados o acceso. Confirmar reglas, desempates, desconexiones, horario y soporte. Verificar clasificación vacía y cierre de envíos antes de anunciarlo. |

**Tramos programados en la app estándar.** En «Tramos y tiempos», cada salida tiene una ventana de 30 segundos y un intento. Si la app detecta que el reloj vuelve al inicio y no encuentra una llegada válida, registra el reinicio y reintenta comunicarlo con la misma cuenta si falla la conexión. La clasificación indica DNF. Hay pruebas simuladas. Queda validar en el juego la pausa, el reinicio, la llegada y la reconexión con dos pilotos.

**Regla de reinicio pendiente en Rally Weekend.** Entrar en la sala y pulsar «Estoy listo» no consumen el intento. En Rally Weekend, «Iniciar rally» reserva todos los tramos de una vez. Si el reloj vuelve al inicio durante la pasada, la app debe comprobar primero si el juego acaba de guardar una llegada válida. Si confirma el reinicio, la clasificación debe mostrar **DNF · Reinicio**. El piloto no puede sustituir el tiempo con otra pasada. Puede continuar en las siguientes especiales de práctica, pero no puntúa en la general. Una pausa o una pérdida de telemetría por sí solas no prueban un reinicio ni conceden otro intento.

**Prueba de dos PC.** Hacer primero un ensayo de incidencias y después otro limpio en un evento nuevo. En el primero, un piloto reinicia tras conducir al menos diez segundos mientras el otro termina con normalidad. Ambos deben ver el DNF y el resultado válido. Solo el piloto afectado y el organizador ven el reloj antes y después, la hora del PC y la de recepción. Repetir con Internet desconectado durante el reinicio. Comprobar que al volver con la misma cuenta llega un solo aviso. En el ensayo limpio, comprobar que el reloj a cero después de la meta no invalida una llegada oficial.

**Límites actuales.** La app observa el reloj del juego. Si el juego interrumpe la telemetría antes de que la app vea el reinicio, el motivo puede quedar sin confirmar. Un resultado sin captura completa no debe puntuar. Falta validar en ambos PC esas transiciones, las condiciones que el juego no fuerza y la recuperación de una salida cuya confirmación se pierde.

### Punto de partida para el ensayo

**Gold Hill en Supabase · 23/12/2026 UTC · un PC.** En el ensayo privado se reservó el rally completo. Tras el TC1, el piloto todavía no figuraba en la general. Tras el TC2, la función v2 devolvió el puesto 1 de 1 y un total de **30,507 s**. Las dos filas de Supabase coincidieron con los tiempos guardados, incluidas las penalizaciones. El reenvío conservó los dos recibos sin duplicar resultados. [Tiempos por tramo y diferencia de 1 ms en pantalla](docs/rally-practice.md#gold-hill-online-rehearsal). Siguen abiertas las tareas de dos PC. Para la siguiente prueba, crear un evento nuevo con ambos pilotos aprobados.

**Ensayo en línea.** Verificar que el propietario del campeonato tiene el rol de organizador en ACR Splits. Crear un campeonato de un solo coche y aprobar a los dos pilotos. En el cliente de ensayo usar **Publicar calendario** y comprobar **Rallies en línea → Clasificación**. Comparar recibos por tramo y totales. [Guía de la función v2 y del componente para la web](integration/README.md). En este modo «Iniciar rally» reserva todo el recorrido de una vez. La regla de reinicio de arriba sigue pendiente.

**Avance en un PC.** Se completaron dos rallies nativos de dos tramos de Gold Hill, en ambos órdenes de clima y hora. ACR Splits entrega el calendario entero a Rally Weekend. En ACR se pulsa «Siguiente tramo» y al final se puede consultar el resultado del rally. El juego sigue abierto. [Prueba local y límites](docs/rally-practice.md#native-verification-on-steam-build-26756580). Queda probar recorridos distintos y acordar el redondeo de los tiempos. La práctica libre sigue disponible. [Guía para conectar el servidor y la clasificación](integration/README.md). Falta probar las dos cuentas con el servidor real y verificar los reinicios. El ensayo local no cierra las tareas de dos PC.

- **Prueba rápida (01, 06).** Usaremos Gold Hill para repetir el ciclo de instalación, captura y envío. Falta confirmar que ambos PC usan el mismo paquete y que ACR Splits reconoce su identificador. Para comprobar el recorrido completo, repetir después con una etapa larga, por ejemplo [El Habal – La Noria](https://generaljudas.github.io/contour-track-painter/#el-habal).
- **Prueba local simulada (08), 14/12/2026.** En una ruta ficticia de 69 m, la app distinguió dos pasadas del mismo coche. La primera dio 6 s y la segunda 8 s más 1 s de penalización. El total de la segunda fue 9 s. Falta repetir el caso de una segunda pasada más lenta en dos PC.
- **Sala privada (07), versión 0.8.14.** En una prueba con perfiles simulados se verificaron la solicitud por enlace, la aprobación, el coche elegido y el estado «Listo» de la app en la web. Falta repetirlo en dos PC con cuentas distintas. Tras aprobar ambas plazas, abrir **Campeonatos → Entrar en sala → Estoy listo** en cada app y comprobar que la web muestra 2/2. Desconectar una app durante más de 40 segundos y comprobar que al volver hay que confirmar de nuevo. La cuenta atrás corresponde al inicio del evento. Quedan pendientes las salidas por especial, el control de intentos y la clasificación.
- **Ensayo simulado de 07–09, candidato local 0.8.15.** Cuatro perfiles ficticios, dos tramos sobre Datça. Se comprobó que una segunda pasada más lenta suma, el reenvío no duplica el tiempo y los pilotos que no salen o abandonan no puntúan. Con cierre a los 10 minutos, una pasada de 7 minutos con 2 s de penalización enviada a los 7 min 5 s dio 7:02.000. Un primer envío a los 10 min 1 s quedó fuera. La ventana de salida de 30 s y los puntos son provisionales. Queda por probar Gold Hill en el juego y en dos PC.
- **Propuesta para 07–09.** Correr Gold Hill dos veces como TC1 y TC2 en un evento privado. Guardar cada resultado por piloto, evento, número de especial e intento. Comprobar que una segunda pasada más lenta cuenta, que reenviarla no duplica el tiempo y que quien solo termina TC1 sigue pendiente. La tabla habitual de récords conserva la mejor marca por piloto, coche y tramo.

## Cómo usar esta lista

**Cada persona elige sus tareas.** Las filas con `Libre` están abiertas a cualquiera. Solo añade tu propio nombre. Si quieres ayudar en una tarea compartida, añade tu nombre junto al de quien ya se apuntó.

1. **Tomar una tarea.** Cambia `Libre` por `Tu nombre · Pendiente`. Al empezar, marca `En curso`. Si necesitas ayuda, escribe `Bloqueada` y qué falta.
2. **Confirmar el resultado.** Escribe `Tu nombre · Hecha`, la fecha y una prueba breve, por ejemplo «Instalé Gold Hill, apareció en Práctica libre y llegué a la meta».
3. **Dejar algo para después.** Cualquiera puede marcar `Más adelante` o `No hace falta`. Añade tu nombre y el motivo. Conserva la fila para recordar la decisión.

**Editar en GitHub** — Abre este archivo en `Faviogames/ACR-Splits`, rama `main`. Pulsa el lápiz, cambia el texto entre las barras `|` de una fila y comprueba **Preview**. En **Commit changes…** escribe «Tomo la tarea 01» y guarda.

**Si GitHub pide una propuesta** — Pulsa **Propose changes** y abre un *pull request* (PR) con destino a `Faviogames/ACR-Splits → main`. La lista compartida se actualiza al aceptar el PR. [Guía de GitHub](https://docs.github.com/es/repositories/working-with-files/managing-files/editing-files)

## 1. Instalación e interfaz

| ID | Qué comprobar | Responsable y estado | Resultado o siguiente paso |
| --- | --- | --- | --- |
| 01 | **Probar Gold Hill en el PC de Fabio.** Una vez confirmada la instalación de la versión acordada, abrir ACR Splits antes de salir, completar el tramo en Práctica libre y comprobar si aparece el tiempo en el historial. | Libre | Anotar versiones del juego, del paquete y de ACR Splits. Comparar el tiempo del juego con el de la app. Si falta, comprobar el identificador de la etapa. |
| 01a | **Preparar los instaladores de Contour.** Publicar el instalador de cada etapa y comprobar la instalación limpia y la detección de versiones incorrectas. | generaljudas · Pendiente | Incluir instrucciones para corregir una versión incompatible. |
| 01b | **Dar soporte de instalación.** Reproducir y corregir los problemas que surjan con los instaladores de Contour. | generaljudas · Pendiente | Registrar cada incidencia y confirmar la solución en el PC afectado. |
| 02 | **Recorrer ACR LAPS ONLINE de principio a fin.** Seguir el recorrido de abajo en español e inglés. Comprobar cada botón, mensaje y cambio de pantalla. | Libre | Guardar cada problema en la tabla de hallazgos. Separar fallos de funcionamiento de sugerencias visuales. |
| 03 | **Acordar la guía visual.** Enlazar la guía del proyecto. Si falta, elegir una pantalla de referencia y anotar las reglas de color, tipografía, espaciado, iconos, botones y estados. | Libre | Comparar con los [estilos actuales](records/ui/app.css). Revisar las correcciones en ventana normal y compacta. |

### Recorrido para 02

- [ ] Abrir el launcher, iniciar sesión y elegir o recuperar el perfil.
- [ ] Encontrar el rally, consultar requisitos y entrar con coche y división.
- [ ] Preparar la etapa, iniciarla, terminarla y comprobar la captura del tiempo.
- [ ] Confirmar el envío, ver el resultado y pasar a la siguiente etapa.
- [ ] Cerrar, volver y comprobar el progreso.
- [ ] Revisar qué ve el piloto si falta una etapa, no hay conexión o el envío queda pendiente.

Si algún paso aún no existe, anotar cómo se hace hoy y decidir si hace falta para la práctica.

## 2. Preparar el rally

| ID | Qué dejar listo | Responsable y estado | Resultado o siguiente paso |
| --- | --- | --- | --- |
| 04 | **Crear y terminar las etapas de Contour.** Revisar el recorrido y los detalles pendientes de cada etapa. | generaljudas · Pendiente | Candidatas de Contour — El Habal, Pánuco y Castle Creek. Confirmar las adicionales antes de cerrar la lista. |
| 04a | **Organizar el itinerario.** Publicar orden, versión, enlace de instalación y condiciones acordadas de cada etapa. | generaljudas · Pendiente | Verificar que la lista coincide con las versiones que se usarán en el ensayo. |
| 05 | **Acordar las reglas.** Definir coches, divisiones, intentos, reinicios, abandonos, empates, penalizaciones y qué hacer si se pierde la conexión. | Libre | Confirmar la ventana propuesta de 30 s para tomar la salida y el cierre configurable por tramo. Un tiempo válido más lento que el récord personal cuenta en el rally. |
| 06 | **Probar el inicio de etapa con el launcher actual.** Comparar en los dos PC etapa, sentido, coche, hora, clima, humedad y nieve. | Libre | Anotar qué configura el launcher, qué verifica el servidor y qué debe seleccionar el piloto. Decidir después si falta automatizar algo. |
| 07 | **Preparar un evento privado en ACR Splits.** Inscribir dos perfiles distintos, comprobar que se reconocen las etapas y guardar el progreso al volver a abrir la aplicación. | Libre | Comprobar que cada perfil ve su propio coche, división y siguiente etapa. |
| 08 | **Validar los tiempos en el servidor.** Probar una penalización, un resultado válido más lento que una marca anterior y un reenvío tras un corte. | Libre | Cada resultado debe corresponder al piloto, evento e intento correctos. Contar cada penalización una vez y evitar duplicados. |
| 08a | **Comprobar el aviso de reinicio en dos PC.** | Libre | El servidor recibe un único aviso incluso si se corta la conexión. Intento consumido, DNF visible y sin puntos. Verificar también una llegada normal. |
| 08b | **Acordar qué hacer con un corte sin evidencia concluyente.** | Libre | Distinguir pérdida de telemetría, cierre del juego, cierre del launcher y pérdida de red. Documentar el criterio de revisión y quién resuelve una incidencia. |
| 09 | **Verificar la clasificación.** Comparar los tiempos por etapa, la suma final y las posiciones generales y por división. | Libre | Comprobar que un piloto con etapas pendientes no figura como finalista. |

## 3. Ensayo general y apertura

| ID | Qué hacer | Responsable y estado | Resultado o siguiente paso |
| --- | --- | --- | --- |
| 10 | **Organizar el ensayo y correr en el primer PC.** Acordar fecha y versiones. Seguir las instrucciones públicas y comparar cada llegada con la web. | generaljudas · Pendiente | Anotar tiempos, penalizaciones y total esperado frente al publicado. |
| 10a | **Correr el rally completo en el segundo PC.** Repetir el recorrido con otro perfil y comprobar cada llegada. | Libre | Anotar los mismos datos y comparar el orden final en ambas pantallas. |
| 11 | **Resolver los fallos del ensayo.** Anotar cada fallo por separado para que cualquiera pueda tomarlo. | Libre | Repetir cada prueba afectada y registrar la confirmación de ambos pilotos. |
| 12 | **Organizar la semana de competición.** Acordar las fechas, la zona horaria, el cierre de envíos y cómo pedir ayuda durante los siete días. | generaljudas · Pendiente | Confirmar el calendario antes del anuncio. |
| 12a | **Probar la apertura y el cierre del evento.** Separar los resultados de práctica del evento público. | Libre | Confirmar el enlace de inscripción y una clasificación inicial vacía. |
| 13 | **Preparar la difusión.** Redactar instrucciones breves y preparar un vídeo de YouTube y publicaciones en Reddit y Discord. Comprobar los enlaces desde un navegador sin sesión antes de anunciar el rally. | generaljudas · Pendiente | Acordar la publicación cuando ambos confirmen el ensayo y la disponibilidad del servidor. |

## Hallazgos de las pruebas

Una fila por problema. Si afecta a una etapa, incluir PC, etapa, versión y pasos para repetirlo. El repositorio es público. Omitir contraseñas, archivos de guardado, datos personales y enlaces privados.

| ID | Paso y resultado esperado | Qué ocurrió | Responsable, estado y nueva prueba |
| --- | --- | --- | --- |
| | | | |

## Ideas y decisiones

Cualquiera puede añadir una idea. Para convertirla en tarea, darle un número arriba. Si se descarta o se aplaza, anotar el motivo aquí.

| Idea | Para qué serviría | Decisión, autor y fecha |
| --- | --- | --- |
| Mostrar «Continuar en la siguiente etapa» al volver al launcher | Retomar el rally otro día sin buscar la etapa. | Por valorar en 02. |
