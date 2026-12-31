/**
 * A build for trying something new before it goes live. It stands next to the real app at its own address
 * and keeps its own proposals, so nothing the rep has made can be touched from here.
 */
export const PREVIEW = process.env.NEXT_PUBLIC_PREVIEW === "1";
export const APP_STORE = "orkin-proposal-studio";
export const STORE = PREVIEW ? `${APP_STORE}-preview` : APP_STORE;
