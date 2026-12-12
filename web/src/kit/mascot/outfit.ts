// Sombreros de las mascotas, portados de app/ui …/mascot/MascotOutfit.kt (OutfitArt):
// dibujo en un espacio de 40 de ancho centrado en x = 0, y = 0 es el ala.
// Un sombrero por rol (ADR 0023); los roles propios van sin sombrero.

export type Hat = "none" | "hardhat" | "captain" | "detective" | "gradcap" | "crown" | "wizard" | "beanie";

export interface HatLayer {
  d: string;
  color: string;
  stroke?: number;
}

export const OUTFIT_WIDTH = 40;

const yellow = "#FFC21A";
const yellowDark = "#E09A00";
const white = "#F7F7F2";
const navy = "#233A6B";
const black = "#1E2028";
const gold = "#F2B634";
const tweed = "#A0703F";
const tweedDark = "#6F4A27";
const purple = "#5B46C9";
const red = "#E0444E";
const redDark = "#B02E39";

export const HATS: Record<Exclude<Hat, "none">, HatLayer[]> = {
  hardhat: [
    { d: "M-16 0A16 16 0 0 1 16 0Z", color: yellow },
    { d: "M-3 -15.6Q0 -16.4 3 -15.6V-1H-3Z", color: yellowDark },
    { d: "M-21 -2.5H21Q23 -2.5 22 0.5Q21.5 2.5 19 2.5H-19Q-21.5 2.5 -22 0.5Q-23 -2.5 -21 -2.5Z", color: yellowDark },
  ],
  captain: [
    { d: "M-15 -5Q-22 -15 -12 -18Q0 -21 12 -18Q22 -15 15 -5Z", color: white },
    { d: "M-15 -6.5H15V0.5H-15Z", color: navy },
    { d: "M-15 0Q0 7 15 0Q0 3 -15 0Z", color: black },
    { d: "M0 -15.5L1.6 -12.6L4.6 -12.2L2.4 -10.1L3 -7L0 -8.5L-3 -7L-2.4 -10.1L-4.6 -12.2L-1.6 -12.6Z", color: gold },
  ],
  detective: [
    { d: "M-16 0Q-23 1 -25 5Q-17 5 -11 1Z M16 0Q23 1 25 5Q17 5 11 1Z", color: tweedDark },
    { d: "M-16 0A16 15 0 0 1 16 0Z", color: tweed },
    { d: "M-8 -13V0 M8 -13V0 M-15 -6H15", color: tweedDark, stroke: 1.4 },
    { d: "M0 -15Q-5 -20 -6 -15Q-5 -12 0 -15Q5 -20 6 -15Q5 -12 0 -15Z", color: tweedDark },
  ],
  gradcap: [
    { d: "M-13 0V-9Q0 -12 13 -9V0Q0 3 -13 0Z", color: black },
    { d: "M0 -21L24 -13L0 -6L-24 -13Z", color: black },
    { d: "M0 -13.5Q12 -12 17 -10V-1", color: gold, stroke: 1.6 },
    { d: "M15 -2H19L20 3H14Z", color: gold },
  ],
  crown: [
    { d: "M-15 0V-14L-8 -7L0 -17L8 -7L15 -14V0Z", color: gold },
    { d: "M-15 -3H15V0H-15Z", color: yellowDark },
    { d: "M-2 -10.5A2 2 0 1 0 2 -10.5A2 2 0 1 0 -2 -10.5Z", color: red },
  ],
  wizard: [
    { d: "M-13 -1Q-6 -14 -1 -30Q4 -40 12 -35Q4 -30 6 -18Q8 -8 13 -1Z", color: purple },
    { d: "M-21 -1.5Q0 -5 21 -1.5Q23 0 21 1.5Q0 4 -21 1.5Q-23 0 -21 -1.5Z", color: purple },
    { d: "M-1 -17L0.2 -14.5L3 -14.2L0.9 -12.4L1.5 -9.7L-1 -11.1L-3.5 -9.7L-2.9 -12.4L-5 -14.2L-2.2 -14.5Z", color: gold },
    { d: "M4 -26A1.3 1.3 0 1 0 6.6 -26A1.3 1.3 0 1 0 4 -26Z", color: gold },
  ],
  beanie: [
    { d: "M-15 -3A15 14 0 0 1 15 -3Z", color: red },
    { d: "M-16 -5H16Q17.5 -5 17.5 -3.5V0.5Q17.5 2 16 2H-16Q-17.5 2 -17.5 0.5V-3.5Q-17.5 -5 -16 -5Z", color: redDark },
    { d: "M-4 -18A4 4 0 1 0 4 -18A4 4 0 1 0 -4 -18Z", color: white },
  ],
};
