const names={
  "import": "Cargar del proyecto",
  "mark": "Marcar en el chat · M",
  "speed": "Cambiar velocidad · V",
  "cancel": "Cancelar vista rápida · V",
  "earlier": "Tramo anterior",
  "later": "Tramo siguiente",
  "out": "Alejar línea de tiempo · −",
  "in": "Acercar línea de tiempo · +",
  "split": "Recortar · C / R",
  "delete": "Eliminar fragmento · D / Supr",
  "undo": "Deshacer · Z",
  "redo": "Rehacer · Y",
  "export": "Exportar MP4 · E",
  "folder": "Ver carpeta de exportación",
  "more-tools": "Mostrar herramientas",
  "collapse": "Ocultar herramientas",
  "play": "Reproducir · Espacio",
  "pause": "Pausar · Espacio",
  "first": "Ir al primer clip",
  "last": "Ir al último clip",
  "prev": "Seleccionar clip anterior",
  "next": "Seleccionar clip siguiente",
  "left": "Mover clip a la izquierda",
  "right": "Mover clip a la derecha",
  "mute": "Silenciar clip · S",
  "unmute": "Activar audio · S",
  "less": "Bajar volumen 10 puntos",
  "more": "Subir volumen 10 puntos",
  "play-edit": "Reproducir montaje · P",
  "stop": "Detener montaje · P",
  "save-edit": "Guardar proyecto · G",
  "voice-add": "Agregar audio · A",
  "voice-here": "Poner el audio en el cabezal",
  "voice-remove": "Quitar audio",
  "voice-mute": "Silenciar audio",
  "voice-unmute": "Activar audio",
  "voice-less": "Bajar volumen del audio",
  "voice-more": "Subir volumen del audio",
  "note": "Nota del clip · N",
  "cover-add": "Agregar video encima · O",
  "cover-here": "Poner el video en el cabezal",
  "cover-remove": "Quitar video de arriba",
  "cover-mute": "Silenciar video de arriba",
  "cover-unmute": "Activar sonido del video de arriba",
  "cover-less": "Bajar volumen del video de arriba",
  "cover-more": "Subir volumen del video de arriba",
  "audio-split": "Separar el audio del video · sacar el sonido a su propia pista",
  "audio-join": "Juntar el audio con el video",
  "subs-add": "Agregar subtítulos · T",
  "subs-remove": "Quitar subtítulos",
  "subs-hide": "Ocultar subtítulos sobre el video",
  "subs-show": "Mostrar subtítulos sobre el video"
};
exports.props=key=>({variant:"ghost",icon:"ed-"+key,label:names[key].split(" · ")[0],help:names[key],w:32,h:32});
// Buttons never take the keyboard: Enter and Space belong to playback, so a
// button that was just clicked must not press itself again. After every press the
// keyboard goes back to the timeline, which is where the shortcuts live.
let giveBack=null;
exports.setBack=fn=>{giveBack=fn;};
exports.back=()=>{if(giveBack) giveBack();};
exports.control=(ui,props)=>{
  const {key,icon,label,help,disabled=false}=props;
  const onPress=props.onPress&&(ev=>{props.onPress(ev);exports.back();});
  if(props.inline){
    return ui.box({key,label,help,role:"button",focusable:false,disabled,onPress,
      w:26,h:30,center:true,hoverGroup:true
    },[ui.icon(icon,{size:15,color:disabled?"text-weaker":"icon-base",
      hoverGroupColor:disabled?"text-weaker":"text-strong"})]);
  }
  // dia: circle diameter (32 by default, 40/44 for the transport and the dock);
  // solid: the one inverted button of a row (light circle, dark icon).
  const dia=props.dia||32,solid=!!props.solid&&!disabled,dark=ui.hex("#0f0f0f");
  return ui.box({key,label,help,role:"button",focusable:false,disabled,onPress,
    w:dia,h:dia,radius:dia/2,center:true,hoverGroup:true,fill:solid?ui.hex("#f0f0f0"):"surface-1",
    border:"border-weak",borderWidth:1,hover:solid?ui.hex("#ffffff"):disabled?"surface-1":"surface-2",
    press:solid?ui.hex("#d8d8d8"):disabled?"surface-1":"surface-3",hoverTransition:"default"
  },[ui.icon(icon,{size:dia>=40?20:dia>=32?16:Math.max(11,Math.round(dia*0.6)),color:solid?dark:disabled?"text-weaker":"icon-base",
    hoverGroupColor:solid?dark:disabled?"text-weaker":"text-strong"})]);
};
