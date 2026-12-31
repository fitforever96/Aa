/**
 * Field Intelligence, in one switch: Opportunity Radar, Autonomous Site Intelligence and Reports & bids.
 * Off means: no entry point, no page content and no request. What was saved on the device stays there.
 */
export const fieldOn = (): boolean => process.env.NEXT_PUBLIC_FIELD_INTELLIGENCE !== "off";
