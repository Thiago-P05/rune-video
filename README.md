# Video para OpenCode Rune

Abrí `/video` para revisar un render junto al chat. Cuando llegues al instante que querés corregir, pulsá **Marcar en el chat**.

![Reproductor de Video con una cita en el borrador en 00:00:05.167](docs/video.jpg)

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

V alterna 1×, 1,5× y 2×. También podés elegir directamente con 1, 5 y 2. FFmpeg prepara una copia local de vista previa con audio por velocidad en .rune-review/<sesión>/timeline. Puede tardar y ocupar espacio. Cancelar detiene la preparación. Los cortes, marcas y exportaciones usan el tiempo original.

Los tramos eliminados quedan en gris en las pistas de video y audio. La reproducción normal los salta en el orden del original. Para escuchar el orden de clips reorganizados, usá P. Deshacer restaura el último cambio.

## Cabezal y barra de desplazamiento

El cabezal es una línea violeta con una marca triangular arriba. Debajo de la línea de tiempo hay una barra de desplazamiento: arrastrá el control violeta, o hacé clic en la barra, para recorrer todo el video sin mover el cabezal. La vista se mueve de forma continua mientras arrastrás; las imágenes se cargan en segundo plano cuando te detenés un instante. Al hacer clic en la pista, volver a reproducir con Espacio o moverte con ‹ ›, la vista vuelve a seguir al cabezal. Shift + rueda desplaza la vista y Ctrl + rueda acerca o aleja alrededor del puntero. Con − y + se acerca o aleja desde el centro de lo que ves.

## Permisos

Este plugin declara `process` (FFmpeg y FFprobe) y `workspace-write` (caché de miniaturas y archivos exportados) en `plugin.toml`. Sin ellos OpenCode los rechaza.

## Pista de audio extra

Con el botón del micrófono (o la tecla A) elegís un archivo de audio: se coloca en el cabezal y aparece una segunda pista de audio debajo de la onda del video. Sirve para grabar una locución aparte y ponerla sobre un tramo sin sonido.

- El archivo se copia a `.rune-review/<chat>/audio/`; el original no se toca. Admite hasta 15 minutos.
- En `Más`: poner el audio en el cabezal, silenciarlo, volumen ±10 y quitarlo.
- Se oye al reproducir a 1×. Con 1,5× o 2× queda en silencio, y al pausar o saltar un tramo eliminado se vuelve a alinear.
- G guarda la posición y el volumen con el proyecto, y Exportar lo mezcla con el audio del video. Si el video no tiene audio, queda solo la locución.

## Pista de video extra

Con el botón de la cámara (o la tecla O) elegís un video: se coloca en el cabezal y cubre toda la imagen del video principal durante su duración, con su propio sonido. Sirve para grabar de nuevo un tramo y ponerlo encima. Aparece como una pista azul sobre la de audio extra.

- El archivo se copia a `.rune-review/<chat>/cover/`; el original no se toca.
- En `Más`: poner el video en el cabezal, silenciarlo, volumen ±10 y quitarlo.
- En la vista previa se muestra un solo video a la vez: el de arriba mientras el cabezal está dentro de su tramo, y el principal fuera de él. A 1,5× o 2× se ve el principal.
- G guarda posición y volumen; Exportar reemplaza la imagen en ese tramo y mezcla su sonido con el audio del video y la pista de audio extra.
