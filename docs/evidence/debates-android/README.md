# Debates con objetivo en Android: evidencia en el emulador (2026-12-02)

Debate real con Vera (Haiku) y Kai (Sonnet), sobre el hub de esta rama.

1. **Formulario (01).**
   - Los cuatro tipos de objetivo, la pregunta y dos opciones, con «Add option».
   - La carpeta es opcional al elegir entre opciones.
   - «Start» sigue desactivado mientras falte algo.
2. **Formulario completo (02).**
   - Vera habla primero y Kai segundo.
   - Como no hay coordinador, aparece «Moderator», con Vera elegida por defecto. «Start» se activa.
3. **Sala (03).**
   - Arriba, el objetivo: «Choose between options», «Tabs or spaces?» y sus opciones.
   - Al cerrarse con «Everyone passed», sale «Vera is drafting the result…».
   - Después llega la propuesta: ganadora «Spaces», motivos y opción descartada, con «Approve», «Edit» y «Discard».
4. **Aprobado (04).**
   - Sale «Approved · Choice saved» (el hub guardó `applied: { saved: true }`), con el resultado en solo lectura.
   - La lista de la portada muestra el debate.

**Tests de los estados que no se recorrieron aquí:** editar con error del hub, descartado, fallido con la respuesta cruda plegada, tarjetas con enlace al tablero, cerrar sin resultado y la pastilla «Result ready». Están en `DebateOutcomeScreenTest` y `DebateGoalModelTest`.
