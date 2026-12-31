/** Placement maps, in one switch. Off means: no entry point, no editor and no added page, and saved maps stay where they are. */
export const mapsOn = (): boolean => process.env.NEXT_PUBLIC_PLACEMENT_MAPS !== "off";
