# Video para OpenCode Rune

Abrí `/video` para revisar un render junto al chat. Cuando llegues al instante que querés corregir, pulsá **Marcar en el chat**.

![Editor de video con línea de tiempo, clips y barra de botones](docs/video.jpg)

El reproductor se pausa y escribe solo el tiempo, por ejemplo `00:00:10.000`, donde está el cursor. No adjunta el archivo ni envía el mensaje. La captura muestra el formato de cita de la versión anterior.

Si el agente termina mientras estás en otro chat, la entrega queda pendiente para la sesión de origen. Se solicita abrir el panel cuando volvés a ella.

## Recortar

Mové el cabezal y pulsá **Recortar** en cada punto. Elegí el fragmento amarillo tocando la pista o su ficha, y pulsá **Eliminar**. **Deshacer** recupera el último cambio. **Exportar** crea un MP4 nuevo.

Requiere FFmpeg en el PATH con H.264 (libx264) y AAC. Se conserva la primera pista de audio si existe. Si abriste una copia de revisión, el resultado queda junto a esa copia, no junto al máster.

## Línea de tiempo

Hacé clic o arrastrá sobre las miniaturas o la onda de audio para ubicar el cabezal. Usá − y + para cambiar entre 120, 30 y 6 segundos, y ‹ › para navegar. Las imágenes se generan localmente con FFmpeg y se guardan en `.rune-review/<sesión>/timeline`.

## Montaje

En **Más** encontrás la vista previa, el guardado, el volumen y el orden. El volumen y el silencio se aplican por clip.

**Ver montaje** reproduce los cortes con saltos en el original; puede haber una pausa al buscar. **Exportar MP4** genera una copia junto al video con FFmpeg y FFprobe. No guarda el proyecto. Usá **Guardar proyecto** antes de cambiar de chat o cerrar el panel. Volvé a abrir el mismo archivo en el mismo chat para recuperar el proyecto. Deshacer y rehacer se mantienen mientras esté abierto. No reemplaces el archivo fuente con otro del mismo nombre.

Admite un original por montaje, hasta 32 fragmentos de al menos 80 ms, y 32 proyectos por chat en el almacenamiento de Rune. Para editar por chat, dejá el montaje visible. La herramienta edit_montage permite inspeccionar, cambiar y guardar el montaje; la exportación es manual.

## Pistas, selección y fragmentos

La línea de tiempo muestra siempre, de arriba hacia abajo: subtítulos (T, todavía vacía), video encima, el video original, el sonido original y el audio extra. Las pistas vacías son negras con puntitos grises. A la izquierda, cada pista tiene su ícono (T, cámara, nota).

El **ícono de cada pista es su interruptor**: blanco = seleccionada, gris = sin seleccionar. El corte (**C** o **R**, o el botón Recortar) solo toca las pistas seleccionadas. Al abrir, solo están seleccionadas las del original (V1 y A1); al agregar un video encima o un audio extra, su pista se selecciona sola. V1 y A1 son un mismo bloque: si cualquiera está seleccionada se corta el original entero. Sin ninguna seleccionada el corte avisa.

El video encima y el audio extra se componen de **fragmentos**. Cortar una de esas pistas parte el fragmento que está bajo el cabezal (a más de 80 ms de sus bordes). Un clic en un fragmento lo selecciona (borde amarillo), arrastrarlo lo mueve en el tiempo sin superponerse a otro, y **D** o Eliminar lo quita (si era el último, quita la pista). El botón «Video aquí» / «Audio aquí» pone el fragmento seleccionado en el cabezal. Todo se guarda con el proyecto y se exporta.

## Separar el audio

En la barra de abajo (al lado del micrófono y la cámara), «Separar audio» saca el sonido del video a su propia pista (A2, audio extra) desde 0:00 y deja mudo el sonido del video original. Tarda unos segundos (copia el AAC sin recodificar; si el video no es AAC lo recodifica y tarda más). Desde ahí V1 y A2 se cortan, se mueven y se eliminan por separado según qué pista tengas seleccionada. «Juntar audio» lo devuelve al video. Con 1,5× / 2× el audio extra (separado o agregado) suena igual: lo reproduce la página rápida junto al video, a la misma velocidad, respetando sus fragmentos y su volumen. Si el servidor de velocidad ya estaba encendido antes de actualizar el plugin, apagalo y encendelo de nuevo (el botón del punto verde). Al exportar, el original va mudo y se mezcla la pista A2.

## Subtítulos

La pista **T** muestra las frases de una transcripción. Se carga tocando el ícono T (o el botón «Subtítulos» de Más herramientas, o la tecla **T**) y eligiendo un archivo: la transcripción por palabras que genera la herramienta de edición (`.json`, la de `transcripts/`), o un `.srt` / `.vtt`. El archivo se copia al proyecto, se agrupa en frases de hasta 42 letras y se guarda con el proyecto. La frase que toca el cabezal se ve sobre el video, también ampliado. En Más herramientas se pueden ocultar sobre el video o quitar. Importante: los tiempos del archivo tienen que ser los del video que está abierto. Todavía **no** se queman en el MP4 exportado.

Mientras el audio separado esté **sin tocar** (todo el video, alineado, volumen 100 %), el video reproduce su propio sonido a calidad completa y el reproductor extra queda apagado. En cuanto lo editás (borrás un tramo, lo movés, cambiás el volumen o lo silenciás), pasa a sonar la pista separada con una copia de vista previa de menor calidad (16 kHz, mono); el export siempre usa el audio original.

## Ampliar el video

El círculo en la esquina superior derecha del video (o la tecla **F**) lo agranda sobre todo el editor para verlo en grande. El mismo botón, **F** o **Esc** vuelven. El teclado sigue funcionando mientras está ampliado (Espacio, flechas, C, etc.). Ampliado, aparece abajo una barra de tiempo (tiempo actual, riel y duración): se toca o se arrastra para moverse por el video. En la vista normal no está.

## Teclado y velocidad

Tocá o arrastrá sobre la línea de tiempo, incluso cuando se estén generando las imágenes. Con la pista enfocada: Espacio reproduce o pausa, ←/→ mueve 0,1 s (Mayús: 5 s), +/− cambia el zoom. C o R corta, D o Supr elimina, Z/Y deshace o rehace, M marca en el chat, S alterna silencio del clip, P reproduce el montaje, G guarda el proyecto y E exporta.

V alterna 1×, 1,5× y 2×. También podés elegir directamente con 1, 5 y 2. A 1,5× o 2× el video pasa al motor web del host (un `<video>` real: instantáneo, con la GPU y la voz con su tono). Se lanza solo un servidor local mínimo con Node (127.0.0.1, un único archivo, con token) que se apaga al cerrar el panel. Junto al botón de velocidad hay un círculo con un punto: verde si el servidor está encendido, rojo si está apagado. Un clic lo apaga (si estabas en 1,5× o 2×, vuelve a 1× en el mismo punto) o lo enciende sin cambiar la velocidad; V lo enciende solo si hace falta. Los tramos eliminados se saltan dentro de la propia página. Si no hay motor web o Node, se usa la copia con FFmpeg de antes (puede tardar y ocupar espacio).

Los tramos eliminados quedan en gris en las pistas de video y audio. La reproducción normal los salta en el orden del original. Para escuchar el orden de clips reorganizados, usá P. Deshacer restaura el último cambio.

## Cabezal y barra de desplazamiento

El cabezal es una línea violeta con una marca triangular arriba. Debajo de la línea de tiempo hay una barra de desplazamiento: arrastrá el control violeta, o hacé clic en la barra, para recorrer todo el video sin mover el cabezal. La vista se mueve de forma continua mientras arrastrás; las imágenes se cargan en segundo plano cuando te detenés un instante. Al hacer clic en la pista, volver a reproducir con Espacio o moverte con ‹ ›, la vista vuelve a seguir al cabezal. Shift + rueda desplaza la vista y Ctrl + rueda acerca o aleja alrededor del puntero. Con − y + se acerca o aleja desde el centro de lo que ves.

## Permisos

Este plugin declara `process` (FFmpeg, FFprobe y Node para la vista rápida), `workspace-write` (caché de miniaturas y archivos exportados) y `embeds` (la superficie web de la vista rápida) en `plugin.toml`. Sin ellos OpenCode los rechaza.

## Pista de audio extra

Con el botón del micrófono (o la tecla A) elegís un archivo de audio: se coloca en el cabezal y aparece una segunda pista de audio debajo de la onda del video. Sirve para grabar una locución aparte y ponerla sobre un tramo sin sonido.

- El archivo se copia a `.rune-review/<chat>/audio/`; el original no se toca. Admite hasta 15 minutos.
- En `Más`: poner el audio en el cabezal, silenciarlo, volumen ±10 y quitarlo.
- Se oye al reproducir a 1×. Con 1,5× o 2× lo reproduce la página web (con la voz a su tono); la voz y el video extra siguen en silencio a esa velocidad. Al pausar o saltar un tramo eliminado se vuelve a alinear.
- G guarda la posición y el volumen con el proyecto, y Exportar lo mezcla con el audio del video. Si el video no tiene audio, queda solo la locución.

## Pista de video extra

Con el botón de la cámara (o la tecla O) elegís un video: se coloca en el cabezal y cubre toda la imagen del video principal durante su duración, con su propio sonido. Sirve para grabar de nuevo un tramo y ponerlo encima. Aparece como una pista azul sobre la de audio extra.

- El archivo se copia a `.rune-review/<chat>/cover/`; el original no se toca.
- En `Más`: poner el video en el cabezal, silenciarlo, volumen ±10 y quitarlo.
- En la vista previa se muestra un solo video a la vez: el de arriba mientras el cabezal está dentro de su tramo, y el principal fuera de él. A 1,5× o 2× se ve el principal.
- El proyecto se guarda solo; Exportar reemplaza la imagen en ese tramo y mezcla su sonido con el audio del video y la pista de audio extra.

## Notas por clip

El botón de la nota (o la tecla N) abre un campo de texto para el clip seleccionado, de hasta 200 caracteres. Lo que escribís se guarda al instante en el clip; Enter o el mismo botón cierran el campo. Los clips con nota muestran « · N» en su ficha, y la nota del clip seleccionado se lee debajo de las fichas. G la guarda con el proyecto. Las notas no cambian la exportación.

## Guardado automático y teclado

Todo cambio (cortes, eliminar, orden, volumen, notas, audio y video extra) se guarda solo un segundo después y otra vez al cerrar el panel, sin tocar Guardar. G sigue guardando al instante.

Los botones no toman el teclado: Enter nunca acciona nada y Espacio solo reproduce o pausa. Después de tocar un botón el teclado vuelve a la línea de tiempo.

## Límite de clips

Un proyecto admite hasta 200 clips. Al llegar al límite, cortar avisa con un mensaje claro; eliminá clips para seguir. La exportación con más de 12 clips pasa el gráfico a un archivo temporal para no superar el largo máximo de línea de comandos de Windows.

## Recientes

El botón de la carpeta («Cargar del proyecto») abre el video que indica el manifiesto del chat y reemplaza el que estaba a la vista. El proyecto anterior no se pierde: queda guardado y aparece en la fila «Recientes» sobre el panel para volver con un clic.

## Navegar entre clips

A cada lado de la fila de clips hay dos botones: la flecha simple pasa al clip anterior o siguiente, y la doble flecha salta al primero o al último. Con muchos clips se llega a cualquier extremo con un clic.

## Diseño «Riel» (0.16.0)

Gris neutro estilo OpenCode, con amarillo solo en lo seleccionado. Arriba, el nombre del archivo y el estado de guardado («Guardado», «Guardando…»). La fila de transporte tiene reproducir/pausar (círculo claro de 44 px, como Espacio), marcar en el chat, velocidad y el tiempo «00:07 / 00:42» a la derecha. El cabezal es blanco y la barra de desplazamiento es fina y gris. Abajo, un dock con círculos de 40 px: [Recortar, Eliminar] | [Deshacer, Nota, Audio, Video encima] … [Exportar, invertido] [Más]. Los colores de las ondas de audio no cambian.

## Íconos (0.23.0)

Set nuevo, estilo redondeado y geométrico: trazo de 2,2 px con puntas y uniones redondas y relleno translúcido en las formas con volumen. Las definiciones están en `icons-poppins.cjs` (`node video/icons-poppins.cjs --apply` regenera los SVG) y la hoja de comparación en `iconos-poppins.html`. Los íconos anteriores quedaron en `icons-before-poppins/`.

## Para el agente: cargar audio o video en las pistas extra

La herramienta `edit_montage` (siempre con `inspect` primero y reenviando `file` y `revision`) acepta:

- `add_audio` con `source` (ruta relativa del proyecto): pone un audio ya existente en la pista de audio extra desde `start` ms (0 por defecto). Por defecto silencia el sonido original del video (audio mejorado); con `replace_original:false` se mezcla. Con `replace:true` cambia el audio que ya hubiera.
- `add_video` con `source`: lo mismo para un video que va encima.
- `remove_audio` / `remove_video`: los quitan (el sonido original vuelve).
- `mute_track` con `track` (`original`, `audio` o `video`) y `muted` (verdadero por defecto): silencia o activa el sonido de una pista, para comparar el original con la versión mejorada.

`inspect` ahora informa `audio`, `videoOnTop`, `busy` y `message`. Si la carga tarda más de 30 s, la herramienta falla por tiempo pero sigue: revisar con `inspect`.
