// Botones redondos de la cabecera de la portada, entre la lupa y «+»
// (MobileHome.kt: Routines y Artifacts). Mientras se busca no se pintan.
// Routines (J7, rutinas.md) va delante de Artifacts.
import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";

export function HomeShortcuts(): ReactElement {
  const navigate = useNavigate();
  return (
    <>
      <IconButton label="Routines" size={44} fill="surface" testid="home_routines" onClick={() => navigate("/routines")}>
        <Icon name="clock" size={20} />
      </IconButton>
      <IconButton label="Artifacts" size={44} fill="surface" testid="home_artifacts" onClick={() => navigate("/gallery")}>
        <Icon name="file" size={20} />
      </IconButton>
    </>
  );
}
