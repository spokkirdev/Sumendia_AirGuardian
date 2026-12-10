# 0006 · El progreso del jugador se guarda solo en el navegador

**Estado:** aceptada (fase 5, 2026-12-10).

## Contexto
Las misiones y los microclimas descubiertos se perdían al recargar. Guardar progreso invita a volver, pero el proyecto no tiene cuentas, ni servidor, ni política de datos personales.

## Decisión
`progress.js` guarda en `localStorage` (clave `ag-progress`, con versión) las misiones cumplidas, los objetos ampliados y las hojas descubiertas. **Nada sale del dispositivo.** Al leer se valida todo (ids conocidos, hojas reales, versión); si el almacenamiento está bloqueado o lleno, el juego funciona igual sin guardar. El panel de misiones tiene «Borrar progreso» con confirmación en dos pasos.

## Alternativas descartadas
- **Cuentas o sincronización en la nube:** datos personales, servidor y cumplimiento normativo para un prototipo.
- **No guardar nada:** peor experiencia para quien vuelve.

## Consecuencias
- No hay datos personales: el progreso es una lista de identificadores del propio juego.
- Si cambia el formato, se sube la versión de `ag-progress` y el progreso antiguo se descarta sin errores.
- El README lo declara en «Seguridad, privacidad y robustez».
