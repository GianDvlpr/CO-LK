import { rgb } from "pdf-lib";

export const A4: [number, number] = [595.28, 841.89];
export const A5_LANDSCAPE: [number, number] = [595.28, 419.53];

export type PdfColor = ReturnType<typeof rgb>;

export const petrol = rgb(18 / 255, 52 / 255, 59 / 255);
export const ink = rgb(31 / 255, 43 / 255, 46 / 255);
export const muted = rgb(107 / 255, 122 / 255, 122 / 255);
export const hairline = rgb(201 / 255, 212 / 255, 210 / 255);
export const paper = rgb(253 / 255, 252 / 255, 249 / 255);
export const surface = rgb(238 / 255, 242 / 255, 241 / 255);
export const headerSoft = rgb(226 / 255, 236 / 255, 234 / 255);
export const ochre = rgb(217 / 255, 142 / 255, 43 / 255);
export const ochreSoft = rgb(250 / 255, 240 / 255, 224 / 255);
export const white = rgb(1, 1, 1);
