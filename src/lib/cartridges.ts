export type CartridgeId = 'cutscene' | 'field-hud' | 'dither-slip';

export interface CartridgeSpec {
	id: CartridgeId;
	name: string;
	shortLabel: string;
	slotCode: string;
	tagline: string;
}

export const CARTRIDGES: readonly CartridgeSpec[] = [
	{
		id: 'cutscene',
		name: 'Cutscene',
		shortLabel: 'CUTSCENE',
		slotCode: 'ROM-01',
		tagline: 'Lo-fi grade + JRPG dialogue panel'
	},
	{
		id: 'field-hud',
		name: 'Field HUD',
		shortLabel: 'FIELD HUD',
		slotCode: 'ROM-02',
		tagline: 'Zero-prose timestamp & shot counter'
	},
	{
		id: 'dither-slip',
		name: 'Dither Slip',
		shortLabel: 'DITHER',
		slotCode: 'ROM-03',
		tagline: '4-color Bayer dither memory card'
	}
];

export const DEFAULT_CARTRIDGE_ID: CartridgeId = 'cutscene';

export function getCartridge(id: CartridgeId): CartridgeSpec {
	return CARTRIDGES.find((c) => c.id === id) ?? CARTRIDGES[0];
}
