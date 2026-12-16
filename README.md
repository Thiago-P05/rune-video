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
