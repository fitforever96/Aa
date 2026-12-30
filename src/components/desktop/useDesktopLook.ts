"use client";

import { DESKTOP_REFRESH } from "@/lib/desktop/flag";
import { deviceClass } from "@/lib/desktop/device";
import { useDesktopEligibility, type DesktopSurface } from "./eligibility";

/** Is this Commercial screen shown in the desktop look right now? No on every phone, tablet, narrow window and unknown device. */
export const useDesktopLook = (surface: DesktopSurface | null) => useDesktopEligibility({ enabled: DESKTOP_REFRESH, device: deviceClass(), surface });
