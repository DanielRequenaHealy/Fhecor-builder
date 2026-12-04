export const budget = 10000
export const deckCost = 1800
export const truckLoad = 20
export const deckNodeWeight = 0.5
export const displacementLimit = 0.12
export const spacing = 1.5
export const columns = 9
export const rows = 4

// Metros, metros cuadrados, kN, kN/m² y créditos.
export interface Profile {
  name: string
  area: number
  modulus: number
  tension: number
  compression: number
  price: number
}
export const profiles = {
  light: { name: 'Acero ligero', area: 0.00055, modulus: 200e6, tension: 65, compression: 36, price: 115 },
  heavy: { name: 'Acero pesado', area: 0.0014, modulus: 200e6, tension: 155, compression: 115, price: 230 },
  cable: { name: 'Tirante de acero', area: 0.0007, modulus: 160e6, tension: 105, compression: 0, price: 150 },
} satisfies Record<string, Profile>
export const deckProfile: Profile = {
  name: 'Tablero', area: 0.0012, modulus: 200e6, tension: 140, compression: 105, price: 0,
}
