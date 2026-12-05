# 0050 · Autodespliegue: Potion se actualiza a sí mismo

**Estado:** aceptada · 2026-12-05

## Contexto

Queremos usar Potion para mejorar Potion. El hub ya corre desde un binario compilado (`~/.local/bin/potion-hub`), no desde el repo, así que un agente puede editar el código sin romper el hub que lo ejecuta. Falta poder desplegar lo que se fusiona sin pasar por un humano con SSH:
- Hoy el hub se compila en el portátil y se copia a mano a la PC, que es el hub principal y no tiene el repo ni Bun.
- Si un agente reinicia el hub, mata su propia sesión a media respuesta.
- El servicio solo se levanta solo si el hub falla (`Restart=on-failure`), y `hub.shutdown` lo apaga sin volver.

## Decisión

- **El despliegue corre en la máquina del hub principal**, con `bun scripts/deploy.ts`.
  - Trabaja sobre un **clon limpio y propio**, `~/.potion/deploy/repo`, que solo se usa para desplegar: nunca el repo donde trabajan los agentes.
  - Pasos:
    1. lleva el clon a `origin/main`;
    2. corre los gates (invariants, typecheck y tests del hub);
    3. compila el binario con el commit grabado y comprueba que arranca (`--version`);
    4. lo instala dejando el anterior en `potion-hub.prev`;
    5. reinicia el hub;
    6. actualiza los nodos.
  - Si un paso falla, se para ahí y el hub en marcha no se toca.
  - Escribe su avance en `~/.potion/deploy/status.json`, para que la app lo enseñe.
  - `--rollback` vuelve a los `.prev`.
  - `--desktop` compila e instala también la app de escritorio.
- **`hub.restart`: el hub se reinicia cuando no hay turnos en marcha.**
  - Espera a que ninguna sesión esté arrancando o generando (como mucho 30 min) y avisa a los clientes.
  - Luego sale con el código 75 y systemd lo vuelve a levantar: el servicio ya tiene `Restart=on-failure`. `hub.shutdown` sigue saliendo con 0, así que «Stop hub» lo deja apagado.
  - Así un agente puede desplegar desde su propia sesión: termina su turno y después el hub se reinicia.
- **Los nodos se actualizan desde el hub principal**, sin SSH:
  - `nodes.update` manda a cada nodo en línea que baje el binario del principal (`GET /node/hub-binary`, con su token de nodo) y compruebe su sha256.
  - Después el nodo lo instala y se reinicia igual, cuando no tenga turnos.
- **El binario sabe qué commit es.** Lo dicen `potion-hub --version`, el `welcome` a los clientes y `nodes.list`, para comprobar que el despliegue llegó.
- **Después, un botón «Actualizar»** en Ajustes → Hub, en los dos clientes: el hub lanza el script con `systemd-run --user`, fuera de su propio proceso, para que el reinicio no lo mate. Va en una segunda entrega.

## Consecuencias

- La máquina del hub principal necesita Bun y el clon. En la PC, Bun se copia del portátil y el clon usa la clave SSH que ya tiene para GitHub.
- Un despliegue no puede romper el hub en marcha: si algo falla antes de instalar, sigue el de antes; si el nuevo no arranca, `--rollback`.
- El APK del móvil no se actualiza solo: Android pide confirmar la instalación.
