// Aspects de surface partages par le modeleur hors ligne (pipeline/vehicles) et les materiaux (carModels.js).
export const REG = {
  peinture: 0, vitre: 1, plastique: 2, pneu: 3, jante: 4, phare: 5, feu: 6, cliG: 7, cliD: 8, plaque: 9, metal: 10, bande: 11, dessous: 12, clair: 13, noir: 14, tissu: 15, planche: 16, ciel: 17, chrome: 18, drl: 19, stop: 20, retro: 21,
  disque: 22, etrier: 23, janteN: 24, peau: 25, habit: 26, cheveux: 27, ecran: 28, recul: 29, calandre: 30, toitNoir: 31, catadioptre: 32, cuir: 33, moquette: 34, joint: 35, bois: 36, cable: 37,
  // automotrice TER
  tBlanc: 50, tGris: 51, tBas: 52, tToit: 53, tRouge: 54, tJaune: 55, tBande: 56, tAffF: 57, tAffL: 58, tLampB: 59, tLampR: 60, tLampC: 61, tLum: 62, tInt: 63, tSiegeB: 64, tSiegeR: 65, tSol: 66, tBarre: 67, tGrille: 68, tBogie: 69, tRoue: 70, tIso: 71, tBouton: 72, tCuivre: 73,
  gTeinte: 40, gClair: 41, gRouge: 42, gSombre: 43, gFume: 44,
};
/** variantes par sommet : 0 toujours ; 1, 2 jeu de jantes ; 3 conducteur ; 4 barres de toit ; 5 passager */
export const VARI = { jA: 1, jB: 2, conducteur: 3, barres: 4, passager: 5 };
