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
  "cover-add": "Agregar video encima · O",
  "cover-here": "Poner el video en el cabezal",
  "cover-remove": "Quitar video de arriba",
  "cover-mute": "Silenciar video de arriba",
  "cover-unmute": "Activar sonido del video de arriba",
  "cover-less": "Bajar volumen del video de arriba",
  "cover-more": "Subir volumen del video de arriba"
};
exports.props=key=>({variant:"ghost",icon:"ed-"+key,label:names[key].split(" · ")[0],help:names[key],w:32,h:32});
exports.control=(ui,props)=>{
  const {key,icon,label,help,disabled=false,onPress}=props;
  if(props.inline){
    return ui.box({key,label,help,role:"button",focusable:!disabled,disabled,onPress,
      w:26,h:30,center:true,hoverGroup:true
    },[ui.icon(icon,{size:15,color:disabled?"text-weaker":"icon-base",
      hoverGroupColor:disabled?"text-weaker":"text-strong"})]);
  }
  return ui.box({key,label,help,role:"button",focusable:!disabled,disabled,onPress,
    w:32,h:32,radius:16,center:true,hoverGroup:true,fill:"surface-1",
    border:"border-weak",borderWidth:1,hover:disabled?"surface-1":"surface-2",
    press:disabled?"surface-1":"surface-3",hoverTransition:"default"
  },[ui.icon(icon,{size:16,color:disabled?"text-weaker":"icon-base",
    hoverGroupColor:disabled?"text-weaker":"text-strong"})]);
};
