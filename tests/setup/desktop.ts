import { beforeEach } from "vitest";
import { pretendDesktop } from "@/lib/desktop/scope";

// The whole suite runs twice: once as a phone or tablet, and once as a computer. What was repaired for
// the desktop is proven there, and everything else is proven to have stayed as it was.
pretendDesktop(true);
beforeEach(() => pretendDesktop(true));
