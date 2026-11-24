# 0026 — Cerrar el bucle de gates (capas 1 y 2)

## Contexto

Con 0024 y 0025, los gates deciden si una tarjeta entra en review. Quedaban huecos:

- El revisor (un LLM) seguía teniendo que decidir si el cambio funciona.
- El worker solo se enteraba de un error de compilación al pedir review.
- Un PASS podía llevar a "verified" código que había cambiado después de los gates.
- La salida de un gate se perdía en la siguiente pasada.
- Un FAIL del revisor no le llegaba al worker.

## Decisión

- **Revisor acotado.**
  - El prompt (`card-review.ts`) y el contrato de `roles/revisor.yaml` le dan el resultado de los gates.
  - Le quitan decidir si compila o pasa tests: juzga si hace lo pedido, la legibilidad, el diseño, los casos borde sin test y la coherencia con el feature map y SPEC.
- **Etapas.**
  - Cada gate tiene `on: ["turn" | "review"]`, por defecto `["review"]`.
  - Al acabar un turno de la sesión dueña de una tarjeta en curso, corren los gates `turn` (los rápidos), solo si la huella cambió.
  - Un fallo vuelve al worker en el siguiente turno.
  - Tras 3 fallos seguidos (`gateFailures`) paran hasta que pasen en una review: el worker no avanza y no se queman turnos.
  - Una pasada `turn` en verde no basta para review.
- **→ verified mira los gates.**
  - Si la huella cambió desde la pasada verde, un PASS no mueve la tarjeta y el movimiento a mano da `needs_gates`.
- **Salida como evidencia.**
  - La salida del gate que falla se guarda en `~/.potion/evidence/gates/<card>/` como evidencia `log`.
  - Sobrevive a la siguiente pasada y la ve el revisor.
- **FAIL despierta al worker.**
  - `verdict-feedback.ts` encola el motivo y la evidencia citada a la sesión dueña, salvo si el FAIL es suyo.
  - Usa el mismo `tellOwner` que los gates.

## Consecuencias

- Protocolo 0.15.0:
  - `Gate.on`;
  - `GateRun.stage`, opcional (ausente = review);
  - `Card.gateFailures`, opcional (ausente = 0).
- La tarjeta muestra "Turn · " en pasadas de fin de turno y "n× in a row" cuando falla varias veces.
- El harness de Potion marca invariantes y el typecheck del hub como `turn`.
