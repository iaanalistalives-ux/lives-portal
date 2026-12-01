# CLAUDE.md — Portal LIVES antiguo (lives-portal)

Las reglas generales de trabajo están en el repo privado `lives-instrucciones` (CLAUDE.md). Este archivo solo describe este repo.

## Estado
**El portal antiguo está cerrado para todos y no se vuelve a abrir para nadie más.** Todas las herramientas se usan desde el portal de Sistemas (app.lives.com.pe).

Única excepción (decisión de Christian, 18/11/2026): **Christian (ctalepcio)** entra con su usuario y clave y ve el menú completo.
- Los demás ya no ven el aviso de mudanza (desde el 18/11/2026): al abrir el portal antiguo pasan de inmediato a app.lives.com.pe (bloque `lives-mudanza-directo`, id="lsMudIrJs", al inicio del `<head>`). El aviso (`lsMudJs`) queda solo de reserva; no se borra, porque lives-franja lo busca. Si el portal nuevo no responde, la persona ve el error del navegador.
- Christian entra SOLO con `…/lives-portal/?pruebas` (bloque v2): si su sesión sigue guardada abre el menú directo; si no, muestra el formulario de entrada. El link normal manda siempre al portal nuevo, también a él y aunque el equipo tenga su sesión guardada, para no confundir a las auditoras. No hay link con su usuario: lo pidió y lo retiró el mismo día.
- El candado real está en la base: `mi_sesion` rechaza toda entrada con clave salvo la de `ctalepcio` (registro `Rg04`; versión anterior en `portal_respaldo_funciones`). En la pantalla, `entrarAlPortal()` solo abre el menú si la sesión es de `ctalepcio`. El repo es público: `?pruebas` no es un secreto.
- Para volver a cerrarlo del todo: restaurar `mi_sesion` desde el respaldo y quitar las dos excepciones de `index.html`.

## Qué contiene
- `index.html` — el portal antiguo. Sin `?pruebas` manda a todos directo a app.lives.com.pe. De reserva queda el aviso a pantalla completa, "El portal LIVES se mudó", con un único botón "Ir al portal nuevo" (no se puede cerrar y se vuelve a poner si alguien lo quita). La base rechaza cualquier entrada con clave que no sea la de Christian.
  - Para los demás, casi todo el archivo es **código muerto**: el formulario de entrada con usuario y clave, el menú de herramientas por área, los KPIs de Inicio, la sesión y las llamadas antiguas a Apps Script y a Google Sheets. `entrarAlPortal()` sale al inicio si la sesión no es de `ctalepcio`.
  - El menú es el del 12/10/2026. El 18/11/2026 se quitaron 8 tarjetas de pantallas retiradas (Segundas en prendas Facturadas ×2, Despachos · Fecha PCP, Subir Base OPs, Control de datos de Auditorías, Solicitudes de Encajado, Segundas Piezas-Prendas, Subir Segundas del Mes). No tiene las herramientas creadas después del 12/10/2026. Los indicadores de Inicio «Segundas — Textil» y «Segundas — Prendas Facturadas» apuntan a pantallas retiradas y no se tocaron.
  - Las tarjetas apuntan a las herramientas en GitHub Pages; incluye la tarjeta "Administrar usuarios", que abre `admin.html`.
- `admin.html` — **Administrador de usuarios** (desde el 30/11/2026, Rg05): decide qué puede hacer cada persona en cada opción NUESTRA del portal (las de ruta `/piloto/` en app.lives.com.pe). Ordenado como el portal: área → opción → botón (Registrar, Subir, Programar, roles…). Filtro por opción (agrupado por área), búsqueda por persona y «Todos / Solo con permisos». Con una opción elegida, cada persona muestra en una fila todos los interruptores de esa opción. En modo supervisión se ve pero no se cambia.
  - **Ver no lleva interruptor**: en Supabase ver es libre para quien entra con su usuario (regla del 21/10/2026; Acabados se abrió el 30/11/2026). Qué opciones salen en el menú de cada persona lo decide Sistemas.
  - El panel guarda en el mismo lugar donde lee cada herramienta (tabla `permisos` o su lista propia), así que no se tocó ninguna herramienta. **No** crea usuarios, no resetea claves ni exporta a Excel.
  - `registra_herramientas` lleva `area`, `opcion`, `boton`, `nota`, `libre_hoy` y `oculto`. Filas informativas sin interruptor: `modo` = `libre` (cualquiera con usuario: Status de Clientes, Perfil de Clientes, Time&Action, Medir fichas), `solo` (solo Christian: Catálogos de Calidad, Eliminar medición) y `aviso` (va junto con otro permiso: Fichas «Ver todo lo cargado»). `libre_hoy` con interruptor = «aún no bloquea» (Digitación en Planta, Carga de Encajado).
  - Ocultas (ya no son nuestras, datos intactos): Auditoría Final, de Corte, de Artes y de Tintorería, Avance Textil PCP, Calidad Textil, Despachos PCP, Programa de Corte, Situación de OP y Seguimiento de Partidas (2). `admin_registra_cambiar` las rechaza.
  - Botones que comparten permiso y no se separan sin tocar la herramienta: Fichas «Ver todo lo cargado» = «Subir fichas»; Corte pestaña «Sistema» (no se maneja aquí); Inventario de telas rol Desarrollo = WIP Desarrollo.
  - Encogimiento: un solo rol por persona (`encog_accesos`): al encender uno se apaga el anterior. `admin_registra_cambiar` devuelve `si` (lista completa de la persona) y la pantalla la usa para repintar.
  - Un perfil creado a mano sin cuenta recibe su cuenta al primer ingreso desde app.lives.com.pe (`puente_alta_auto` devuelve su usuario y `sesion-sistemas` la crea).
  - Es la parte de este repo que sigue en uso.
- `chatbot/` — **chatbot de prueba «Algodín»** (desde el 01/12/2026, pedido de Christian): mascota de algodón flotante abajo a la derecha con globo «¡Hola! soy Algodín» y ventana de chat (pantalla completa en celular). Solo aparece cuando entra `ctalepcio` (`entrarAlPortal()` llama a `lvChatIniciar`).
  - Guiado, sin IA (decisión de Christian): entiende palabras clave, botones y filtros simples (semana N, línea N, grupo como THY-1080, cliente por prefijo, nombre de taller o de área). Un tema por herramienta del portal antiguo (desde el 01/12/2026): Alertas, Calidad en planta, Auditorías de Sistemas, Liquidación de corte, Inspección final, OP, grupo o cliente (junta calidad, Sistemas, liquidación y encajado), Avances de Packing, Movilidades, Círculo de Mejoras, Orden y Limpieza, Tienda, Tablero de Proyectos, Potenciales, Contramuestras, WIP de Muestras, Calidad Textil, Avance Textil, Seguimiento de Partidas, Programa de Corte, Eficiencia de Corte, Acabados (solo personas por semana: la eficiencia queda en su dashboard), Fichas Técnicas, Fotos de taller, Reportes escaneados, Recursos Humanos (solo conteos, nunca datos personales), Avíos; Flujo de tela PCP y Aprobación de Tono solo se explican (leen un Excel, no guardan nada). Botón «¿Qué puedo preguntar?» con ejemplos por tema.
  - Solo LEE, y todo por una sola puerta (desde el 01/12/2026, registro `Ch02`): `chat_api('datos', {fuente, …filtros})` con una fuente por tema (auditorias_planta, auditorias_sistemas, liquidacion, inspeccion_final, op, estilo, encajado, movilidad, mejoras, orden_limpieza, tienda, proyectos, potenciales, contramuestras, wip, calidad_textil_tint, calidad_textil_corte, avance_textil, seguimiento_partidas, acabados, corte_eficiencia, fichas, fotos_taller, escaneos, rrhh, avios, clientes). La pantalla ya no lee tablas directo. Tienda llega sin datos de clientes y RRHH solo con conteos. Es el contrato del paquete `Chatbot_para_Sistemas`. Comprobado: 43 de 46 respuestas idénticas antes y después; las 3 diferencias fueron datos que entraron durante la prueba.
  - Registro de preguntas (registro `Ch01`, 01/12/2026, con el «procede» de Christian): cada pregunta se anota con `chat_api('anotar')` en `chat_consultas` (usuario, texto, tema, si la entendió, milisegundos). La tabla está cerrada; solo se entra por la puerta. `chat_api('resumen', {dias})` devuelve cuántas por tema y las que no entendió, para agregar respuestas guiadas. No guarda respuestas ni datos de las herramientas.
  - Opina y alerta con reglas fijas, escritas en cada respuesta, sin metas: compara cada % con su propio período anterior (alerta si empeora 5 puntos o más y además 1,3 veces o más, con 10 registros o más por período; si solo sube 5 puntos dice «a vigilar»), fuente sin registros hace más de 5 días, telas por liquidar con más de 30 días, taller con 5 auditorías o más y 30% o más rechazadas en 14 días.
  - Las cifras se compararon contra la base el 01/12/2026. Si pasa a ser herramienta, la lógica debe ir a una puerta única (`xx_api`) en la base.
- `manifest.json` y `sw.js` — el portal era una app instalable (PWA). El service worker (`lives-portal-v3`) pide primero la red para el HTML y usa la copia guardada solo sin internet; los archivos estáticos salen de la copia y se refrescan en segundo plano. Para forzar una actualización hay que subir el número de `VERSION`.

## Base de datos (Supabase lives-datos)
- Chatbot: `chat_consultas` y `chat_api` (prefijo `chat_`, registro `Ch01`).
- `admin.html`: `admin_registra_leer` (lista de personas, herramientas y quién puede cambiar) y `admin_registra_cambiar` (activar o desactivar). Solo el superusuario cambia; las tablas por detrás son `perfiles`, `permisos`, `registra_herramientas` y las listas de editores de cada herramienta.
- Los bloques comunes de sesión llaman a `version_sesion`, `mi_nombre` y `registrar_apertura`.
- La zona de usuarios (perfiles y permisos) no se borra: la usan la sesión con el portal nuevo y los permisos de guardar, hasta que Sistemas ponga su propia seguridad.

## Quién la usa
Solo la administración de Datos e IA, en `admin.html`.

## Quién puede cambiar
Solo el superusuario; lo valida la base. La pantalla está en GitHub Pages y se abre con el enlace.

## Pendientes vistos al escribir esto (21/10/2026)
- La tarjeta "Administrar usuarios" lleva a `admin.html`, que en realidad es "Quién registra"; el menú ya no se llega a mostrar, así que hoy se entra por el enlace directo o desde el portal nuevo.
- `index.html` es muy grande y casi todo es código muerto. Conviene dejar solo el aviso de mudanza y quitar el resto (login, menú, llamadas antiguas), por dos razones: nadie debería heredar ese código y hay datos que no deben estar a la vista en un repo público (detalle en la nota privada de `lives-instrucciones`).
- Si se quita el service worker, hay que dar de baja el registro en los equipos que ya tienen la app instalada.
